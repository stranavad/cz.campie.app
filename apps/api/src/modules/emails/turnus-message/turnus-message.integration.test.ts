import { ConfigService } from '@nestjs/config';
import { Queue } from 'bullmq';
import { beforeEach, describe, expect, it } from 'vitest';

import type { Env } from '../../../core/config/env.schema.ts';
import { BULK_MAIL_QUEUE } from '../../../core/jobs/job.ts';
import {
  FAKE_SIGNATURE_HEADER,
  signFakeMailNotification,
} from '../../../core/ports/mail-sender/fake-mail-notification.ts';
import {
  createAdmin,
  createCamp,
  createGuardianSession,
  createOrganisation,
  signIn,
  submitRegistration,
  type RequestHeaders,
} from '../../../testing/fixtures.ts';
import { withClient } from '../../../testing/services/postgres.ts';
import { useTestApp } from '../../../testing/test-app.ts';

const RULES = '0190a2b4-0000-7000-8000-0000000000ae';
const PRAHA = 'misto-praha';
const BRNO = 'misto-brno';

describe('turnus messages', () => {
  const { app, http, clock, database, jobs, mail, expectIsolated, expectPermission } = useTestApp();

  let organisationId: string;
  let campId: string;
  let turnusId: string;
  let owner: RequestHeaders;
  let ownerEmail: string;
  let undeliverableRegId: string;
  let undeliverableParticipantId: string;

  const query = <T>(sql: string, values: unknown[] = []) =>
    withClient(database().ownerUrl, async (client) => (await client.query(sql, values)).rows as T[]);

  const preview = (
    body: { status: string; boardingPlaceId?: string; oddilId?: string },
    headers = owner,
    targetTurnusId = turnusId,
  ) => http().post(`/api/turnusy/${targetTurnusId}/messages/preview`).set(headers).send(body);

  const send = (
    body: {
      audienceFilter: { status: string; boardingPlaceId?: string; oddilId?: string };
      subject: string;
      body: string;
    },
    headers = owner,
    targetTurnusId = turnusId,
  ) => http().post(`/api/turnusy/${targetTurnusId}/messages`).set(headers).send(body);

  const sendTest = (body: { subject: string; body: string }, headers = owner, targetTurnusId = turnusId) =>
    http().post(`/api/turnusy/${targetTurnusId}/messages/test`).set(headers).send(body);

  const history = (headers = owner, targetTurnusId = turnusId) =>
    http().get(`/api/turnusy/${targetTurnusId}/messages`).set(headers);

  const markUndeliverable = (email: string) => {
    const raw = JSON.stringify({ reason: 'bounce', organisationId, recipients: [email] });

    return http()
      .post('/api/webhooks/mail')
      .set('content-type', 'application/json')
      .set(FAKE_SIGNATURE_HEADER, signFakeMailNotification(raw))
      .send(raw);
  };

  beforeEach(async () => {
    clock().set(new Date('2027-04-01T10:00:00Z'));
    organisationId = await createOrganisation(app());
    campId = await createCamp(app(), organisationId, 'Letní tábor', 'letni-tabor');
    const createdOwner = await createAdmin(app(), {
      memberOf: [organisationId],
      owner: true,
    });
    owner = createdOwner.headers(organisationId);
    ownerEmail = createdOwner.email;

    // Enable consents, documents and healthRecord modules + transport boarding places on the Camp.
    const camp = (await http().get(`/api/camps/${campId}`).set(owner)).body as { modules: object };
    await http()
      .patch(`/api/camps/${campId}`)
      .set(owner)
      .send({
        contactEmail: 'tabor@example.com',
        modules: { ...camp.modules, consents: true, documents: true, healthRecord: true },
      });

    // Configure transport boarding places on the registration form and publish it.
    await http()
      .put(`/api/camps/${campId}/registration-form/draft`)
      .set(owner)
      .send({
        maxParticipants: 3,
        definition: {
          standard: [
            {
              key: 'transport',
              state: 'optional',
              options: [
                { id: PRAHA, label: 'Praha, Florenc' },
                { id: BRNO, label: 'Brno, hlavní nádraží' },
              ],
            },
          ],
          custom: [],
        },
        declarations: [],
      });
    await http().post(`/api/camps/${campId}/registration-form/versions`).set(owner);

    // Add 1 Consent, 1 Document requirement, and publish Health record form v1.
    const consent = await http()
      .post(`/api/camps/${campId}/consents`)
      .set(owner)
      .send({
        title: 'Táborový řád',
        introduction: '',
        items: [{ id: RULES, kind: 'must_agree', text: 'Souhlasím.' }],
        withdrawable: false,
        fileId: null,
      });
    const docType = await http().post(`/api/camps/${campId}/document-types`).set(owner).send({
      kind: 'requirement',
      name: 'Posudek lékaře',
      description: '',
      dueDate: null,
      turnusIds: [],
      health: false,
      submissionMode: 'anytime',
      openDaysBeforeStart: null,
    });
    await http().post(`/api/camps/${campId}/health-form/publish`).set(owner);

    // Registration 1 (overdue + unpaid, Praha, has second guardian + access email; missing consent, doc, health record).
    const overdue = await submitRegistration(app(), organisationId, campId, {
      answers: {
        guardianEmail: 'mama.spolecna@example.com',
        guardianPhone: '+420 777 111 111',
        secondGuardianFirstName: 'Petr',
        secondGuardianLastName: 'Novák',
        secondGuardianEmail: 'tata.praha@example.com',
        transport: PRAHA,
      },
      children: [{ firstName: 'Ema', lastName: 'Nováková', birthDate: '2016-05-01' }],
    });
    turnusId =
      (await query<{ turnus_id: string }>('SELECT turnus_id FROM registrations WHERE id = $1', [overdue.id]))[0]
        ?.turnus_id ?? '';

    // Add an access email to Registration 1 - must NEVER receive free-form Turnus messages.
    await http()
      .post(`/api/registrations/${overdue.id}/access-emails`)
      .set(owner)
      .send({ email: 'babicka.pristup@example.com' });

    // Advance clock past due date so Registration 1 is overdue, while Registration 2 submitted now is not overdue yet.
    // Re-sign in owner so the 12-hour admin session is fresh on the new date.
    clock().set(new Date('2027-04-20T10:00:00Z'));
    owner = { ...(await signIn(app(), createdOwner.id)), 'x-organisation-id': organisationId };

    // Registration 2 (same Guardian 1 email as Registration 1 -> must deduplicate!; paid, Brno, consent signed, doc paper, health record paper).
    const paid = await submitRegistration(app(), organisationId, campId, {
      turnusId,
      answers: {
        guardianEmail: 'mama.spolecna@example.com',
        transport: BRNO,
      },
      children: [{ firstName: 'Jan', lastName: 'Novák', birthDate: '2017-03-10' }],
    });
    const [paidParticipant] = await query<{ id: string }>('SELECT id FROM participants WHERE registration_id = $1', [
      paid.id,
    ]);
    await http()
      .post(`/api/registrations/${paid.id}/payments`)
      .set(owner)
      .send({ kind: 'payment', amount: 6500, paidOn: '2027-04-20', note: 'Převodem' });
    const guardianSession = (await createGuardianSession(app(), organisationId, 'mama.spolecna@example.com')).headers;
    await http()
      .post(
        `/api/portal/registrations/${paid.id}/participants/${paidParticipant?.id}/consents/${consent.body.id}/signatures`,
      )
      .set(guardianSession)
      .send({
        consentVersionId: consent.body.versions[0].id,
        answers: { [RULES]: true },
        signerName: 'Jana Nováková',
        signerPlace: 'Brno',
      });
    await http()
      .post(`/api/participants/${paidParticipant?.id}/documents/${docType.body.id}/paper`)
      .set(owner)
      .send({ note: 'Přineseno' });
    await http()
      .post(`/api/participants/${paidParticipant?.id}/health-record/on-paper`)
      .set(owner)
      .send({ note: 'Papírový list' });

    // Registration 3 (cancelled participant -> must be completely excluded).
    const cancelled = await submitRegistration(app(), organisationId, campId, {
      turnusId,
      answers: { guardianEmail: 'zruseny.rodic@example.com', transport: PRAHA },
      children: [{ firstName: 'Karel', lastName: 'Zrušený', birthDate: '2016-08-08' }],
    });
    await http().post(`/api/registrations/${cancelled.id}/cancel`).set(owner);

    // Registration 4 (unpaid, not overdue yet, own transport, single guardian who will be marked undeliverable in tests).
    const undeliverableReg = await submitRegistration(app(), organisationId, campId, {
      turnusId,
      answers: {
        guardianFirstName: 'Tomáš',
        guardianLastName: 'Nedoručitelný',
        guardianEmail: 'bounced.rodic@example.com',
        guardianPhone: '+420 601 234 567',
        transport: 'own',
      },
      children: [{ firstName: 'Lucka', lastName: 'Nedoručitelná', birthDate: '2016-09-09' }],
    });
    undeliverableRegId = undeliverableReg.id;
    undeliverableParticipantId =
      (await query<{ id: string }>('SELECT id FROM participants WHERE registration_id = $1', [undeliverableRegId]))[0]
        ?.id ?? '';

    await jobs().drain();
    mail().sent.length = 0;
  });

  it('previews and filters all audience statuses and boarding places, excluding cancelled and access emails, deduplicating guardians', async () => {
    const all = await preview({ status: 'all' });
    expect(all.status).toBe(200);
    // Unique deliverable guardian emails: mama.spolecna, tata.praha, bounced.rodic (not yet marked) = 3.
    // Cancelled guardian and babicka.pristup (access email) excluded; mama.spolecna deduplicated across 2 registrations.
    expect(all.body).toEqual({
      recipientCount: 3,
      skippedUndeliverableCount: 0,
      undeliverableParticipants: [],
      boardingPlaces: [
        { id: PRAHA, label: 'Praha, Florenc' },
        { id: BRNO, label: 'Brno, hlavní nádraží' },
        { id: 'own', label: null },
      ],
      oddily: [],
      availableFilters: { consents: true, documents: true, healthRecord: true, oddily: false },
    });

    // Unpaid: Reg 1 (mama.spolecna, tata.praha) + Reg 4 (bounced.rodic) = 3; Reg 2 is paid.
    expect((await preview({ status: 'unpaid' })).body.recipientCount).toBe(3);
    // Unpaid + Praha: Reg 1 only (mama.spolecna, tata.praha) = 2.
    expect((await preview({ status: 'unpaid', boardingPlaceId: PRAHA })).body.recipientCount).toBe(2);
    // All + Brno: Reg 2 only (mama.spolecna) = 1.
    expect((await preview({ status: 'all', boardingPlaceId: BRNO })).body.recipientCount).toBe(1);
    // All + own transport: Reg 4 only (bounced.rodic) = 1.
    expect((await preview({ status: 'all', boardingPlaceId: 'own' })).body.recipientCount).toBe(1);
    // Overdue: Reg 1 only (submitted Apr 1, due Apr 15, today Apr 20) = 2.
    expect((await preview({ status: 'overdue' })).body.recipientCount).toBe(2);
    // Unsigned consents, missing documents, unfinished health record: Reg 1 + Reg 4 (Reg 2 completed all three) = 3.
    expect((await preview({ status: 'unsigned_consents' })).body.recipientCount).toBe(3);
    expect((await preview({ status: 'missing_documents' })).body.recipientCount).toBe(3);
    expect((await preview({ status: 'unfinished_health_record' })).body.recipientCount).toBe(3);
  });

  it('filters preview and sends by oddilId when the Oddíly module is enabled and records oddilName in history', async () => {
    const campDetail = (await http().get(`/api/camps/${campId}`).set(owner)).body as { modules: object };
    await http()
      .patch(`/api/camps/${campId}`)
      .set(owner)
      .send({ modules: { ...campDetail.modules, oddily: true } });

    const foxes = (await http().post(`/api/turnusy/${turnusId}/oddily`).set(owner).send({ name: 'Lišky' })).body as {
      id: string;
    };
    const bears = (await http().post(`/api/turnusy/${turnusId}/oddily`).set(owner).send({ name: 'Medvědi' })).body as {
      id: string;
    };
    const board = (await http().get(`/api/turnusy/${turnusId}/oddily`).set(owner)).body as {
      participants: { id: string; firstName: string }[];
    };
    const jan = board.participants.find(({ firstName }) => firstName === 'Jan');
    const lucka = board.participants.find(({ firstName }) => firstName === 'Lucka');

    expect(jan).toBeDefined();
    expect(lucka).toBeDefined();

    await http()
      .put(`/api/turnusy/${turnusId}/oddily/participants/${jan!.id}/assignment`)
      .set(owner)
      .send({ oddilId: foxes.id });
    await http()
      .put(`/api/turnusy/${turnusId}/oddily/participants/${lucka!.id}/assignment`)
      .set(owner)
      .send({ oddilId: bears.id });

    const previewFoxes = await preview({ status: 'all', oddilId: foxes.id });
    expect(previewFoxes.status).toBe(200);
    expect(previewFoxes.body).toMatchObject({
      recipientCount: 1,
      oddily: [
        { id: foxes.id, name: 'Lišky' },
        { id: bears.id, name: 'Medvědi' },
      ],
      availableFilters: { oddily: true },
    });

    const sent = await send({
      audienceFilter: { status: 'all', oddilId: foxes.id },
      subject: 'Zpráva pro Lišky',
      body: 'Vezměte si baterku.',
    });
    expect(sent.status).toBe(201);
    expect(sent.body).toMatchObject({
      recipientCount: 1,
      oddilName: 'Lišky',
      audienceFilter: { status: 'all', oddilId: foxes.id },
    });

    await jobs().drain();
    expect(mail().sent.map(({ to }) => to)).toEqual([['mama.spolecna@example.com']]);

    const items = (await history()).body as { subject: string; oddilName: string | null }[];
    expect(items[0]).toMatchObject({ subject: 'Zpráva pro Lišky', oddilName: 'Lišky' });
  });

  it('sends one paced job per unique deliverable guardian, preserves paragraphs, escapes HTML, persists history and audits', async () => {
    const response = await send({
      audienceFilter: { status: 'all' },
      subject: 'Pokyny k odjezdu',
      body: 'Dobrý den,\n\nsraz je v 8:00 u autobusu.\n<b>Bez HTML</b>',
    });

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      turnusId,
      sentByAdminName: ownerEmail,
      audienceFilter: { status: 'all' },
      subject: 'Pokyny k odjezdu',
      recipientCount: 3,
      skippedUndeliverableCount: 0,
    });

    // Verify jobs landed on the dedicated paced bulk-mail queue with staggered per-Organisation delays.
    const config: ConfigService<Env, true> = app().get(ConfigService);
    const paceMs = config.get('bulkMail', { infer: true }).paceMs;
    const bulkQueue = new Queue(BULK_MAIL_QUEUE, { connection: { url: config.get('REDIS_URL', { infer: true }) } });
    try {
      const waiting = await bulkQueue.getWaiting();
      const delayed = await bulkQueue.getDelayed();
      expect(waiting).toHaveLength(1);
      expect(delayed).toHaveLength(2);
      expect(delayed.map(({ delay }) => delay).sort((a, b) => a - b)).toEqual([paceMs, paceMs * 2]);
    } finally {
      await bulkQueue.close();
    }

    await jobs().drain();

    // Exactly 3 individual single-recipient emails: deduplicated mama.spolecna, no access email, no cancelled.
    expect(mail().sent).toHaveLength(3);
    for (const email of mail().sent) {
      expect(email.to).toHaveLength(1);
      expect(email.replyTo).toBe('tabor@example.com');
      expect(email.from).toContain('Letní tábor');
      expect(email.subject).toBe('Pokyny k odjezdu');
      expect(email.html).toContain('Dobrý den,');
      expect(email.html).toContain('sraz je v 8:00 u autobusu.');
      expect(email.html).toContain('&lt;b&gt;Bez HTML&lt;/b&gt;');
      expect(email.html).not.toContain('<b>Bez HTML</b>');
      expect(email.attachments).toEqual([]);
    }
    const recipients = mail()
      .sent.map(({ to }) => to[0])
      .sort();
    expect(recipients).toEqual(['bounced.rodic@example.com', 'mama.spolecna@example.com', 'tata.praha@example.com']);

    // History returns newest-first and resolves boardingPlaceLabel even for a read-only admin.
    clock().set(new Date('2027-04-20T11:00:00Z'));
    const second = await send({
      audienceFilter: { status: 'overdue', boardingPlaceId: PRAHA },
      subject: 'Druhá zpráva',
      body: 'Připomínka',
    });
    expect(second.status).toBe(201);
    expect(second.body.boardingPlaceLabel).toBe('Praha, Florenc');

    const reader = (
      await createAdmin(app(), { memberOf: [organisationId], permissions: { registrations: 'read' } })
    ).headers(organisationId);
    const list = await history(reader);
    expect(list.status).toBe(200);
    expect(
      (list.body as { subject: string; boardingPlaceLabel: string | null }[]).map(
        ({ subject, boardingPlaceLabel }) => ({ subject, boardingPlaceLabel }),
      ),
    ).toEqual([
      { subject: 'Druhá zpráva', boardingPlaceLabel: 'Praha, Florenc' },
      { subject: 'Pokyny k odjezdu', boardingPlaceLabel: null },
    ]);

    // Audit entry recorded.
    const audit = await query<{ action: string; subject: string; recipient_count: string }>(
      `SELECT action, changes->'subject'->>'new' AS subject, changes->'recipientCount'->>'new' AS recipient_count
       FROM audit_entries WHERE action = 'turnus_message.send' ORDER BY id ASC`,
    );
    expect(audit).toEqual([
      { action: 'turnus_message.send', subject: 'Pokyny k odjezdu', recipient_count: '3' },
      { action: 'turnus_message.send', subject: 'Druhá zpráva', recipient_count: '2' },
    ]);
  });

  it('skips undeliverable guardian emails on send, counts them, and returns participants with phones in preview', async () => {
    // Mark bounced.rodic (only guardian of Reg 4) and tata.praha (second guardian of Reg 1, whose first guardian is still deliverable).
    await markUndeliverable('bounced.rodic@example.com');
    await markUndeliverable('tata.praha@example.com');

    const prev = await preview({ status: 'all' });
    expect(prev.status).toBe(200);
    expect(prev.body).toMatchObject({
      recipientCount: 1,
      skippedUndeliverableCount: 2,
      undeliverableParticipants: [
        {
          participantId: undeliverableParticipantId,
          participantName: 'Lucka Nedoručitelná',
          guardianNames: ['Tomáš Nedoručitelný'],
          guardianPhones: ['+420 601 234 567'],
        },
      ],
    });

    const sent = await send({
      audienceFilter: { status: 'all' },
      subject: 'Důležité info',
      body: 'Vezměte pláštěnku.',
    });
    expect(sent.status).toBe(201);
    expect(sent.body).toMatchObject({ recipientCount: 1, skippedUndeliverableCount: 2 });

    await jobs().drain();
    expect(mail().sent.map(({ to }) => to)).toEqual([['mama.spolecna@example.com']]);
  });

  it('sends a single preview copy to the logged-in admin on test send without writing history', async () => {
    const response = await sendTest({ subject: 'Testovací zpráva', body: 'Obsah testu.' });
    expect(response.status).toBe(204);

    await jobs().drain();
    expect(mail().sent).toHaveLength(1);
    expect(mail().sent[0]?.to).toEqual([ownerEmail]);
    expect(mail().sent[0]?.subject).toBe('Testovací zpráva');
    expect((await history()).body).toEqual([]);
  });

  it('returns 409 when no registered participant matches or every matching guardian is undeliverable', async () => {
    const empty = await send({
      audienceFilter: { status: 'overdue', boardingPlaceId: BRNO },
      subject: 'Prázdný filtr',
      body: 'Nikomu nepůjde.',
    });

    expect(empty.status).toBe(409);
    expect(empty.body.code).toBe('turnus_message_no_recipients');

    // When all matching participants only have undeliverable guardians, send refuses with 409 and stores no history.
    await markUndeliverable('bounced.rodic@example.com');
    const allUndeliverable = await send({
      audienceFilter: { status: 'all', boardingPlaceId: 'own' },
      subject: 'Nedoručitelní',
      body: 'Nikdo nemá doručitelný e-mail.',
    });

    expect(allUndeliverable.status).toBe(409);
    expect(allUndeliverable.body.code).toBe('turnus_message_no_recipients');
    expect((await history()).body).toEqual([]);
  });

  it('refuses sends and delivers zero emails for a suspended Organisation', async () => {
    const suspendedOrgId = await createOrganisation(app());
    const suspendedCampId = await createCamp(app(), suspendedOrgId, 'Pozastavený tábor', 'pozastaveny');
    const suspendedOwner = (await createAdmin(app(), { memberOf: [suspendedOrgId], owner: true })).headers(
      suspendedOrgId,
    );
    const suspendedReg = await submitRegistration(app(), suspendedOrgId, suspendedCampId, {
      answers: { guardianEmail: 'eva.susp@example.com' },
    });
    const suspendedTurnusId =
      (await query<{ turnus_id: string }>('SELECT turnus_id FROM registrations WHERE id = $1', [suspendedReg.id]))[0]
        ?.turnus_id ?? '';
    await jobs().drain();
    mail().sent.length = 0;

    // Enqueue one message before suspension, then suspend before the worker drains: zero emails delivered.
    const queuedBeforeSuspend = await send(
      { audienceFilter: { status: 'all' }, subject: 'Fronta před pozastavením', body: 'Nesmí odejít.' },
      suspendedOwner,
      suspendedTurnusId,
    );
    expect(queuedBeforeSuspend.status).toBe(201);

    await query(`UPDATE organisations SET status = 'suspended' WHERE id = $1`, [suspendedOrgId]);

    // Once suspended, both send and test-send are refused with 403 organisation_suspended without adding history.
    const refusedSend = await send(
      { audienceFilter: { status: 'all' }, subject: 'Zpráva z pozastavené', body: 'Nesmí se ani uložit.' },
      suspendedOwner,
      suspendedTurnusId,
    );
    expect(refusedSend.status).toBe(403);
    expect(refusedSend.body.code).toBe('organisation_suspended');

    const refusedTest = await sendTest({ subject: 'Test', body: 'Nesmí odejít.' }, suspendedOwner, suspendedTurnusId);
    expect(refusedTest.status).toBe(403);
    expect(refusedTest.body.code).toBe('organisation_suspended');

    await jobs().drain();
    expect(mail().sent).toEqual([]);
    expect((await history(suspendedOwner, suspendedTurnusId)).body).toHaveLength(1);
  });

  it('enforces Registrations read on history, Registrations write on preview/test/send, and tenant isolation', async () => {
    const otherId = await createOrganisation(app());
    const otherOwner = (await createAdmin(app(), { memberOf: [otherId], owner: true })).headers(otherId);

    await expectPermission(['registrations', 'read'], organisationId, (headers) => history(headers));
    await expectPermission(['registrations', 'write'], organisationId, (headers) =>
      preview({ status: 'all' }, headers),
    );
    await expectPermission(['registrations', 'write'], organisationId, (headers) =>
      sendTest({ subject: 'Test', body: 'Text' }, headers),
    );
    await expectPermission(['registrations', 'write'], organisationId, (headers) =>
      send({ audienceFilter: { status: 'all' }, subject: 'Test', body: 'Text' }, headers),
    );

    await expectIsolated(() => history(otherOwner));
    await expectIsolated(() => preview({ status: 'all' }, otherOwner));
    await expectIsolated(() => sendTest({ subject: 'Test', body: 'Text' }, otherOwner));
    await expectIsolated(() => send({ audienceFilter: { status: 'all' }, subject: 'Test', body: 'Text' }, otherOwner));
  });
});

