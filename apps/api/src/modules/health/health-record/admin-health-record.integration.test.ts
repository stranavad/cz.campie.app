import { beforeEach, describe, expect, it } from 'vitest';

import { DEFAULT_HEALTH_FORM_DEFINITION } from '@repo/schema/health';

import {
  createAdmin,
  createCamp,
  createGuardianSession,
  createOrganisation,
  submitRegistration,
  type RequestHeaders,
} from '../../../testing/fixtures.ts';
import { withClient } from '../../../testing/services/postgres.ts';
import { useTestApp } from '../../../testing/test-app.ts';

const JANA = 'jana.testovaci@example.com';
const PETR = 'petr.testovaci@example.com';
const PDF = Buffer.from('%PDF-1.7 lekarska-zprava-epipen');
const PNG = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from('fake-png-content')]);
const CUSTOM_HEALTH_FIELD_ID = '0190a2b4-0000-7000-8000-000000000501';

describe('admin Health records (/platform/zdravotnik)', () => {
  const { app, http, clock, database, jobs, files, mail, expectIsolated, expectPermission } = useTestApp();

  let organisationId: string;
  let campId: string;
  let owner: RequestHeaders;
  let healthReader: RequestHeaders;
  let healthWriter: RequestHeaders;
  let regReaderNoHealth: RequestHeaders;
  let registrationId: string;
  let turnusId: string;
  let childIds: string[];
  let asJana: RequestHeaders;

  const query = <T>(sql: string, values: unknown[] = []) =>
    withClient(database().ownerUrl, async (client) => (await client.query(sql, values)).rows as T[]);

  const listPath = (id = turnusId) => `/api/turnusy/${id}/health-records`;
  const detailPath = (participantId = childIds[0]) => `/api/participants/${participantId}/health-record`;

  async function enableAndPublishHealthForm(
    targetCampId = campId,
    definition = DEFAULT_HEALTH_FORM_DEFINITION,
    completeByDaysBeforeStart: number | null = 14,
  ) {
    const camp = (await http().get(`/api/camps/${targetCampId}`).set(owner)).body as { modules: object };

    await http()
      .patch(`/api/camps/${targetCampId}`)
      .set(owner)
      .send({ modules: { ...camp.modules, healthRecord: true } });
    await http()
      .put(`/api/camps/${targetCampId}/health-form/draft`)
      .set(owner)
      .send({ definition, completeByDaysBeforeStart });
    const published = await http().post(`/api/camps/${targetCampId}/health-form/publish`).set(owner);

    expect(published.status).toBe(201);
  }

  beforeEach(async () => {
    clock().set(new Date('2027-05-01T10:00:00Z'));
    organisationId = await createOrganisation(app(), { status: 'approved' });
    campId = await createCamp(app(), organisationId, 'Letní tábor', 'letni-tabor');
    owner = (await createAdmin(app(), { memberOf: [organisationId], owner: true })).headers(organisationId);
    healthReader = (
      await createAdmin(app(), {
        memberOf: [organisationId],
        permissions: {
          registrations: 'none',
          campSettings: 'none',
          health: 'read',
          oddily: 'none',
          vedouci: 'none',
        },
      })
    ).headers(organisationId);
    healthWriter = (
      await createAdmin(app(), {
        memberOf: [organisationId],
        permissions: {
          registrations: 'none',
          campSettings: 'none',
          health: 'write',
          oddily: 'none',
          vedouci: 'none',
        },
      })
    ).headers(organisationId);
    regReaderNoHealth = (
      await createAdmin(app(), {
        memberOf: [organisationId],
        permissions: {
          registrations: 'read',
          campSettings: 'none',
          health: 'none',
          oddily: 'none',
          vedouci: 'none',
        },
      })
    ).headers(organisationId);

    // Publish a Registration form with birthNumber, insurer and healthNote enabled so we can verify clinical extraction
    await http()
      .put(`/api/camps/${campId}/registration-form/draft`)
      .set(owner)
      .send({
        definition: {
          standard: [
            { key: 'birthNumber', state: 'optional' },
            { key: 'insurer', state: 'optional' },
            { key: 'healthNote', state: 'optional' },
          ],
          custom: [],
        },
        maxParticipants: 3,
        declarations: [],
      })
      .expect(200);
    await http().post(`/api/camps/${campId}/registration-form/versions`).set(owner).expect(201);

    const submitted = await submitRegistration(app(), organisationId, campId, {
      turnus: { startDate: '2027-07-10', endDate: '2027-07-17' },
      secondGuardian: true,
      children: [
        {
          firstName: 'Ema',
          lastName: 'Testovací',
          birthDate: '2016-05-04',
          birthNumber: '165504/0024',
          insurer: '111',
          healthNote: 'Alergie na pyl z přihlášky',
        },
        {
          firstName: 'Matěj',
          lastName: 'Testovací',
          birthDate: '2019-08-20',
          insurer: '205',
        },
      ],
    });
    registrationId = submitted.id;

    const [reg] = await query<{ turnus_id: string }>('SELECT turnus_id FROM registrations WHERE id = $1', [
      registrationId,
    ]);
    turnusId = reg?.turnus_id ?? '';

    const participants = await query<{ id: string }>(
      'SELECT id FROM participants WHERE registration_id = $1 ORDER BY position',
      [registrationId],
    );
    childIds = participants.map(({ id }) => id);

    asJana = (await createGuardianSession(app(), organisationId, JANA)).headers;
    await enableAndPublishHealthForm();
    await jobs().drain();
    mail().sent.length = 0;
  });

  it('lets a Health:read-only admin load Turnus clinical list and Participant detail without Registrations or Camp settings access, and blocks writes & registration endpoints', async () => {
    // Guardian fills Ema's Health record with EpiPen = true and empty cave (testing EpiPen independent of cave!)
    await http()
      .post(`/api/portal/registrations/${registrationId}/participants/${childIds[0]}/health-record/complete`)
      .set(asJana)
      .send({
        version: 0,
        answers: {
          insurer: '211',
          gpName: 'MUDr. Jana Lékařová',
          gpPhone: '+420 601 111 222',
          hasEpipen: true,
          allergiesFood: 'Arašídy',
          swimmer: 'no',
          bedwetting: false,
        },
        medications: [{ name: 'EpiPen 0,15 mg', dosage: 'Dle potřeby', purpose: 'Anafylaxe', selfAdminister: false }],
      })
      .expect(200);

    // Health-flagged E8 document requirement (Posudek) + guardian upload
    const docType = await http()
      .post(`/api/camps/${campId}/document-types`)
      .set(owner)
      .send({
        kind: 'requirement',
        name: 'Posudek od lékaře',
        description: '',
        dueDate: '2027-07-01',
        health: true,
        turnusIds: [],
      })
      .expect(201);
    const camp = (await http().get(`/api/camps/${campId}`).set(owner)).body as { modules: object };
    await http()
      .patch(`/api/camps/${campId}`)
      .set(owner)
      .send({ modules: { ...camp.modules, documents: true } })
      .expect(200);
    await http()
      .post(`/api/portal/registrations/${registrationId}/participants/${childIds[0]}/documents/${docType.body.id}`)
      .set(asJana)
      .attach('file', PDF, 'posudek.pdf')
      .expect(201);

    // Selected turnus reports hasHealthFeatures for Health:read-only admin
    const selected = await http().get('/api/selected-turnus').set(healthReader).expect(200);
    expect(selected.body.hasHealthFeatures).toBe(true);
    expect(selected.body.turnusy[0]?.hasHealthFeatures).toBe(true);
    expect(selected.body.turnusy[0]?.hasHealthRecords).toBe(true);
    expect(selected.body.turnusy[0]?.hasCampHealthLog).toBe(false);

    // Turnus clinical list works without registrations:read
    const listRes = await http().get(listPath()).set(healthReader).expect(200);
    expect(listRes.body.healthRecordEnabled).toBe(true);
    expect(listRes.body.healthIncidentSharedEmailEnabled).toBe(false);
    expect(listRes.body.healthRecordPublished).toBe(true);
    expect(listRes.body.participants).toHaveLength(2);

    const ema = listRes.body.participants.find((p: { participantId: string }) => p.participantId === childIds[0]);
    expect(ema).toMatchObject({
      firstName: 'Ema',
      lastName: 'Testovací',
      birthDate: '2016-05-04',
      ageOnStart: 11,
      oddil: null,
      birthNumber: '165504/0024',
      insurer: '211',
      status: 'filled',
      source: 'digital',
      flags: {
        hasCave: false,
        hasEpipen: true,
        hasAllergies: true,
        hasMedications: true,
        hasDiet: false,
        swimmer: 'no',
        bedwetting: false,
      },
      healthDocuments: [
        { documentTypeId: docType.body.id, name: 'Posudek od lékaře', status: 'pending', onPaper: false },
      ],
    });
    expect(ema.guardians).toHaveLength(2);
    expect(ema.guardians[0]?.phone).toBeTruthy();

    // Participant detail returns decrypted record, 5-min attachment links, registrationHealthNote, E8 health docs
    await http()
      .post(`/api/portal/registrations/${registrationId}/participants/${childIds[0]}/health-record/attachments`)
      .set(asJana)
      .attach('file', PDF, 'zprava.pdf')
      .field('label', 'Alergologie')
      .expect(201);

    const detailRes = await http().get(detailPath(childIds[0])).set(healthReader).expect(200);
    expect(detailRes.body.participant).toMatchObject({
      birthNumber: '165504/0024',
      insurer: '211',
    });
    expect(detailRes.body.registrationHealthNote).toBe('Alergie na pyl z přihlášky');
    expect(detailRes.body.record.flags.hasEpipen).toBe(true);
    expect(detailRes.body.record.flags.hasCave).toBe(false);
    expect(detailRes.body.record.attachments).toHaveLength(1);
    expect(detailRes.body.record.attachments[0]?.download.url).toMatch(/^\/api\/downloads\//);
    expect(detailRes.body.healthDocuments).toHaveLength(1);
    expect(detailRes.body.healthDocuments[0]?.uploads[0]?.file).toBeNull(); // E8 health doc stays audited via download endpoint

    // Attachment download link actually streams decrypted PDF
    const downloadRes = await http().get(detailRes.body.record.attachments[0].download.url).expect(200);
    expect(Buffer.from(downloadRes.body).toString('utf8')).toContain('lekarska-zprava-epipen');

    // Health:read receives 403 on write/on-paper/reopen/attachments AND on registration/camp endpoints
    expect((await http().put(detailPath(childIds[0])).set(healthReader).send({ version: 1, answers: {} })).status).toBe(
      403,
    );
    expect(
      (
        await http()
          .post(`${detailPath(childIds[0])}/on-paper`)
          .set(healthReader)
          .send({})
      ).status,
    ).toBe(403);
    expect(
      (
        await http()
          .post(`${detailPath(childIds[0])}/reopen`)
          .set(healthReader)
          .send({})
      ).status,
    ).toBe(403);
    expect(
      (
        await http()
          .post(`${detailPath(childIds[0])}/attachments`)
          .set(healthReader)
          .attach('file', PNG, 'a.png')
      ).status,
    ).toBe(403);
    expect((await http().get(`/api/turnusy/${turnusId}/participants`).set(healthReader)).status).toBe(403);
    expect((await http().get(`/api/registrations/${registrationId}`).set(healthReader)).status).toBe(403);
    expect((await http().get(`/api/registrations/${registrationId}/ledger`).set(healthReader)).status).toBe(403);
    expect((await http().get(`/api/camps/${campId}/email-texts`).set(healthReader)).status).toBe(403);
  });

  it('audits every list_view and view, hides health* audit entries without Health:read, and scrubs Participant-targeted entries on erasure', async () => {
    await http().get(listPath()).set(healthReader).expect(200);
    await http().get(detailPath(childIds[0])).set(healthReader).expect(200);
    await http().get(detailPath(childIds[0])).set(healthReader).expect(200);

    const viewEntries = await query<{ action: string; target_type: string; target_id: string }>(
      `SELECT action, target_type, target_id FROM audit_entries WHERE action IN ('health_record.list_view', 'health_record.view') ORDER BY id`,
    );
    expect(viewEntries).toEqual([
      { action: 'health_record.list_view', target_type: 'turnus', target_id: turnusId },
      { action: 'health_record.view', target_type: 'participant', target_id: childIds[0] },
      { action: 'health_record.view', target_type: 'participant', target_id: childIds[0] },
    ]);

    // Upload an attachment so we also verify storage cleanup on erasure
    await http()
      .post(`${detailPath(childIds[0])}/attachments`)
      .set(healthWriter)
      .attach('file', PDF, 'zprava.pdf')
      .field('label', 'Tajná diagnóza')
      .expect(201);
    const [attachmentRow] = await query<{ file_id: string }>(
      `SELECT a.file_id FROM health_record_attachments a
       JOIN health_records r ON r.id = a.health_record_id
       WHERE r.participant_id = $1`,
      [childIds[0]],
    );
    const attachmentFileId = attachmentRow?.file_id ?? '';
    expect(attachmentFileId).toBeTruthy();
    expect(files().objects.has(`${organisationId}/${attachmentFileId}`)).toBe(true);

    // Registration history for admin WITHOUT health:read hides all health* entries
    const historyWithoutHealth = await http()
      .get(`/api/registrations/${registrationId}/history`)
      .set(regReaderNoHealth)
      .expect(200);
    expect(historyWithoutHealth.body.some((entry: { action: string }) => entry.action.startsWith('health'))).toBe(
      false,
    );

    // Registration history for Owner (has health:read) includes health_record.view & attachment_add
    const historyWithHealth = await http().get(`/api/registrations/${registrationId}/history`).set(owner).expect(200);
    expect(historyWithHealth.body.map((e: { action: string }) => e.action)).toEqual(
      expect.arrayContaining(['health_record.view', 'health_record.attachment_add']),
    );

    // Erase the Registration: Participant-targeted health_record.* audit entries are scrubbed, records & files gone
    await http().post(`/api/registrations/${registrationId}/erase`).set(owner).expect(204);
    await jobs().drain();

    const scrubbed = await query<{
      action: string;
      changes: unknown;
      encrypted_fields: string[];
      ip_address: string | null;
    }>(
      `SELECT action, changes, encrypted_fields, ip_address FROM audit_entries WHERE target_id = $1 AND action LIKE 'health_record.%'`,
      [childIds[0]],
    );
    expect(scrubbed.length).toBeGreaterThanOrEqual(3);
    for (const entry of scrubbed) {
      expect(entry.changes).toBeNull();
      expect(entry.encrypted_fields).toEqual([]);
      expect(entry.ip_address).toBeNull();
    }

    expect(await query('SELECT id FROM health_records WHERE participant_id = $1', [childIds[0]])).toEqual([]);
    expect(await query('SELECT id FROM files WHERE id = $1', [attachmentFileId])).toEqual([]);
    expect(files().objects.has(`${organisationId}/${attachmentFileId}`)).toBe(false);
  });

  it('lets Health:write directly edit a Filled Health record on/after Turnus.startDate without reopening or emailing', async () => {
    // Guardian completes before Turnus start
    await http()
      .post(`/api/portal/registrations/${registrationId}/participants/${childIds[0]}/health-record/complete`)
      .set(asJana)
      .send({
        version: 0,
        answers: { insurer: '111', swimmer: 'yes' },
        medications: [],
      })
      .expect(200);

    // Advance clock ON/AFTER Turnus.startDate (2027-07-10)
    clock().set(new Date('2027-07-12T10:00:00Z'));
    // Refresh admin session after advancing clock past 12h session TTL
    healthWriter = (
      await createAdmin(app(), {
        memberOf: [organisationId],
        permissions: { registrations: 'none', campSettings: 'none', health: 'write', oddily: 'none', vedouci: 'none' },
      })
    ).headers(organisationId);

    // Direct admin edit of a Filled record after Turnus.startDate succeeds without reopening or emailing
    const edited = await http()
      .put(detailPath(childIds[0]))
      .set(healthWriter)
      .send({
        version: 1,
        answers: { insurer: '111', swimmer: 'weak', cave: 'Nová alergie na penicilin' },
        medications: [{ name: 'Zyrtec', dosage: '1 tbl večer', purpose: 'Alergie', selfAdminister: false }],
      })
      .expect(200);

    expect(edited.body.record).toMatchObject({
      status: 'filled',
      source: 'digital',
      version: 2,
      answers: { insurer: '111', swimmer: 'weak', cave: 'Nová alergie na penicilin' },
      flags: { hasCave: true, hasMedications: true, swimmer: 'weak' },
    });

    await jobs().drain();
    expect(mail().sent).toEqual([]);

    // Stale version rejected with 409 health_record_conflict
    const conflictRes = await http()
      .put(detailPath(childIds[0]))
      .set(healthWriter)
      .send({ version: 1, answers: { insurer: '111', swimmer: 'yes' }, medications: [] })
      .expect(409);
    expect(conflictRes.body.code).toBe('health_record_conflict');

    // Audit entry never logs encrypted plaintext
    const auditRows = await query<{ changes: unknown; encrypted_fields: string[] }>(
      `SELECT changes, encrypted_fields FROM audit_entries WHERE action = 'health_record.update' AND target_id = $1`,
      [childIds[0]],
    );
    expect(auditRows).toHaveLength(1);
    expect(JSON.stringify(auditRows)).not.toContain('penicilin');
    expect(JSON.stringify(auditRows)).not.toContain('Zyrtec');
    expect(auditRows[0]?.encrypted_fields).toEqual(expect.arrayContaining(['swimmer', 'cave', 'medications']));

    // Admin can upload and delete attachments after Turnus.startDate too (never orphans storage object)
    const uploaded = await http()
      .post(`${detailPath(childIds[0])}/attachments`)
      .set(healthWriter)
      .attach('file', PNG, 'recept.png')
      .field('label', 'Recept')
      .expect(201);
    const objectsWithAttachment = files().objects.size;

    await http()
      .delete(`${detailPath(childIds[0])}/attachments/${uploaded.body.attachment.id}`)
      .set(healthWriter)
      .expect(204);
    await jobs().drain();
    expect(files().objects.size).toBe(objectsWithAttachment - 1);
  });

  it('marks on-paper (satisfies checklist, locks Guardian edits) and reopens (preserves answers, unlocks Guardian, sends health_record_reopened to both Guardians respecting Camp switch)', async () => {
    // Guardian saves a draft answer first
    await http()
      .put(`/api/portal/registrations/${registrationId}/participants/${childIds[0]}/health-record`)
      .set(asJana)
      .send({ version: 0, answers: { allergiesFood: 'Ořechy', insurer: '111' }, medications: [] })
      .expect(200);

    // Mark on-paper
    const onPaper = await http()
      .post(`${detailPath(childIds[0])}/on-paper`)
      .set(healthWriter)
      .send({ version: 1 })
      .expect(200);
    expect(onPaper.body.record).toMatchObject({
      status: 'filled',
      source: 'paper',
      version: 2,
      answers: { allergiesFood: 'Ořechy', insurer: '111' },
    });
    expect(onPaper.body.record.completedAt).not.toBeNull();

    // Checklist item is now done
    const checklistFilled = await http()
      .get(`/api/portal/registrations/${registrationId}/checklist`)
      .set(asJana)
      .expect(200);
    const emaItemFilled = checklistFilled.body.participants[0]?.items.find(
      (i: { kind: string }) => i.kind === 'health_record',
    );
    expect(emaItemFilled).toMatchObject({ kind: 'health_record', state: 'done', done: true });

    // Guardian online edits are locked by paper source
    const lockedRes = await http()
      .put(`/api/portal/registrations/${registrationId}/participants/${childIds[0]}/health-record`)
      .set(asJana)
      .send({ version: 2, answers: { allergiesFood: 'Změna' }, medications: [] })
      .expect(403);
    expect(lockedRes.body.code).toBe('health_record_locked');

    // Reopen with optional admin note -> sets in_progress + digital, preserves answers, opens checklist, emails both Guardians
    const reopened = await http()
      .post(`${detailPath(childIds[0])}/reopen`)
      .set(healthWriter)
      .send({ version: 2, note: 'Prosíme doplnit telefon na dětského lékaře.' })
      .expect(200);
    expect(reopened.body.record).toMatchObject({
      status: 'in_progress',
      source: 'digital',
      version: 3,
      completedAt: null,
      answers: { allergiesFood: 'Ořechy', insurer: '111' },
    });

    // Checklist item is open again
    const checklistReopened = await http()
      .get(`/api/portal/registrations/${registrationId}/checklist`)
      .set(asJana)
      .expect(200);
    const emaItemReopened = checklistReopened.body.participants[0]?.items.find(
      (i: { kind: string }) => i.kind === 'health_record',
    );
    expect(emaItemReopened).toMatchObject({ kind: 'health_record', state: 'open', done: false });

    // Guardian can edit online again
    await http()
      .put(`/api/portal/registrations/${registrationId}/participants/${childIds[0]}/health-record`)
      .set(asJana)
      .send({ version: 3, answers: { allergiesFood: 'Ořechy', gpPhone: '+420 602 333 444' }, medications: [] })
      .expect(200);

    // Drain mail jobs: both Guardians received health_record_reopened with the optional note
    await jobs().drain();
    expect(mail().sent).toHaveLength(2);
    expect(
      mail()
        .sent.map((m) => m.to[0])
        .toSorted(),
    ).toEqual([JANA, PETR].toSorted());
    for (const message of mail().sent) {
      expect(message.subject).toContain('Ema Testovací');
      expect(message.text).toContain('Prosíme doplnit telefon na dětského lékaře.');
      expect(message.html).toContain(`/portal/${registrationId}/zdravotni-list`);
    }

    // Reopen note is stored encrypted in health_records and cleared once completed again
    const [noteWhileOpen] = await query<{ encrypted_reopen_note: Buffer | null }>(
      'SELECT encrypted_reopen_note FROM health_records WHERE participant_id = $1',
      [childIds[0]],
    );
    expect(noteWhileOpen?.encrypted_reopen_note).not.toBeNull();

    await http()
      .post(`/api/portal/registrations/${registrationId}/participants/${childIds[0]}/health-record/complete`)
      .set(asJana)
      .send({
        version: 4,
        answers: { insurer: '111', allergiesFood: 'Ořechy', gpPhone: '+420 602 333 444' },
        medications: [],
      })
      .expect(200);

    const [noteAfterComplete] = await query<{ encrypted_reopen_note: Buffer | null }>(
      'SELECT encrypted_reopen_note FROM health_records WHERE participant_id = $1',
      [childIds[0]],
    );
    expect(noteAfterComplete?.encrypted_reopen_note).toBeNull();

    // Reopen again so we can verify reopening an already in_progress record fails
    await http()
      .post(`${detailPath(childIds[0])}/reopen`)
      .set(healthWriter)
      .send({ version: 5 })
      .expect(200);
    await jobs().drain();

    // Reopen audit entry exists and does not leak plaintext note
    const reopenAudits = await query<{ action: string; changes: unknown }>(
      `SELECT action, changes FROM audit_entries WHERE action = 'health_record.reopen' AND target_id = $1`,
      [childIds[0]],
    );
    expect(reopenAudits.length).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(reopenAudits)).not.toContain('telefon na dětského');

    // Reopening an already in_progress record returns 409 health_record_not_filled
    const notFilled = await http()
      .post(`${detailPath(childIds[0])}/reopen`)
      .set(healthWriter)
      .send({})
      .expect(409);
    expect(notFilled.body.code).toBe('health_record_not_filled');

    // Camp email switch off suppresses health_record_reopened email
    mail().sent.length = 0;
    await http()
      .put(`/api/camps/${campId}/email-texts/health_record_reopened`)
      .set(owner)
      .send({ subject: 'Znovu otevřeno {{deti}}', text: 'Doplňte prosím {{turnus}}.', enabled: false })
      .expect(200);
    await http()
      .post(`${detailPath(childIds[0])}/on-paper`)
      .set(healthWriter)
      .send({})
      .expect(200);
    await http()
      .post(`${detailPath(childIds[0])}/reopen`)
      .set(healthWriter)
      .send({ note: 'Poznámka' })
      .expect(200);
    await jobs().drain();
    expect(mail().sent).toEqual([]);
  });

  it('exposes compact Health record status and health answer flag on Registration detail ONLY with Health:read', async () => {
    await http()
      .post(`${detailPath(childIds[0])}/on-paper`)
      .set(healthWriter)
      .send({})
      .expect(200);

    const withoutHealth = await http().get(`/api/registrations/${registrationId}`).set(regReaderNoHealth).expect(200);
    expect(withoutHealth.body.participants[0]?.healthRecord).toBeNull();
    expect(withoutHealth.body.participants[0]?.answers.some((a: { health: boolean }) => a.health)).toBe(false);

    const withHealth = await http().get(`/api/registrations/${registrationId}`).set(owner).expect(200);
    expect(withHealth.body.participants[0]?.healthRecord).toEqual({ status: 'filled', source: 'paper' });
    expect(withHealth.body.participants[1]?.healthRecord).toEqual({ status: 'not_done', source: null });
    const healthNoteAnswer = withHealth.body.participants[0]?.answers.find(
      (a: { key: string }) => a.key === 'healthNote',
    );
    expect(healthNoteAnswer).toMatchObject({ key: 'healthNote', health: true, value: 'Alergie na pyl z přihlášky' });
  });

  it('enforces permissions and tenant isolation across all admin Health record endpoints', async () => {
    await expectPermission(['health', 'read'], organisationId, (headers) => http().get(listPath()).set(headers));
    await expectPermission(['health', 'read'], organisationId, (headers) =>
      http().get(detailPath(childIds[0])).set(headers),
    );
    await expectPermission(['health', 'write'], organisationId, (headers) =>
      http().put(detailPath(childIds[0])).set(headers).send({ version: 0, answers: {} }),
    );
    await expectPermission(['health', 'write'], organisationId, (headers) =>
      http()
        .post(`${detailPath(childIds[0])}/on-paper`)
        .set(headers)
        .send({}),
    );

    const otherOrgId = await createOrganisation(app());
    const asOther = (await createAdmin(app(), { memberOf: [otherOrgId], owner: true })).headers(otherOrgId);

    const uploaded = await http()
      .post(`${detailPath(childIds[0])}/attachments`)
      .set(healthWriter)
      .attach('file', PNG, 'zprava.png')
      .expect(201);
    await http()
      .post(`${detailPath(childIds[0])}/on-paper`)
      .set(healthWriter)
      .send({})
      .expect(200);

    await expectIsolated(() => http().get(listPath()).set(asOther));
    await expectIsolated(() => http().get(detailPath(childIds[0])).set(asOther));
    await expectIsolated(() =>
      http()
        .put(detailPath(childIds[0]))
        .set(asOther)
        .send({ version: 1, answers: { cave: 'cizí' } }),
    );
    await expectIsolated(() =>
      http()
        .post(`${detailPath(childIds[0])}/on-paper`)
        .set(asOther)
        .send({}),
    );
    await expectIsolated(() =>
      http()
        .post(`${detailPath(childIds[0])}/reopen`)
        .set(asOther)
        .send({}),
    );
    await expectIsolated(() =>
      http()
        .post(`${detailPath(childIds[0])}/attachments`)
        .set(asOther)
        .attach('file', PNG, 'cizi.png'),
    );
    await expectIsolated(() =>
      http()
        .delete(`${detailPath(childIds[0])}/attachments/${uploaded.body.attachment.id}`)
        .set(asOther),
    );
  });

  it('supports custom Health form fields in admin direct edits', async () => {
    await enableAndPublishHealthForm(campId, {
      ...DEFAULT_HEALTH_FORM_DEFINITION,
      custom: [
        {
          id: CUSTOM_HEALTH_FIELD_ID,
          scope: 'participant',
          type: 'short_text',
          label: 'Skupina krve',
          hint: null,
          required: false,
          health: true,
        },
      ],
    });

    const saved = await http()
      .put(detailPath(childIds[0]))
      .set(healthWriter)
      .send({
        version: 0,
        status: 'filled',
        answers: { insurer: '111', [CUSTOM_HEALTH_FIELD_ID]: '0+' },
        medications: [],
      })
      .expect(200);

    expect(saved.body.record.status).toBe('filled');
    expect(saved.body.record.answers[CUSTOM_HEALTH_FIELD_ID]).toBe('0+');
  });

  it('erases a pending reopen note with the Registration and sends no email when erased before the job drains', async () => {
    await http()
      .post(`${detailPath(childIds[0])}/on-paper`)
      .set(healthWriter)
      .send({})
      .expect(200);
    await http()
      .post(`${detailPath(childIds[0])}/reopen`)
      .set(healthWriter)
      .send({ note: 'Citlivá poznámka ke smazání' })
      .expect(200);

    // Erase the Registration before draining the reopen email job
    await http().post(`/api/registrations/${registrationId}/erase`).set(owner).expect(204);
    await jobs().drain();

    expect(mail().sent).toEqual([]);
    expect(await query('SELECT id FROM health_records WHERE participant_id = $1', [childIds[0]])).toEqual([]);
  });

  it('projects prior answers onto the latest published Health form version when a filled record is reopened', async () => {
    await http()
      .put(detailPath(childIds[0]))
      .set(healthWriter)
      .send({
        version: 0,
        status: 'filled',
        answers: { insurer: '111', allergiesFood: 'Jahody', bedwetting: true },
        medications: [],
      })
      .expect(200);

    // Publish v2 removing bedwetting
    await enableAndPublishHealthForm(campId, {
      standard: [
        { key: 'insurer', state: 'optional' },
        { key: 'allergiesFood', state: 'optional' },
      ],
      custom: [],
      medications: 'off',
      attachments: 'optional',
    });

    const reopened = await http()
      .post(`${detailPath(childIds[0])}/reopen`)
      .set(healthWriter)
      .send({ version: 1 })
      .expect(200);

    expect(reopened.body.record.answers).toEqual({ insurer: '111', allergiesFood: 'Jahody' });
    expect(reopened.body.record.answers.bedwetting).toBeUndefined();
  });

  it('reports campHealthLogEnabled and populates Oddíl names when Oddíly is enabled', async () => {
    const campBefore = (await http().get(`/api/camps/${campId}`).set(owner).expect(200)).body as {
      modules: Record<string, boolean>;
    };

    await http()
      .patch(`/api/camps/${campId}`)
      .set(owner)
      .send({ modules: { ...campBefore.modules, oddily: true, campHealthLog: true } })
      .expect(200);

    const oddil = (
      await http().post(`/api/turnusy/${turnusId}/oddily`).set(owner).send({ name: 'Medvědi' }).expect(201)
    ).body as { id: string };

    await http()
      .put(`/api/turnusy/${turnusId}/oddily/participants/${childIds[0]}/assignment`)
      .set(owner)
      .send({ oddilId: oddil.id })
      .expect(200);

    const listOn = await http().get(listPath()).set(healthReader).expect(200);
    expect(listOn.body.campHealthLogEnabled).toBe(true);
    expect(listOn.body.participants).toContainEqual(
      expect.objectContaining({ participantId: childIds[0], oddil: 'Medvědi' }),
    );

    const detailOn = await http().get(detailPath(childIds[0])).set(healthReader).expect(200);
    expect(detailOn.body.participant.oddil).toBe('Medvědi');

    // Disabling Oddíly hides the Oddíl name again while keeping campHealthLogEnabled accurate.
    await http()
      .patch(`/api/camps/${campId}`)
      .set(owner)
      .send({ modules: { ...campBefore.modules, oddily: false, campHealthLog: false } })
      .expect(200);

    const listOff = await http().get(listPath()).set(healthReader).expect(200);
    expect(listOff.body.campHealthLogEnabled).toBe(false);
    expect(listOff.body.participants).toContainEqual(
      expect.objectContaining({ participantId: childIds[0], oddil: null }),
    );
  });
});
