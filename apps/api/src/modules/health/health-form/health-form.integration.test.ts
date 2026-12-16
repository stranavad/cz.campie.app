import { beforeEach, describe, expect, it } from 'vitest';

import { DEFAULT_COMPLETE_BY_DAYS_BEFORE_START, DEFAULT_HEALTH_FORM_DEFINITION } from '@repo/schema/health';

import { createAdmin, createCamp, createOrganisation, type RequestHeaders } from '../../../testing/fixtures.ts';
import { withClient } from '../../../testing/services/postgres.ts';
import { snapshot } from '../../../testing/tenant-isolation.ts';
import { useTestApp } from '../../../testing/test-app.ts';

const CUSTOM_FIELD_ID = '0190a2b4-0000-7000-8000-000000000201';

const CUSTOM_QUESTION = {
  id: CUSTOM_FIELD_ID,
  type: 'short_text',
  label: 'Očkování proti klíšťové encefalitidě',
  hint: 'Rok poslední dávky',
  required: true,
  scope: 'participant',
  health: true,
};

type Admin = Awaited<ReturnType<typeof createAdmin>>;

describe('health record form', () => {
  const { app, http, database, expectIsolated, expectPermission } = useTestApp();

  let organisationId: string;
  let campId: string;
  let owner: Admin;

  beforeEach(async () => {
    organisationId = await createOrganisation(app(), { status: 'approved' });
    campId = await createCamp(app(), organisationId, 'Letní tábor', 'letni-tabor');
    owner = await createAdmin(app(), { memberOf: [organisationId], owner: true });
  });

  const query = <T>(sql: string, values: unknown[] = []) =>
    withClient(database().ownerUrl, async (client) => (await client.query(sql, values)).rows as T[]);

  const getHealthForm = (headers: RequestHeaders) => http().get(`/api/camps/${campId}/health-form`).set(headers);
  const saveDraft = (headers: RequestHeaders, definition: object, completeByDaysBeforeStart: number | null = 14) =>
    http().put(`/api/camps/${campId}/health-form/draft`).set(headers).send({ definition, completeByDaysBeforeStart });
  const publish = (headers: RequestHeaders) => http().post(`/api/camps/${campId}/health-form/publish`).set(headers);

  it('seeds Domino defaults lazily on first access and publishes version 1, then version 2 leaving version 1 intact', async () => {
    const initial = await getHealthForm(owner.headers(organisationId));

    expect(initial.status).toBe(200);
    expect(initial.body).toEqual({
      campId,
      completeByDaysBeforeStart: DEFAULT_COMPLETE_BY_DAYS_BEFORE_START,
      draft: DEFAULT_HEALTH_FORM_DEFINITION,
      latest: null,
      draftChanged: true,
      impact: { inProgressCount: 0, filledCount: 0 },
    });

    const v1 = await publish(owner.headers(organisationId));

    expect(v1.status).toBe(201);
    expect(v1.body).toEqual({
      version: 1,
      definition: DEFAULT_HEALTH_FORM_DEFINITION,
      publishedAt: expect.any(String),
      publishedBy: owner.id,
      inProgressCount: 0,
      filledCount: 0,
    });

    const afterV1 = await getHealthForm(owner.headers(organisationId));

    expect(afterV1.body.draftChanged).toBe(false);
    expect(afterV1.body.latest).toMatchObject({ version: 1, publishedBy: owner.id });

    const editedDefinition = {
      ...DEFAULT_HEALTH_FORM_DEFINITION,
      standard: DEFAULT_HEALTH_FORM_DEFINITION.standard.map((entry) =>
        entry.key === 'cave' ? { key: 'cave', state: 'required' } : entry,
      ),
      custom: [CUSTOM_QUESTION],
      medications: 'required',
      attachments: 'off',
    };

    const saved = await saveDraft(owner.headers(organisationId), editedDefinition, 21);

    expect(saved.status).toBe(200);
    expect(saved.body).toMatchObject({
      completeByDaysBeforeStart: 21,
      draft: editedDefinition,
      draftChanged: true,
    });

    const v2 = await publish(owner.headers(organisationId));

    expect(v2.status).toBe(201);
    expect(v2.body).toMatchObject({
      version: 2,
      definition: editedDefinition,
      publishedBy: owner.id,
      inProgressCount: 0,
      filledCount: 0,
    });

    const storedVersions = await query<{ version: number; definition: { medications: string; custom: unknown[] } }>(
      'SELECT version, definition FROM health_record_form_versions WHERE camp_id = $1 ORDER BY version',
      [campId],
    );

    expect(storedVersions).toHaveLength(2);
    expect(storedVersions[0]).toMatchObject({ version: 1, definition: { medications: 'optional', custom: [] } });
    expect(storedVersions[1]).toMatchObject({
      version: 2,
      definition: { medications: 'required', custom: [CUSTOM_QUESTION] },
    });

    const auditRows = await query<{ action: string; target_type: string; changes: Record<string, unknown> }>(
      'SELECT action, target_type, changes FROM audit_entries WHERE action IN ($1, $2) ORDER BY occurred_at, id',
      ['health_record_form.update', 'health_record_form_version.create'],
    );

    expect(auditRows).toEqual([
      {
        action: 'health_record_form_version.create',
        target_type: 'health_record_form_version',
        changes: { version: { old: null, new: 1 } },
      },
      {
        action: 'health_record_form.update',
        target_type: 'health_record_form',
        changes: expect.objectContaining({ completeByDaysBeforeStart: { old: 14, new: 21 } }),
      },
      {
        action: 'health_record_form_version.create',
        target_type: 'health_record_form_version',
        changes: { version: { old: null, new: 2 } },
      },
    ]);
  });

  it('persists nullable and zero completeByDaysBeforeStart values cleanly', async () => {
    expect((await saveDraft(owner.headers(organisationId), DEFAULT_HEALTH_FORM_DEFINITION, null)).body).toMatchObject({
      completeByDaysBeforeStart: null,
    });
    expect((await saveDraft(owner.headers(organisationId), DEFAULT_HEALTH_FORM_DEFINITION, 0)).body).toMatchObject({
      completeByDaysBeforeStart: 0,
    });
    expect((await getHealthForm(owner.headers(organisationId))).body.completeByDaysBeforeStart).toBe(0);

    // Repeating an identical save does not record an empty audit entry.
    const auditBefore = await query<{ id: string }>('SELECT id FROM audit_entries WHERE action = $1', [
      'health_record_form.update',
    ]);
    expect((await saveDraft(owner.headers(organisationId), DEFAULT_HEALTH_FORM_DEFINITION, 0)).status).toBe(200);
    const auditAfter = await query<{ id: string }>('SELECT id FROM audit_entries WHERE action = $1', [
      'health_record_form.update',
    ]);
    expect(auditAfter).toEqual(auditBefore);
  });

  it('rejects invalid drafts (non-health custom field, registration scope, surcharge, unknown standard field, bad lead days)', async () => {
    const before = await snapshot(database().ownerUrl);

    const invalidCases = [
      { definition: { ...DEFAULT_HEALTH_FORM_DEFINITION, custom: [{ ...CUSTOM_QUESTION, health: false }] }, days: 14 },
      {
        definition: { ...DEFAULT_HEALTH_FORM_DEFINITION, custom: [{ ...CUSTOM_QUESTION, scope: 'registration' }] },
        days: 14,
      },
      {
        definition: {
          ...DEFAULT_HEALTH_FORM_DEFINITION,
          custom: [
            {
              id: CUSTOM_FIELD_ID,
              type: 'yes_no',
              label: 'Příplatek',
              hint: null,
              required: false,
              scope: 'participant',
              health: true,
              surcharge: 200,
              needsVerification: false,
            },
          ],
        },
        days: 14,
      },
      {
        definition: { ...DEFAULT_HEALTH_FORM_DEFINITION, standard: [{ key: 'tshirtSize', state: 'optional' }] },
        days: 14,
      },
      {
        definition: {
          ...DEFAULT_HEALTH_FORM_DEFINITION,
          standard: DEFAULT_HEALTH_FORM_DEFINITION.standard.map((entry) =>
            entry.key === 'insurer' ? { key: 'insurer', state: 'off' } : entry,
          ),
        },
        days: 14,
      },
      { definition: DEFAULT_HEALTH_FORM_DEFINITION, days: -1 },
      { definition: DEFAULT_HEALTH_FORM_DEFINITION, days: 366 },
    ];

    for (const invalidCase of invalidCases) {
      expect((await saveDraft(owner.headers(organisationId), invalidCase.definition, invalidCase.days)).status).toBe(
        400,
      );
    }

    expect(await snapshot(database().ownerUrl)).toEqual(before);
  });

  it('refuses publishing when a custom field changed type under its id since an earlier version', async () => {
    await saveDraft(owner.headers(organisationId), { ...DEFAULT_HEALTH_FORM_DEFINITION, custom: [CUSTOM_QUESTION] });
    await publish(owner.headers(organisationId));

    await saveDraft(owner.headers(organisationId), {
      ...DEFAULT_HEALTH_FORM_DEFINITION,
      custom: [{ ...CUSTOM_QUESTION, type: 'number' }],
    });

    const refused = await publish(owner.headers(organisationId));

    expect(refused.status).toBe(409);
    expect(refused.body).toMatchObject({ code: 'health_form_field_changed' });
  });

  it('forbids the application database role from updating or deleting published versions', async () => {
    await publish(owner.headers(organisationId));

    await expect(
      withClient(database().appUrl, (client) => client.query('UPDATE health_record_form_versions SET version = 99')),
    ).rejects.toThrow(/permission denied/);

    await expect(
      withClient(database().appUrl, (client) => client.query('DELETE FROM health_record_form_versions')),
    ).rejects.toThrow(/permission denied/);
  });

  it('switches healthNote off in the registration form draft when healthRecord is enabled, without altering published versions, audited', async () => {
    // Publish registration form version 1 while healthNote is optional (default preset).
    const publishedReg = await http()
      .post(`/api/camps/${campId}/registration-form/versions`)
      .set(owner.headers(organisationId));
    expect(publishedReg.status).toBe(201);

    // Enable the healthRecord module on the Camp.
    const switchedOn = await http()
      .patch(`/api/camps/${campId}`)
      .set(owner.headers(organisationId))
      .send({ modules: { healthRecord: true } });

    expect(switchedOn.status).toBe(200);
    expect(switchedOn.body.modules.healthRecord).toBe(true);

    // Registration form draft now has healthNote = 'off', while published v1 still collects healthNote.
    const regForm = await http().get(`/api/camps/${campId}/registration-form`).set(owner.headers(organisationId));

    expect(regForm.status).toBe(200);
    expect(regForm.body.draft.standard.find((field: { key: string }) => field.key === 'healthNote')).toEqual({
      key: 'healthNote',
      state: 'off',
    });
    expect(regForm.body.draftChanged).toBe(true);
    expect(regForm.body.publishedHealthNoteEnabled).toBe(true);

    // Published registration form version 1 was NOT modified or auto-published.
    const regV1 = await http()
      .get(`/api/camps/${campId}/registration-form/versions/1`)
      .set(owner.headers(organisationId));

    expect(regV1.body.definition.standard.find((field: { key: string }) => field.key === 'healthNote')).toEqual({
      key: 'healthNote',
      state: 'optional',
    });

    // Both the module switch and the registration form draft update were audited.
    const auditActions = await query<{ action: string }>(
      'SELECT action FROM audit_entries WHERE action IN ($1, $2) ORDER BY occurred_at, id',
      ['camp.update', 'registration_form.update'],
    );
    expect(auditActions.map((row) => row.action)).toEqual(['camp.update', 'registration_form.update']);

    // Publishing the new registration form version clears publishedHealthNoteEnabled.
    const publishedV2 = await http()
      .post(`/api/camps/${campId}/registration-form/versions`)
      .set(owner.headers(organisationId));
    expect(publishedV2.status).toBe(201);

    const regFormAfterV2 = await http()
      .get(`/api/camps/${campId}/registration-form`)
      .set(owner.headers(organisationId));
    expect(regFormAfterV2.body.publishedHealthNoteEnabled).toBe(false);

    // If an admin intentionally turns healthNote back ON while healthRecord is already ON, saving other Camp
    // settings does not overwrite it.
    const reEnabledDraft = {
      ...regFormAfterV2.body.draft,
      standard: regFormAfterV2.body.draft.standard.map((field: { key: string; state: string }) =>
        field.key === 'healthNote' ? { key: 'healthNote', state: 'optional' } : field,
      ),
    };
    await http()
      .put(`/api/camps/${campId}/registration-form/draft`)
      .set(owner.headers(organisationId))
      .send({
        definition: reEnabledDraft,
        maxParticipants: regFormAfterV2.body.maxParticipants,
        declarations: regFormAfterV2.body.declarations.map(({ file, ...d }: { file: { id: string } | null }) => ({
          ...d,
          fileId: file?.id ?? null,
        })),
      });

    await http().patch(`/api/camps/${campId}`).set(owner.headers(organisationId)).send({ name: 'Letní tábor 2027' });

    const regFormStillOn = await http()
      .get(`/api/camps/${campId}/registration-form`)
      .set(owner.headers(organisationId));
    expect(regFormStillOn.body.draft.standard.find((field: { key: string }) => field.key === 'healthNote')).toEqual({
      key: 'healthNote',
      state: 'optional',
    });
  });

  it('checks Camp settings read and write permissions on all endpoints', async () => {
    await expectPermission(['campSettings', 'read'], organisationId, (headers) => getHealthForm(headers));
    await expectPermission(['campSettings', 'write'], organisationId, (headers) =>
      saveDraft(headers, DEFAULT_HEALTH_FORM_DEFINITION, 10),
    );
    await expectPermission(['campSettings', 'write'], organisationId, (headers) => publish(headers));
  });

  it('isolates Health record configuration across Organisations', async () => {
    await saveDraft(owner.headers(organisationId), DEFAULT_HEALTH_FORM_DEFINITION, 10);
    await publish(owner.headers(organisationId));

    const otherOrgId = await createOrganisation(app(), { status: 'approved' });
    const otherOwner = await createAdmin(app(), { memberOf: [otherOrgId], owner: true });

    await expectIsolated(() => getHealthForm(otherOwner.headers(otherOrgId)));
    await expectIsolated(() => saveDraft(otherOwner.headers(otherOrgId), DEFAULT_HEALTH_FORM_DEFINITION, 7));
    await expectIsolated(() => publish(otherOwner.headers(otherOrgId)));
  });
});
