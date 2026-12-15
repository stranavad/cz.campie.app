import ExcelJS from 'exceljs';
import { beforeEach, describe, expect, it } from 'vitest';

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

// A made-up rodné číslo with a valid checksum, of a boy born on the fixture's birth date; nobody's.
const BIRTH_NUMBER = '160501/0011';
const HEALTH_NOTE = 'Alergie na pyl, nosí s sebou sprej';
const ALLERGY = '0190a2b4-0000-7000-8000-0000000000c1';
const ALLERGY_ANSWER = 'Laktóza';
const PLACE = 'misto-1';
const MEDICATION = '0190a2b4-0000-7000-8000-0000000000c2';
const MEDICATION_ANSWER = 'Ventolin dvakrát denně';
const SHIRT = '0190a2b4-0000-7000-8000-0000000000c3';
const STANDARD = [
  { key: 'birthNumber', state: 'required' },
  { key: 'insurer', state: 'optional' },
  { key: 'healthNote', state: 'optional' },
  { key: 'transport', state: 'optional', options: [{ id: PLACE, label: 'Praha, Florenc' }] },
];

const allergy = {
  id: ALLERGY,
  type: 'short_text',
  label: 'Nesnášenlivost potravin',
  hint: null,
  required: false,
  scope: 'participant',
  health: true,
};
const medication = { ...allergy, id: MEDICATION, label: 'Léky' };
const shirt = { ...allergy, id: SHIRT, label: 'Tričko', health: false };

const answersOf = (answers: Record<string, string> = {}) => ({
  firstName: 'Ema',
  lastName: 'Testovací',
  birthDate: '2016-05-01',
  birthNumber: BIRTH_NUMBER,
  insurer: '111',
  healthNote: HEALTH_NOTE,
  [ALLERGY]: ALLERGY_ANSWER,
  ...answers,
});