describe('per-Organisation bulk mail throttling', () => {
  const { app, http, clock, database, jobs, mail } = useTestApp({
    env: {
      BULK_MAIL_HOURLY_LIMIT_PER_ORGANISATION: '3',
      BULK_MAIL_DAILY_LIMIT_PER_ORGANISATION: '5',
      TEST_EMAIL_LIMIT_PER_ADMIN: '1',
    },
  });

  const query = <T>(sql: string, values: unknown[] = []) =>
    withClient(database().ownerUrl, async (client) => (await client.query(sql, values)).rows as T[]);

  it('enforces shared hourly and daily per-Organisation recipient caps across bulk messages and reminders', async () => {
    clock().set(new Date('2027-04-01T10:00:00Z'));
    const orgA = await createOrganisation(app());
    const campA = await createCamp(app(), orgA, 'Tábor A', 'tabor-a');
    const ownerA = (await createAdmin(app(), { memberOf: [orgA], owner: true })).headers(orgA);
    const campADetail = (await http().get(`/api/camps/${campA}`).set(ownerA)).body as { modules: object };
    await http()
      .patch(`/api/camps/${campA}`)
      .set(ownerA)
      .send({ modules: { ...campADetail.modules, consents: true } });
    await http()
      .post(`/api/camps/${campA}/consents`)
      .set(ownerA)
      .send({
        title: 'Souhlas',
        introduction: '',
        items: [{ id: RULES, kind: 'must_agree', text: 'Souhlasím.' }],
        withdrawable: false,
        fileId: null,
      });
    const regA = await submitRegistration(app(), orgA, campA, {
      secondGuardian: true,
      answers: { guardianEmail: 'g1@example.com', secondGuardianEmail: 'g2@example.com' },
    });
    const turnusA =
      (await query<{ turnus_id: string }>('SELECT turnus_id FROM registrations WHERE id = $1', [regA.id]))[0]
        ?.turnus_id ?? '';

    const orgB = await createOrganisation(app());
    const campB = await createCamp(app(), orgB, 'Tábor B', 'tabor-b');
    const ownerB = (await createAdmin(app(), { memberOf: [orgB], owner: true })).headers(orgB);
    const regB = await submitRegistration(app(), orgB, campB, {
      answers: { guardianEmail: 'orgb@example.com' },
    });
    const turnusB =
      (await query<{ turnus_id: string }>('SELECT turnus_id FROM registrations WHERE id = $1', [regB.id]))[0]
        ?.turnus_id ?? '';

    await jobs().drain();
    mail().sent.length = 0;

    // 1st send in Org A: 2 recipients (hourly 2/3, daily 2/5) -> succeeds.
    const first = await http()
      .post(`/api/turnusy/${turnusA}/messages`)
      .set(ownerA)
      .send({ audienceFilter: { status: 'all' }, subject: 'Zpráva 1', body: 'Obsah 1' });
    expect(first.status).toBe(201);

    // 2nd send in Org A (2 more recipients -> 4 > hourly cap 3) -> 429 requests_throttled!
    const throttledMessage = await http()
      .post(`/api/turnusy/${turnusA}/messages`)
      .set(ownerA)
      .send({ audienceFilter: { status: 'all' }, subject: 'Zpráva 2', body: 'Obsah 2' });
    expect(throttledMessage.status).toBe(429);
    expect(throttledMessage.body.code).toBe('requests_throttled');

    // Payment and open-items reminders in Org A share the same per-Organisation bulk cap (2 more -> 4 > 3) -> 429!
    const throttledReminder = await http()
      .post(`/api/turnusy/${turnusA}/payment-reminders`)
      .set(ownerA)
      .send({ overdueOnly: false });
    expect(throttledReminder.status).toBe(429);
    expect(throttledReminder.body.code).toBe('requests_throttled');

    const throttledOpenItems = await http().post(`/api/turnusy/${turnusA}/open-items-reminders`).set(ownerA);
    expect(throttledOpenItems.status).toBe(429);
    expect(throttledOpenItems.body.code).toBe('requests_throttled');

    // Org B is unaffected by Org A's cap -> succeeds.
    const orgBSend = await http()
      .post(`/api/turnusy/${turnusB}/messages`)
      .set(ownerB)
      .send({ audienceFilter: { status: 'all' }, subject: 'Zpráva B', body: 'Obsah B' });
    expect(orgBSend.status).toBe(201);

    // Advance 61 minutes: Org A's hourly window resets, daily is 2/5 -> 2 more recipients allowed (daily 4/5).
    clock().set(new Date('2027-04-01T11:01:00Z'));
    const afterHour = await http()
      .post(`/api/turnusy/${turnusA}/payment-reminders`)
      .set(ownerA)
      .send({ overdueOnly: false });
    expect(afterHour.status).toBe(201);

    await jobs().drain();
    // Every bulk mail job (Turnus messages + payment reminders) must send to exactly 1 recipient address.
    expect(mail().sent.length).toBeGreaterThanOrEqual(5);
    for (const sent of mail().sent) {
      expect(sent.to).toHaveLength(1);
    }

    // Advance another 61 minutes: hourly is 0/3, but daily is 4/5 -> 2 more would be 6 > 5 -> 429!
    clock().set(new Date('2027-04-01T12:02:00Z'));
    const dailyThrottled = await http()
      .post(`/api/turnusy/${turnusA}/messages`)
      .set(ownerA)
      .send({ audienceFilter: { status: 'all' }, subject: 'Přes denní limit', body: 'Obsah' });
    expect(dailyThrottled.status).toBe(429);
    expect(dailyThrottled.body.code).toBe('requests_throttled');

    // Test send is rate-limited per admin (limit 1).
    const test1 = await http()
      .post(`/api/turnusy/${turnusA}/messages/test`)
      .set(ownerA)
      .send({ subject: 'Test 1', body: 'Text' });
    expect(test1.status).toBe(204);
    const test2 = await http()
      .post(`/api/turnusy/${turnusA}/messages/test`)
      .set(ownerA)
      .send({ subject: 'Test 2', body: 'Text' });
    expect(test2.status).toBe(429);
    expect(test2.body.code).toBe('requests_throttled');
  });
});
