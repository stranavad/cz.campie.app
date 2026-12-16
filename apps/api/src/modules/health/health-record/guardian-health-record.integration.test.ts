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
const GRANDMA = 'babicka@example.com';
const OTHER_FAMILY = 'cizi.rodina@example.com';

const PDF = Buffer.from('%PDF-1.7 lekarska-zprava-alergie');
const PNG = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from('fake-png-content')]);
const JPG = Buffer.concat([Buffer.from('ffd8ff', 'hex'), Buffer.from('fake-jpg-content')]);
const WEBP = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.from('0000', 'hex'),
  Buffer.from('0000', 'hex'),
  Buffer.from('WEBP'),
  Buffer.from('fake-webp'),
]);
const CUSTOM_FIELD_ID = '0190a2b4-0000-7000-8000-000000000401';
const CUSTOM_FIELD_2_ID = '0190a2b4-0000-7000-8000-000000000402';

describe('guardian Health records', () => {
  const { app, http, clock, database, jobs, files, mail, expectIsolated } = useTestApp();

  let organisationId: string;
  let campId: string;
  let owner: RequestHeaders;
  let registrationId: string;
  let turnusId: string;
  let childIds: string[];
  let asJana: RequestHeaders;
  let asPetr: RequestHeaders;

  const query = <T>(sql: string, values: unknown[] = []) =>
    withClient(database().ownerUrl, async (client) => (await client.query(sql, values)).rows as T[]);

  const listPath = (regId = registrationId) => `/api/portal/registrations/${regId}/health-records`;
  const childPath = (participantId = childIds[0], regId = registrationId) =>
    `/api/portal/registrations/${regId}/participants/${participantId}/health-record`;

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

    return published.body as { version: number; inProgressCount: number; filledCount: number };
  }

  beforeEach(async () => {
    clock().set(new Date('2027-05-01T10:00:00Z'));
    organisationId = await createOrganisation(app(), { status: 'approved' });
    campId = await createCamp(app(), organisationId, 'Letní tábor', 'letni-tabor');
    owner = (await createAdmin(app(), { memberOf: [organisationId], owner: true })).headers(organisationId);

    const submitted = await submitRegistration(app(), organisationId, campId, {
      turnus: { startDate: '2027-07-10', endDate: '2027-07-17' },
      secondGuardian: true,
      children: [
        { firstName: 'Ema', lastName: 'Testovací', birthDate: '2017-05-14' },
        { firstName: 'Matěj', lastName: 'Testovací', birthDate: '2019-08-20' },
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
    asPetr = (await createGuardianSession(app(), organisationId, PETR)).headers;
    await jobs().drain();
    mail().sent.length = 0;
  });

  it('is inactive until the healthRecord module is enabled and a Health form version is published', async () => {
    expect((await http().get(listPath()).set(asJana)).status).toBe(404);
    expect((await http().get(childPath()).set(asJana)).status).toBe(404);

    // Module enabled, but not yet published -> still inactive.
    const camp = (await http().get(`/api/camps/${campId}`).set(owner)).body as { modules: object };
    await http()
      .patch(`/api/camps/${campId}`)
      .set(owner)
      .send({ modules: { ...camp.modules, healthRecord: true } });

    expect((await http().get(listPath()).set(asJana)).status).toBe(404);
    expect((await http().get(`/api/portal/registrations/${registrationId}`).set(asJana)).body.camp.healthRecord).toBe(
      false,
    );

    const checklistBefore = await http().get(`/api/portal/registrations/${registrationId}/checklist`).set(asJana);
    expect(
      checklistBefore.body.participants[0].items.some((item: { kind: string }) => item.kind === 'health_record'),
    ).toBe(false);

    // Publish v1 -> active, and GET still creates zero rows lazily.
    await enableAndPublishHealthForm();

    expect((await http().get(`/api/portal/registrations/${registrationId}`).set(asJana)).body.camp.healthRecord).toBe(
      true,
    );

    const loaded = await http().get(listPath()).set(asJana);

    expect(loaded.status).toBe(200);
    expect(loaded.body).toMatchObject({
      registrationId,
      campName: 'Letní tábor',
      turnusStartDate: '2027-07-10',
      completeByDate: '2027-06-26',
      turnusStarted: false,
      participants: [
        { participantId: childIds[0], status: 'not_done', source: null, version: 0, answers: {}, medications: [] },
        { participantId: childIds[1], status: 'not_done', source: null, version: 0, answers: {}, medications: [] },
      ],
    });
    expect(await query('SELECT id FROM health_records')).toEqual([]);
  });

  it('encrypts payload and attachments at rest, never leaks plaintext in DB or audit, and enforces optimistic concurrency', async () => {
    await enableAndPublishHealthForm();

    const secretAllergy = 'Silná alergie na arašídy a lískové ořechy';
    const secretMedication = 'EpiPen Junior 0,15 mg';
    const secretLabel = 'Zpráva z dětské alergologie 2027';

    const saved = await http()
      .put(childPath(childIds[0]))
      .set(asJana)
      .send({
        version: 0,
        answers: {
          insurer: '111',
          gpName: 'MUDr. Karel Novák',
          gpPhone: '+420 602 111 222',
          allergiesFood: secretAllergy,
          hasEpipen: true,
        },
        medications: [
          { name: secretMedication, dosage: '1 dávka při anafylaxi', purpose: 'Nouzové podání', selfAdminister: false },
        ],
      });

    expect(saved.status).toBe(200);
    expect(saved.body).toMatchObject({
      status: 'in_progress',
      source: 'digital',
      version: 1,
      answers: {
        insurer: '111',
        gpName: 'MUDr. Karel Novák',
        allergiesFood: secretAllergy,
        hasEpipen: true,
      },
      medications: [
        { name: secretMedication, dosage: '1 dávka při anafylaxi', purpose: 'Nouzové podání', selfAdminister: false },
      ],
    });

    // Upload an attachment with an encrypted label.
    const uploaded = await http()
      .post(`${childPath(childIds[0])}/attachments`)
      .set(asJana)
      .field('label', secretLabel)
      .attach('file', PDF, 'alergologie.pdf');

    expect(uploaded.status).toBe(201);
    expect(uploaded.body).toMatchObject({
      version: 1,
      status: 'in_progress',
      attachment: { fileName: 'alergologie.pdf', contentType: 'application/pdf', label: secretLabel },
    });

    // Verify no plaintext appears in PostgreSQL tables or FileStorage objects.
    const rawRecords = await query<{ encrypted_payload: Buffer }>('SELECT encrypted_payload FROM health_records');
    const rawAttachments = await query<{ encrypted_label: Buffer | null }>(
      'SELECT encrypted_label FROM health_record_attachments',
    );
    const rawAudit = await query('SELECT action, target_type, target_id, changes, encrypted_fields FROM audit_entries');

    const dbDump = [
      ...rawRecords.map((row) => row.encrypted_payload.toString('utf8')),
      ...rawAttachments.map((row) => row.encrypted_label?.toString('utf8') ?? ''),
      JSON.stringify(rawAudit),
    ].join('\n');

    expect(dbDump).not.toContain(secretAllergy);
    expect(dbDump).not.toContain(secretMedication);
    expect(dbDump).not.toContain(secretLabel);
    expect(dbDump).not.toContain('alergologie.pdf');

    for (const storedBytes of files().objects.values()) {
      expect(storedBytes.toString('utf8')).not.toContain('lekarska-zprava-alergie');
    }

    // Verify audit actions keep the `health*` prefix, target `participant`, and are hidden without Health read.
    const healthAudits = rawAudit.filter((row: unknown) =>
      String((row as { action: string }).action).startsWith('health_record.'),
    ) as { action: string; target_type: string; target_id: string; encrypted_fields: string[] }[];

    expect(healthAudits).toEqual([
      expect.objectContaining({
        action: 'health_record.create',
        target_type: 'participant',
        target_id: childIds[0],
        encrypted_fields: expect.arrayContaining(['allergiesFood', 'medications']),
      }),
      expect.objectContaining({
        action: 'health_record.attachment_add',
        target_type: 'participant',
        target_id: childIds[0],
        encrypted_fields: ['attachment'],
      }),
    ]);

    const nonHealthAdmin = await createAdmin(app(), {
      memberOf: [organisationId],
      permissions: { registrations: 'read', health: 'none' },
    });
    const historyWithoutHealth = await http()
      .get(`/api/registrations/${registrationId}/history`)
      .set(nonHealthAdmin.headers(organisationId));
    expect(historyWithoutHealth.status).toBe(200);
    expect(
      (historyWithoutHealth.body as { action: string }[]).some(({ action }) => action.startsWith('health_record.')),
    ).toBe(false);

    const historyWithHealth = await http().get(`/api/registrations/${registrationId}/history`).set(owner);
    expect(historyWithHealth.status).toBe(200);
    expect((historyWithHealth.body as { action: string }[]).map(({ action }) => action)).toEqual(
      expect.arrayContaining(['health_record.create', 'health_record.attachment_add']),
    );

    // Optimistic concurrency: Petr tries to save using stale version 0 -> 409 health_record_conflict.
    const staleCreate = await http()
      .put(childPath(childIds[0]))
      .set(asPetr)
      .send({ version: 0, answers: { allergiesFood: 'Jiná alergie' }, medications: [] });

    expect(staleCreate.status).toBe(409);
    expect(staleCreate.body.code).toBe('health_record_conflict');

    // Jana saves with version 1 -> advances to version 2; Petr's stale version 1 fails.
    const v2 = await http()
      .put(childPath(childIds[0]))
      .set(asJana)
      .send({
        version: 1,
        answers: { insurer: '111', allergiesFood: secretAllergy, dietRestrictions: 'Bez lepku' },
        medications: [],
      });
    expect(v2.status).toBe(200);
    expect(v2.body.version).toBe(2);

    const staleUpdate = await http()
      .put(childPath(childIds[0]))
      .set(asPetr)
      .send({ version: 1, answers: { insurer: '205' }, medications: [] });
    expect(staleUpdate.status).toBe(409);
    expect(staleUpdate.body.code).toBe('health_record_conflict');

    const staleComplete = await http()
      .post(`${childPath(childIds[0])}/complete`)
      .set(asPetr)
      .send({ version: 1 });
    expect(staleComplete.status).toBe(409);
    expect(staleComplete.body.code).toBe('health_record_conflict');
  });

  it('validates required fields and medications without silently dropping incomplete medication rows, and keeps filled status on edits', async () => {
    const strictDefinition = {
      ...DEFAULT_HEALTH_FORM_DEFINITION,
      standard: DEFAULT_HEALTH_FORM_DEFINITION.standard.map((field) =>
        field.key === 'insurer' || field.key === 'swimmer' ? { ...field, state: 'required' as const } : field,
      ),
    };
    await enableAndPublishHealthForm(campId, strictDefinition);

    // Draft save rejects incomplete medication rows instead of dropping them.
    const badMed = await http()
      .put(childPath(childIds[0]))
      .set(asJana)
      .send({
        version: 0,
        answers: {},
        medications: [{ name: 'Zyrtec', dosage: '   ', purpose: null, selfAdminister: false }],
      });

    expect(badMed.status).toBe(400);
    expect(badMed.body).toMatchObject({
      code: 'health_record_invalid',
      fields: [expect.objectContaining({ path: ['medications', 0, 'dosage'], code: 'form_answer_required' })],
    });

    // Draft save succeeds with missing required fields when medications are valid.
    const draft = await http()
      .put(childPath(childIds[0]))
      .set(asJana)
      .send({
        version: 0,
        answers: { insurer: 'other' },
        medications: [{ name: 'Zyrtec', dosage: '1 tableta večer', purpose: 'Alergie', selfAdminister: false }],
      });
    expect(draft.status).toBe(200);
    expect(draft.body.status).toBe('in_progress');

    // Completing fails because swimmer and insurerOther are missing.
    const incomplete = await http()
      .post(`${childPath(childIds[0])}/complete`)
      .set(asJana)
      .send({ version: 1 });

    expect(incomplete.status).toBe(400);
    expect(incomplete.body.code).toBe('health_record_invalid');
    expect(incomplete.body.fields).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: ['answers', 'swimmer'], code: 'form_answer_required' }),
        expect.objectContaining({ path: ['answers', 'insurerOther'], code: 'form_answer_required' }),
      ]),
    );

    // Completing with all required fields succeeds.
    const completed = await http()
      .post(`${childPath(childIds[0])}/complete`)
      .set(asJana)
      .send({
        version: 1,
        answers: { insurer: 'other', insurerOther: 'Zahraniční pojišťovna', swimmer: 'yes' },
        medications: [{ name: 'Zyrtec', dosage: '1 tableta večer', purpose: 'Alergie', selfAdminister: false }],
      });

    expect(completed.status).toBe(200);
    expect(completed.body).toMatchObject({
      status: 'filled',
      source: 'digital',
      version: 2,
      completedAt: expect.any(String),
    });
    const originalCompletedAt = completed.body.completedAt as string;

    // Editing an already-filled digital record before Turnus start keeps status = 'filled' and enforces required fields.
    const clearedRequired = await http()
      .put(childPath(childIds[0]))
      .set(asJana)
      .send({ version: 2, answers: { insurer: '111' }, medications: [] });
    expect(clearedRequired.status).toBe(400);
    expect(clearedRequired.body.code).toBe('health_record_invalid');

    const editedFilled = await http()
      .put(childPath(childIds[0]))
      .set(asJana)
      .send({
        version: 2,
        answers: { insurer: '111', swimmer: 'weak', allergiesInsect: 'Vosa' },
        medications: [],
      });
    expect(editedFilled.status).toBe(200);
    expect(editedFilled.body).toMatchObject({
      status: 'filled',
      source: 'digital',
      version: 3,
      completedAt: originalCompletedAt,
      answers: { insurer: '111', swimmer: 'weak', allergiesInsect: 'Vosa' },
    });
  });

  it('upgrades not_done and in_progress records to a newly published version while keeping filled records on their completed version', async () => {
    const v1Definition = {
      ...DEFAULT_HEALTH_FORM_DEFINITION,
      custom: [
        {
          id: CUSTOM_FIELD_ID,
          type: 'short_text' as const,
          label: 'Stará otázka',
          hint: null,
          required: false,
          scope: 'participant' as const,
          health: true,
        },
      ],
    };
    await enableAndPublishHealthForm(campId, v1Definition);

    // Child 0: in_progress on v1; Child 1: filled on v1.
    await http()
      .put(childPath(childIds[0]))
      .set(asJana)
      .send({ version: 0, answers: { [CUSTOM_FIELD_ID]: 'Odpověď 1', gpName: 'MUDr. Nováková' }, medications: [] });
    await http()
      .post(`${childPath(childIds[1])}/complete`)
      .set(asJana)
      .send({ version: 0, answers: { [CUSTOM_FIELD_ID]: 'Odpověď 2', swimmer: 'yes' }, medications: [] });

    // Publish v2 removing CUSTOM_FIELD_ID and adding CUSTOM_FIELD_2_ID.
    const v2Definition = {
      ...DEFAULT_HEALTH_FORM_DEFINITION,
      custom: [
        {
          id: CUSTOM_FIELD_2_ID,
          type: 'short_text' as const,
          label: 'Nová otázka',
          hint: null,
          required: false,
          scope: 'participant' as const,
          health: true,
        },
      ],
    };
    const publishedV2 = await enableAndPublishHealthForm(campId, v2Definition);

    // Publish impact reflects the 1 in_progress and 1 filled record, excluding cancelled participants and other Camps.
    const otherCampId = await createCamp(app(), organisationId, 'Jiný tábor', 'jiny-tabor');
    await enableAndPublishHealthForm(otherCampId);
    const otherReg = await submitRegistration(app(), organisationId, otherCampId);
    const [otherChild] = await query<{ id: string }>('SELECT id FROM participants WHERE registration_id = $1', [
      otherReg.id,
    ]);
    await http()
      .put(childPath(otherChild?.id, otherReg.id))
      .set(asJana)
      .send({ version: 0, answers: { gpName: 'MUDr. Jiný' }, medications: [] });

    expect(publishedV2).toMatchObject({ version: 2, inProgressCount: 1, filledCount: 1 });

    const formGet = await http().get(`/api/camps/${campId}/health-form`).set(owner);
    expect(formGet.body.impact).toEqual({ inProgressCount: 1, filledCount: 1 });

    // Loading portal records: Child 0 (in_progress) gets v2 (without removed custom answer), Child 1 (filled) stays on v1!
    const loaded = await http().get(listPath()).set(asJana);
    expect(loaded.status).toBe(200);
    expect(loaded.body.participants[0]).toMatchObject({
      participantId: childIds[0],
      status: 'in_progress',
      formVersion: 2,
      answers: { gpName: 'MUDr. Nováková' },
    });
    expect(loaded.body.participants[1]).toMatchObject({
      participantId: childIds[1],
      status: 'filled',
      formVersion: 1,
      answers: { [CUSTOM_FIELD_ID]: 'Odpověď 2', swimmer: 'yes' },
    });

    // Saving Child 0 binds it to v2 cleanly.
    const upgradedSave = await http()
      .put(childPath(childIds[0]))
      .set(asJana)
      .send({
        version: 1,
        answers: { gpName: 'MUDr. Nováková', [CUSTOM_FIELD_2_ID]: 'Nová odpověď' },
        medications: [],
      });
    expect(upgradedSave.status).toBe(200);
    expect(upgradedSave.body.formVersion).toBe(2);

    // Audit log resolves the custom Health record question's label from health_record_form_versions.
    const history = await http().get(`/api/registrations/${registrationId}/history`).set(owner);
    expect(history.status).toBe(200);
    const updateEntry = (
      history.body as { action: string; encryptedFields: { field: string; label: string | null }[] }[]
    ).find(
      ({ action, encryptedFields }) =>
        action === 'health_record.update' && encryptedFields.some(({ field }) => field === CUSTOM_FIELD_2_ID),
    );
    expect(updateEntry?.encryptedFields).toContainEqual(
      expect.objectContaining({ field: CUSTOM_FIELD_2_ID, label: 'Nová otázka' }),
    );
  });

  it('locks strictly at Turnus.startDate 00:00 Europe/Prague, locks paper records, and unlocks when moved to a later Turnus', async () => {
    await enableAndPublishHealthForm();

    // 1 second before Turnus.startDate 00:00 Europe/Prague (2027-07-10 00:00 CEST = 2027-07-09T22:00:00Z).
    clock().set(new Date('2027-07-09T21:59:59Z'));
    // Refresh sessions after advancing the clock past the 7-day guardian / 12-hour admin session TTL.
    asJana = (await createGuardianSession(app(), organisationId, JANA)).headers;
    owner = (await createAdmin(app(), { memberOf: [organisationId], owner: true })).headers(organisationId);

    const beforeLockSave = await http()
      .put(childPath(childIds[0]))
      .set(asJana)
      .send({ version: 0, answers: { allergiesFood: 'Ořechy' }, medications: [] });
    expect(beforeLockSave.status).toBe(200);

    const uploaded = await http()
      .post(`${childPath(childIds[0])}/attachments`)
      .set(asJana)
      .attach('file', PDF, 'zprava.pdf');
    expect(uploaded.status).toBe(201);
    const attachmentId = uploaded.body.attachment.id as string;

    // Exact Turnus.startDate 00:00 Europe/Prague -> locked!
    clock().set(new Date('2027-07-09T22:00:00Z'));

    const readAfterLock = await http().get(childPath(childIds[0])).set(asJana);
    expect(readAfterLock.status).toBe(200);
    expect(readAfterLock.body.turnusStarted).toBe(true);
    expect(readAfterLock.body.record).toMatchObject({ locked: true, lockReason: 'turnus_started' });

    // Download stays available after lock.
    const downloadLink = await http()
      .get(`${childPath(childIds[0])}/attachments/${attachmentId}/download`)
      .set(asJana);
    expect(downloadLink.status).toBe(200);
    expect((await http().get(downloadLink.body.url)).status).toBe(200);

    // Every mutation returns 403 health_record_locked.
    expect(
      (
        await http()
          .put(childPath(childIds[0]))
          .set(asJana)
          .send({ version: 1, answers: { allergiesFood: 'Nic' }, medications: [] })
      ).body.code,
    ).toBe('health_record_locked');
    expect(
      (await http().put(childPath(childIds[0])).set(asJana).send({ version: 1, answers: {}, medications: [] })).status,
    ).toBe(403);
    expect(
      (
        await http()
          .post(`${childPath(childIds[0])}/complete`)
          .set(asJana)
          .send({ version: 1 })
      ).status,
    ).toBe(403);
    expect(
      (
        await http()
          .post(`${childPath(childIds[0])}/attachments`)
          .set(asJana)
          .attach('file', PNG, 'foto.png')
      ).status,
    ).toBe(403);
    expect(
      (
        await http()
          .delete(`${childPath(childIds[0])}/attachments/${attachmentId}`)
          .set(asJana)
      ).status,
    ).toBe(403);

    // Move Registration to a later Turnus -> dynamically unlocks!
    const laterTurnus = await http().post(`/api/camps/${campId}/turnusy`).set(owner).send({
      name: 'Srpnový turnus',
      startDate: '2027-08-01',
      endDate: '2027-08-08',
      place: 'Les',
      capacity: 30,
      minAge: 6,
      maxAge: 15,
      opensAt: null,
      closesAt: null,
      closedManually: false,
      websiteUrl: null,
      basePrice: 6500,
      earlyBirdPrice: null,
      earlyBirdLastDay: null,
      deposit: 0,
      depositDueDays: 14,
      balanceDueDate: '2027-07-20',
    });
    expect(laterTurnus.status).toBe(201);

    const moved = await http()
      .post(`/api/registrations/${registrationId}/move`)
      .set(owner)
      .send({ turnusId: laterTurnus.body.id });
    expect(moved.status).toBe(201);

    const unlockedSave = await http()
      .put(childPath(childIds[0]))
      .set(asJana)
      .send({ version: 1, answers: { allergiesFood: 'Ořechy a jahody' }, medications: [] });
    expect(unlockedSave.status).toBe(200);
    expect(unlockedSave.body).toMatchObject({ locked: false, lockReason: null, version: 2 });

    // Source = 'paper' locks Guardian mutations even before Turnus.startDate.
    await query(
      `UPDATE health_records SET source = 'paper', status = 'filled', completed_at = now() WHERE participant_id = $1`,
      [childIds[0]],
    );

    const paperRead = await http().get(childPath(childIds[0])).set(asJana);
    expect(paperRead.status).toBe(200);
    expect(paperRead.body.record).toMatchObject({ source: 'paper', locked: true, lockReason: 'paper' });

    const paperMutate = await http()
      .put(childPath(childIds[0]))
      .set(asJana)
      .send({ version: 2, answers: {}, medications: [] });
    expect(paperMutate.status).toBe(403);
    expect(paperMutate.body.code).toBe('health_record_locked');
  });

  it('supports PDF/JPG/PNG/WebP attachments up to 10 files, deletes DB row and stored object cleanly, and enforces attachments=off', async () => {
    await enableAndPublishHealthForm();

    // First attachment upload lazily creates health_records row.
    expect(await query('SELECT id FROM health_records')).toEqual([]);

    const uploads = [
      ['a.pdf', PDF],
      ['b.jpg', JPG],
      ['c.png', PNG],
      ['d.webp', WEBP],
    ] as const;

    const attachmentIds: string[] = [];

    for (const [name, content] of uploads) {
      const response = await http()
        .post(`${childPath(childIds[0])}/attachments`)
        .set(asJana)
        .attach('file', content, name);

      expect(response.status).toBe(201);
      attachmentIds.push(response.body.attachment.id as string);
    }

    // Download returns decrypted bytes matching the original PDF.
    const link = await http()
      .get(`${childPath(childIds[0])}/attachments/${attachmentIds[0]}/download`)
      .set(asJana);
    expect(link.status).toBe(200);
    const downloaded = await http().get(link.body.url);
    expect(downloaded.status).toBe(200);
    expect(Buffer.from(downloaded.body as Uint8Array)).toEqual(PDF);

    // Delete first attachment -> removes DB row and stored encrypted object after jobs drain.
    const fileCountBefore = files().objects.size;
    expect(
      (
        await http()
          .delete(`${childPath(childIds[0])}/attachments/${attachmentIds[0]}`)
          .set(asJana)
      ).status,
    ).toBe(204);
    await jobs().drain();

    expect(files().objects.size).toBe(fileCountBefore - 1);
    expect(await query('SELECT id FROM health_record_attachments WHERE id = $1', [attachmentIds[0]])).toEqual([]);

    // Upload 7 more (bringing total to 10), then 11th is refused with 409 health_record_attachments_limit.
    for (let i = 0; i < 7; i += 1) {
      expect(
        (
          await http()
            .post(`${childPath(childIds[0])}/attachments`)
            .set(asJana)
            .attach('file', PDF, `doc-${i}.pdf`)
        ).status,
      ).toBe(201);
    }
    const eleventh = await http()
      .post(`${childPath(childIds[0])}/attachments`)
      .set(asJana)
      .attach('file', PDF, 'extra.pdf');
    expect(eleventh.status).toBe(409);
    expect(eleventh.body.code).toBe('health_record_attachments_limit');

    // When Camp disables attachments on a new version, uploading on Child 1 (not_done) is refused.
    await enableAndPublishHealthForm(campId, { ...DEFAULT_HEALTH_FORM_DEFINITION, attachments: 'off' });
    const disabled = await http()
      .post(`${childPath(childIds[1])}/attachments`)
      .set(asJana)
      .attach('file', PDF, 'blocked.pdf');
    expect(disabled.status).toBe(409);
    expect(disabled.body.code).toBe('health_record_attachments_disabled');
  });

  it('forbids access emails with 403 on all read and write endpoints and isolates families and Organisations', async () => {
    await enableAndPublishHealthForm();

    const uploaded = await http()
      .post(`${childPath(childIds[0])}/attachments`)
      .set(asJana)
      .attach('file', PDF, 'zprava.pdf');
    const attachmentId = uploaded.body.attachment.id as string;

    // Grant access email (relative / grandparent).
    await http().post(`/api/registrations/${registrationId}/access-emails`).set(owner).send({ email: GRANDMA });
    const asGrandma = (await createGuardianSession(app(), organisationId, GRANDMA)).headers;

    // Access email gets 403 health_record_guardian_only on EVERY Health record endpoint, and Portal Home
    // hides both the Health record link and checklist status from access emails.
    const grandmaReg = await http().get(`/api/portal/registrations/${registrationId}`).set(asGrandma);
    expect(grandmaReg.status).toBe(200);
    expect(grandmaReg.body.camp.healthRecord).toBe(false);

    const grandmaChecklist = await http().get(`/api/portal/registrations/${registrationId}/checklist`).set(asGrandma);
    expect(grandmaChecklist.status).toBe(200);
    expect(
      grandmaChecklist.body.participants.some((participant: { items: { kind: string }[] }) =>
        participant.items.some(({ kind }) => kind === 'health_record'),
      ),
    ).toBe(false);

    const grandmaRequests = [
      http().get(listPath()).set(asGrandma),
      http().get(childPath(childIds[0])).set(asGrandma),
      http().put(childPath(childIds[0])).set(asGrandma).send({ version: 1, answers: {}, medications: [] }),
      http()
        .post(`${childPath(childIds[0])}/complete`)
        .set(asGrandma)
        .send({ version: 1 }),
      http()
        .post(`${childPath(childIds[0])}/attachments`)
        .set(asGrandma)
        .attach('file', PDF, 'test.pdf'),
      http()
        .get(`${childPath(childIds[0])}/attachments/${attachmentId}/download`)
        .set(asGrandma),
      http()
        .delete(`${childPath(childIds[0])}/attachments/${attachmentId}`)
        .set(asGrandma),
    ];

    for (const response of await Promise.all(grandmaRequests)) {
      expect(response.status).toBe(403);
      expect(response.body.code).toBe('health_record_guardian_only');
    }

    // Another family in the same Organisation gets 404.
    await submitRegistration(app(), organisationId, campId, {
      turnusId,
      answers: { guardianFirstName: 'Eva', guardianLastName: 'Cizí', guardianEmail: OTHER_FAMILY },
    });
    const asOtherFamily = (await createGuardianSession(app(), organisationId, OTHER_FAMILY)).headers;

    expect((await http().get(listPath()).set(asOtherFamily)).status).toBe(404);
    expect((await http().get(childPath(childIds[0])).set(asOtherFamily)).status).toBe(404);
    expect(
      (await http().put(childPath(childIds[0])).set(asOtherFamily).send({ version: 1, answers: {}, medications: [] }))
        .status,
    ).toBe(404);
    expect(
      (
        await http()
          .get(`${childPath(childIds[0])}/attachments/${attachmentId}/download`)
          .set(asOtherFamily)
      ).status,
    ).toBe(404);
    expect(
      (
        await http()
          .delete(`${childPath(childIds[0])}/attachments/${attachmentId}`)
          .set(asOtherFamily)
      ).status,
    ).toBe(404);

    // Another Organisation's guardian is completely isolated.
    const otherOrgId = await createOrganisation(app(), { status: 'approved' });
    const otherCampId = await createCamp(app(), otherOrgId, 'Cizí tábor', 'cizi-tabor');
    await submitRegistration(app(), otherOrgId, otherCampId, {
      answers: { guardianEmail: JANA },
    });
    const asOtherOrgGuardian = (await createGuardianSession(app(), otherOrgId, JANA)).headers;

    await expectIsolated(() => http().get(listPath()).set(asOtherOrgGuardian));
    await expectIsolated(() =>
      http().put(childPath(childIds[0])).set(asOtherOrgGuardian).send({ version: 1, answers: {}, medications: [] }),
    );
    await expectIsolated(() =>
      http()
        .delete(`${childPath(childIds[0])}/attachments/${attachmentId}`)
        .set(asOtherOrgGuardian),
    );
  });

  it('integrates with ChecklistService (including soft deadline) and OpenItemsReminderService', async () => {
    await enableAndPublishHealthForm(campId, DEFAULT_HEALTH_FORM_DEFINITION, 10);

    // Both children are not_done -> checklist has health_record open with dueDate = 2027-07-10 - 10 = 2027-06-30.
    const checklistInitial = await http().get(`/api/portal/registrations/${registrationId}/checklist`).set(asJana);
    expect(checklistInitial.status).toBe(200);
    expect(checklistInitial.body.participants[0].items).toContainEqual(
      expect.objectContaining({ kind: 'health_record', state: 'open', done: false, dueDate: '2027-06-30' }),
    );

    // Save draft on Child 0 (still open), complete Child 1 (done).
    await http()
      .put(childPath(childIds[0]))
      .set(asJana)
      .send({ version: 0, answers: { gpName: 'MUDr. A' }, medications: [] });
    await http()
      .post(`${childPath(childIds[1])}/complete`)
      .set(asJana)
      .send({ version: 0, answers: {}, medications: [] });

    const checklistMixed = await http().get(`/api/portal/registrations/${registrationId}/checklist`).set(asJana);
    expect(checklistMixed.body.participants[0].items).toContainEqual(
      expect.objectContaining({ kind: 'health_record', state: 'open', done: false, dueDate: '2027-06-30' }),
    );
    expect(checklistMixed.body.participants[1].items).toContainEqual(
      expect.objectContaining({ kind: 'health_record', state: 'done', done: true, dueDate: null }),
    );

    // OpenItemsReminderService counts and emails about Child 0's unfinished Health record.
    const previewOpen = await http().get(`/api/turnusy/${turnusId}/open-items-reminders`).set(owner);
    expect(previewOpen.body).toEqual({ registrations: 1, enabled: true });

    const sent = await http().post(`/api/turnusy/${turnusId}/open-items-reminders`).set(owner);
    expect(sent.body).toEqual({ reminded: 1 });
    await jobs().drain();

    const reminderMails = mail().sent.filter(({ subject }) => subject.startsWith('Ještě nám chybí'));
    expect(reminderMails).toHaveLength(2);
    expect(reminderMails[0]?.html).toContain('Vyplnit zdravotní záznam');
    expect(reminderMails[0]?.html).toContain('Ema Testovací');
    expect(reminderMails[0]?.html).not.toContain('Matěj Testovací');

    // Complete Child 0 -> nothing open for guardians anymore!
    await http()
      .post(`${childPath(childIds[0])}/complete`)
      .set(asJana)
      .send({ version: 1 });

    const previewDone = await http().get(`/api/turnusy/${turnusId}/open-items-reminders`).set(owner);
    expect(previewDone.body).toEqual({ registrations: 0, enabled: true });
  });

  it('wipes health_records, attachment files and scrubs health_record.* audit entries cleanly on Erasure', async () => {
    await enableAndPublishHealthForm();

    await http()
      .put(childPath(childIds[0]))
      .set(asJana)
      .send({ version: 0, answers: { allergiesFood: 'Arašídy' }, medications: [] });
    await http()
      .post(`${childPath(childIds[0])}/attachments`)
      .set(asJana)
      .field('label', 'Lékařská zpráva')
      .attach('file', PDF, 'zprava.pdf');
    await http()
      .post(`${childPath(childIds[0])}/complete`)
      .set(asJana)
      .send({ version: 1 });
    await jobs().drain();

    expect(await query('SELECT id FROM health_records')).toHaveLength(1);
    expect(await query('SELECT id FROM health_record_attachments')).toHaveLength(1);
    expect(files().objects.size).toBeGreaterThan(0);

    const erased = await http().post(`/api/registrations/${registrationId}/erase`).set(owner);
    expect(erased.status).toBe(204);
    await jobs().drain();

    expect(await query('SELECT id FROM health_records')).toEqual([]);
    expect(await query('SELECT id FROM health_record_attachments')).toEqual([]);
    expect(await query('SELECT id FROM files')).toEqual([]);
    expect(files().objects.size).toBe(0);

    const scrubbedHealthAudits = await query<{
      action: string;
      changes: unknown;
      encrypted_fields: string[];
      ip_address: string | null;
      actor_identity: string | null;
    }>(
      `SELECT action, changes, encrypted_fields, ip_address, actor_identity FROM audit_entries WHERE action LIKE 'health_record.%'`,
    );

    expect(scrubbedHealthAudits.length).toBeGreaterThanOrEqual(3);
    expect(
      scrubbedHealthAudits.every(
        ({ changes, encrypted_fields, ip_address, actor_identity }) =>
          changes === null && encrypted_fields.length === 0 && ip_address === null && actor_identity === null,
      ),
    ).toBe(true);
  });
});