describe('encrypted answers and health data', () => {
  const { app, http, clock, database, jobs, pdfs, expectIsolated, expectPermission } = useTestApp();

  let organisationId: string;
  let campId: string;
  let registrationId: string;
  let owner: RequestHeaders;

  const query = <T>(sql: string, values: unknown[] = []) =>
    withClient(database().ownerUrl, async (client) => (await client.query(sql, values)).rows as T[]);
  const publish = async (custom: object[]) => {
    await http()
      .put(`/api/camps/${campId}/registration-form/draft`)
      .set(owner)
      .send({ definition: { standard: STANDARD, custom }, maxParticipants: 3, declarations: [] });
    await http().post(`/api/camps/${campId}/registration-form/versions`).set(owner);
  };
  const portalAnswer = async (answers: object) => {
    const asJana = (await createGuardianSession(app(), organisationId, 'jana.testovaci@example.com')).headers;
    const participantId = (
      await query<{ id: string }>('SELECT id FROM participants WHERE registration_id = $1 ORDER BY position', [
        registrationId,
      ])
    )[0]?.id;

    return http()
      .put(`/api/portal/registrations/${registrationId}/answers`)
      .set(asJana)
      .send({ registration: {}, participants: [{ participantId, answers }] });
  };
  // A guardian gives health data to a field added after the submission, which a later version removes again.
  const answerHealthFieldRemovedLater = async () => {
    await publish([allergy, medication]);
    expect((await portalAnswer({ [MEDICATION]: MEDICATION_ANSWER })).status).toBe(200);
    await publish([allergy, shirt]);
  };
  const expectNoPlainMedication = async () => {
    const history = await http()
      .get(`/api/registrations/${registrationId}/history`)
      .set(await adminWith('read', 'none'));

    expect(JSON.stringify(await query('SELECT answers FROM participants'))).not.toContain('Ventolin');
    expect(JSON.stringify(await query('SELECT changes FROM audit_entries'))).not.toContain('Ventolin');
    expect(JSON.stringify(history.body)).not.toContain('Ventolin');
    expect(JSON.stringify((await detail(await adminWith('read', 'none'))).body)).not.toContain('Ventolin');
    expect(JSON.stringify((await detail(owner)).body)).toContain(MEDICATION_ANSWER);
  };
  const adminWith = async (registrations: 'read' | 'write', health: 'none' | 'read' | 'write') =>
    (await createAdmin(app(), { memberOf: [organisationId], permissions: { registrations, health } })).headers(
      organisationId,
    );
  const detail = (headers: RequestHeaders) => http().get(`/api/registrations/${registrationId}`).set(headers);
  const editAnswers = async (headers: RequestHeaders, answers: object) => {
    const participantId = (await query<{ id: string }>('SELECT id FROM participants'))[0]?.id;

    return http()
      .put(`/api/registrations/${registrationId}/answers`)
      .set(headers)
      .send({ registration: {}, participants: [{ participantId, answers }], expectedLines: [] });
  };
  const exportRows = async (headers: RequestHeaders) => {
    const turnusId = (await query<{ turnus_id: string }>('SELECT turnus_id FROM registrations'))[0]?.turnus_id;
    const started = await http().post(`/api/turnusy/${turnusId}/exports`).set(headers).send({});
    await jobs().drain();
    const ready = await http().get(`/api/exports/${started.body.id}`).set(headers);
    const file = await http()
      .get(ready.body.file.url)
      .buffer(true)
      .parse((response, done) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () => done(null, Buffer.concat(chunks)));
      });
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(Uint8Array.from(file.body as Buffer).buffer);
    const rows: unknown[][] = [];
    workbook.worksheets[0]?.eachRow((row) => rows.push((row.values as unknown[]).slice(1)));

    return rows;
  };

  beforeEach(async () => {
    clock().set(new Date('2027-04-10T10:00:00Z'));
    organisationId = await createOrganisation(app());
    campId = await createCamp(app(), organisationId, 'Letní tábor', 'letni-tabor');
    owner = (await createAdmin(app(), { memberOf: [organisationId], owner: true })).headers(organisationId);
    await publish([allergy]);
    registrationId = (await submitRegistration(app(), organisationId, campId, { children: [answersOf()] })).id;
  });

  it('stores the rodné číslo and health data only as ciphertext', async () => {
    const [stored] = await query<{ answers: object; encrypted_answers: Buffer }>(
      'SELECT answers, encrypted_answers FROM participants',
    );

    expect(stored?.answers).toEqual({ insurer: '111' });
    expect(stored?.encrypted_answers.toString('latin1')).not.toMatch(/160501|pyl|Laktóza/);
  });

  it('audits the submission with the encrypted answers by name only', async () => {
    const [entry] = await query<{ changes: object; encrypted_fields: string[] }>(
      `SELECT changes, encrypted_fields FROM audit_entries WHERE action = 'registration.submit'`,
    );

    expect(entry?.encrypted_fields.toSorted()).toEqual([ALLERGY, 'birthNumber', 'healthNote']);
    expect(JSON.stringify(entry?.changes)).not.toMatch(/160501|pyl|Laktóza/);
  });

  it('refuses a rodné číslo of another birth date, or with a wrong checksum, at its field', async () => {
    await expect(
      submitRegistration(app(), organisationId, campId, { children: [answersOf({ birthDate: '2016-05-02' })] }),
    ).rejects.toMatchObject({
      response: { fields: [{ path: ['participants', 0, 'birthNumber'], code: 'form_birth_number_mismatch' }] },
    });
    await expect(
      submitRegistration(app(), organisationId, campId, { children: [answersOf({ birthNumber: '160501/0012' })] }),
    ).rejects.toMatchObject({
      response: { fields: [{ path: ['participants', 0, 'birthNumber'], code: 'form_answer_invalid' }] },
    });
  });

  it('shows health data only to an admin with Health read', async () => {
    const withoutHealth = (await detail(await adminWith('read', 'none'))).body.participants[0].answers;
    const withHealth = (await detail(owner)).body.participants[0].answers;

    expect(withoutHealth.map(({ key }: { key: string }) => key)).toEqual(['birthNumber', 'insurer']);
    expect(withoutHealth[0]).toMatchObject({ key: 'birthNumber', value: BIRTH_NUMBER });
    expect(withoutHealth[1]).toMatchObject({ value: '111', option: { labelKey: 'form.standard.insurer.options.111' } });
    expect(withHealth).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: 'healthNote', value: HEALTH_NOTE }),
        expect.objectContaining({ key: ALLERGY, value: ALLERGY_ANSWER }),
      ]),
    );
  });

  it('audits each view that shows health data, and no other', async () => {
    await detail(await adminWith('read', 'none'));
    await detail(owner);

    expect(await query(`SELECT target_id FROM audit_entries WHERE action = 'health_answers.view'`)).toEqual([
      { target_id: registrationId },
    ]);
  });

  it('labels changed encrypted fields in both views, health ones only for an admin with Health read', async () => {
    const submitted = ({ action }: { action: string }) => action === 'registration.submit';
    const history = async (headers: RequestHeaders) =>
      (await http().get(`/api/registrations/${registrationId}/history`).set(headers)).body.find(submitted)
        .encryptedFields;
    const log = (await http().get('/api/audit-log').query({ area: 'registrations' }).set(owner)).body.entries.find(
      submitted,
    ).encryptedFields;
    const birthNumber = { field: 'birthNumber', label: null, labelKey: 'form.standard.birthNumber.label' };
    const all = [
      { field: ALLERGY, label: 'Nesnášenlivost potravin', labelKey: null },
      birthNumber,
      { field: 'healthNote', label: null, labelKey: 'form.standard.healthNote.label' },
    ];
    const byField = (fields: { field: string }[]) => fields.toSorted((a, b) => a.field.localeCompare(b.field));

    expect(await history(await adminWith('read', 'none'))).toEqual([birthNumber]);
    expect(byField(await history(owner))).toEqual(byField(all));
    expect(byField(log)).toEqual(byField(all));
  });

  it('needs Health write for an admin to change health data', async () => {
    const writer = await adminWith('write', 'read');

    const refused = await editAnswers(writer, { healthNote: 'Bez omezení' });
    const allowed = await editAnswers(writer, { insurer: '207' });

    expect(refused.status).toBe(403);
    expect(refused.body).toMatchObject({ code: 'permission_denied' });
    expect(allowed.status).toBe(200);
  });

  it('audits a change of encrypted answers by the names of those changed only', async () => {
    await editAnswers(owner, { birthNumber: BIRTH_NUMBER, insurer: '207' });
    await editAnswers(owner, { healthNote: 'Bez omezení' });

    const edits = await query<{ changes: object; encrypted_fields: string[] }>(
      `SELECT changes, encrypted_fields FROM audit_entries WHERE action = 'registration.edit' ORDER BY occurred_at, id`,
    );

    expect(edits.map(({ encrypted_fields }) => encrypted_fields)).toEqual([[], ['healthNote']]);
    expect(JSON.stringify(edits)).not.toMatch(/160501|Bez omezení|pyl/);
  });

  it('checks a changed birth date against the rodné číslo kept', async () => {
    const changed = await editAnswers(owner, { birthDate: '2016-05-02' });

    expect(changed.status).toBe(400);
    expect(changed.body.fields).toEqual([
      { path: ['participants', 0, 'birthNumber'], code: 'form_birth_number_mismatch' },
    ]);
  });

  it('keeps a health answer sealed through an admin edit after its field was removed', async () => {
    await answerHealthFieldRemovedLater();

    expect((await editAnswers(owner, { insurer: '207' })).status).toBe(200);
    await expectNoPlainMedication();
  });

  it('keeps a health answer sealed through a portal save after its field was removed', async () => {
    await answerHealthFieldRemovedLater();

    expect((await portalAnswer({ [SHIRT]: 'M' })).status).toBe(200);
    await expectNoPlainMedication();
  });

  it('re-encrypts no sealed answers a portal save leaves as they were', async () => {
    registrationId = (
      await submitRegistration(app(), organisationId, campId, {
        children: [answersOf(), answersOf({ firstName: 'Jan', birthNumber: '160501/0022' })],
      })
    ).id;
    const sealed = () =>
      query<{ encrypted_answers: Buffer }>(
        'SELECT encrypted_answers FROM participants WHERE registration_id = $1 ORDER BY position',
        [registrationId],
      );
    const before = await sealed();
    await publish([allergy, shirt]);

    expect((await portalAnswer({ [SHIRT]: 'M' })).status).toBe(200);
    expect(await sealed()).toEqual(before);
  });

  it('exports health columns only with Health read, the rodné číslo decrypted in the file', async () => {
    const [headers, row] = await exportRows(await adminWith('read', 'none'));
    const [ownerHeaders, ownerRow] = await exportRows(owner);

    expect(headers).toEqual(expect.arrayContaining(['Rodné číslo', 'Zdravotní pojišťovna', 'Doprava na tábor']));
    expect(headers).not.toContain('Zdravotní stav, alergie a léky');
    expect(headers).not.toContain('Nesnášenlivost potravin');
    expect(row?.[headers?.indexOf('Rodné číslo') ?? -1]).toBe(BIRTH_NUMBER);
    expect(row?.[headers?.indexOf('Zdravotní pojišťovna') ?? -1]).toBe(
      '111 - Všeobecná zdravotní pojišťovna České republiky',
    );
    expect(JSON.stringify(row)).not.toMatch(/pyl|Laktóza/);
    expect(ownerRow?.[ownerHeaders?.indexOf('Zdravotní stav, alergie a léky') ?? -1]).toBe(HEALTH_NOTE);
    expect(ownerRow?.[ownerHeaders?.indexOf('Nesnášenlivost potravin') ?? -1]).toBe(ALLERGY_ANSWER);
  });

  it('names the sensitive columns an export holds in its audit entry', async () => {
    await exportRows(await adminWith('read', 'none'));
    await exportRows(owner);

    const entries = await query<{ changes: { sensitiveColumns: { new: string[] } } }>(
      `SELECT changes FROM audit_entries WHERE action = 'export.create' ORDER BY occurred_at, id`,
    );

    expect(entries.map(({ changes }) => changes.sensitiveColumns.new.toSorted())).toEqual([
      ['field:birthNumber'],
      [`field:${ALLERGY}`, 'field:birthNumber', 'field:healthNote'],
    ]);
  });

  it('prints the rodné číslo and the standard answers in Czech on the Přihláška, never health data', async () => {
    await submitRegistration(app(), organisationId, campId, { children: [answersOf()], answers: { transport: PLACE } });
    await jobs().drain();

    const [first, second] = pdfs().rendered;

    expect(first).toContain('Rodné číslo');
    expect(first).toContain(BIRTH_NUMBER);
    expect(first).toContain('111 - Všeobecná zdravotní pojišťovna České republiky');
    expect(`${first}${second}`).not.toMatch(/pyl|Laktóza|Zdravotní stav/);
    expect(second).toContain('Praha, Florenc');
  });

  it("takes a transport answer only of own transport or the form's boarding places", async () => {
    await expect(
      submitRegistration(app(), organisationId, campId, { children: [answersOf()], answers: { transport: 'misto-2' } }),
    ).rejects.toMatchObject({
      response: { fields: [{ path: ['registration', 'transport'], code: 'form_answer_invalid' }] },
    });
    await expect(
      submitRegistration(app(), organisationId, campId, { children: [answersOf()], answers: { transport: 'own' } }),
    ).resolves.toMatchObject({ id: expect.any(String) });
  });

  it('lets Health write edit health answers without Registrations write, refuses non-health keys, and audits safely', async () => {
    const participantId = (await query<{ id: string }>('SELECT id FROM participants'))[0]?.id ?? '';
    const healthOnly = (
      await createAdmin(app(), { memberOf: [organisationId], permissions: { registrations: 'none', health: 'write' } })
    ).headers(organisationId);
    const healthAndRegRead = (
      await createAdmin(app(), { memberOf: [organisationId], permissions: { registrations: 'read', health: 'write' } })
    ).headers(organisationId);
    const regReadNoHealth = await adminWith('read', 'none');

    // Health read without Registrations read sees only health answers.
    const loaded = await http().get(`/api/registrations/${registrationId}/health-answers`).set(healthOnly);
    expect(loaded.status).toBe(200);
    expect(loaded.body.participants[0].answers.map(({ key }: { key: string }) => key)).toEqual(['healthNote', ALLERGY]);

    // Attempting to alter non-health answers returns 403 and changes nothing.
    for (const forbidden of [{ insurer: '207' }, { firstName: 'Změněno' }, { birthNumber: '160501/0022' }]) {
      const refused = await http()
        .put(`/api/registrations/${registrationId}/health-answers`)
        .set(healthOnly)
        .send({ registration: {}, participants: [{ participantId, answers: forbidden }] });
      expect(refused.status).toBe(403);
      expect(refused.body.code).toBe('permission_denied');
    }

    // Health write updates healthNote and custom health field without Registrations write.
    const updated = await http()
      .put(`/api/registrations/${registrationId}/health-answers`)
      .set(healthAndRegRead)
      .send({
        registration: {},
        participants: [{ participantId, answers: { healthNote: 'Astma, inhalátor v batohu', [ALLERGY]: 'Lepek' } }],
      });
    expect(updated.status).toBe(200);
    expect(updated.body.participants[0].answers).toEqual([
      expect.objectContaining({ key: 'healthNote', value: 'Astma, inhalátor v batohu' }),
      expect.objectContaining({ key: ALLERGY, value: 'Lepek' }),
    ]);

    // Encrypted values never appear in plain storage or audit changes; audit entry hidden without Health read.
    const [stored] = await query<{ answers: object; encrypted_answers: Buffer }>(
      'SELECT answers, encrypted_answers FROM participants WHERE id = $1',
      [participantId],
    );
    expect(stored?.answers).toEqual({ insurer: '111' });
    expect(stored?.encrypted_answers.toString('latin1')).not.toMatch(/Astma|Lepek/);

    const [editAudit] = await query<{ changes: unknown; encrypted_fields: string[] }>(
      `SELECT changes, encrypted_fields FROM audit_entries WHERE action = 'health_answers.edit'`,
    );
    expect(editAudit?.changes).toBeNull();
    expect(editAudit?.encrypted_fields.toSorted()).toEqual([ALLERGY, 'healthNote']);
    expect(JSON.stringify(await query('SELECT changes FROM audit_entries'))).not.toMatch(/Astma|Lepek/);

    // A no-op health edit writes no extra audit entry and leaves core Participant fields intact.
    expect(
      (
        await http()
          .put(`/api/registrations/${registrationId}/health-answers`)
          .set(healthAndRegRead)
          .send({
            registration: {},
            participants: [{ participantId, answers: { healthNote: 'Astma, inhalátor v batohu' } }],
          })
      ).status,
    ).toBe(200);
    expect(await query(`SELECT FROM audit_entries WHERE action = 'health_answers.edit'`)).toHaveLength(1);
    const [core] = await query<{ first_name: string; last_name: string; birth_date: string }>(
      `SELECT first_name, last_name, birth_date::text AS birth_date FROM participants WHERE id = $1`,
      [participantId],
    );
    expect(core).toEqual({ first_name: 'Ema', last_name: 'Testovací', birth_date: '2016-05-01' });

    const historyNoHealth = (await http().get(`/api/registrations/${registrationId}/history`).set(regReadNoHealth))
      .body as { action: string }[];
    expect(historyNoHealth.some(({ action }) => action === 'health_answers.edit')).toBe(false);

    await expectPermission(['health', 'read'], organisationId, (headers) =>
      http().get(`/api/registrations/${registrationId}/health-answers`).set(headers),
    );
    await expectPermission(['health', 'write'], organisationId, (headers) =>
      http()
        .put(`/api/registrations/${registrationId}/health-answers`)
        .set(headers)
        .send({ registration: {}, participants: [{ participantId, answers: { healthNote: 'Nová poznámka' } }] }),
    );
    const otherId = await createOrganisation(app());
    const otherOwner = (await createAdmin(app(), { memberOf: [otherId], owner: true })).headers(otherId);
    await expectIsolated(() => http().get(`/api/registrations/${registrationId}/health-answers`).set(otherOwner));
    await expectIsolated(() =>
      http()
        .put(`/api/registrations/${registrationId}/health-answers`)
        .set(otherOwner)
        .send({ registration: {}, participants: [{ participantId, answers: { healthNote: 'Jinde' } }] }),
    );
  });
});
