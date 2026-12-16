import { beforeEach, describe, expect, it } from 'vitest';

import { isOpenForGuardians, type GuardianChecklist } from '@repo/schema/checklist';
import type { GeneratedPdfJob, GuardianDocuments } from '@repo/schema/documents';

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
import { housekeepingJob } from '../../housekeeping/housekeeping.jobs.ts';

const PDF = Buffer.from('%PDF-1.7 zkušební bezinfekčnost');
const HOUR_MS = 60 * 60 * 1000;

describe('Generated documents (async PDF jobs, Posudek, Bezinfekčnost and requirement timing)', () => {
  const { app, http, clock, database, files, jobs, pdfs, expectIsolated } = useTestApp();

  let organisationId: string;
  let campId: string;
  let owner: RequestHeaders;
  let guardian: RequestHeaders;
  let registrationId: string;
  let participantId: string;
  let turnusId: string;

  const query = <T>(sql: string, values: unknown[] = []) =>
    withClient(database().ownerUrl, async (client) => (await client.query(sql, values)).rows as T[]);

  const setCampModules = async (overrides: Record<string, boolean>) => {
    const camp = (await http().get(`/api/camps/${campId}`).set(owner)).body as { modules: Record<string, boolean> };

    await http()
      .patch(`/api/camps/${campId}`)
      .set(owner)
      .send({ modules: { ...camp.modules, ...overrides } });
  };

  beforeEach(async () => {
    clock().set(new Date('2027-06-01T10:00:00Z'));
    organisationId = await createOrganisation(app());
    campId = await createCamp(app(), organisationId, 'Lesní tábor', 'lesni-tabor');
    owner = (await createAdmin(app(), { memberOf: [organisationId], owner: true })).headers(organisationId);
    await setCampModules({ documents: true, generatedDocuments: true });

    const submitted = await submitRegistration(app(), organisationId, campId);
    registrationId = submitted.id;
    const rows = await query<{ id: string }>(
      'SELECT id FROM participants WHERE registration_id = $1 ORDER BY position',
      [registrationId],
    );
    participantId = rows[0]?.id ?? '';
    turnusId =
      (await query<{ turnus_id: string }>('SELECT turnus_id FROM registrations WHERE id = $1', [registrationId]))[0]
        ?.turnus_id ?? '';
    guardian = (await createGuardianSession(app(), organisationId, 'jana.testovaci@example.com')).headers;
    // Drain Prihlaska jobs queued by registration submission so tests start from a clean renderer/job state.
    await jobs().drain();
    pdfs().rendered.length = 0;
  });

  it('generates Posudek and Bezinfekčnost asynchronously via BullMQ, encrypts files, cuts off at 1h and sweeps via housekeeping', async () => {
    const requested = await http()
      .post(`/api/portal/registrations/${registrationId}/participants/${participantId}/generated-documents/posudek`)
      .set(guardian);

    expect(requested.status).toBe(201);
    const createdJob = requested.body as GeneratedPdfJob;
    expect(createdJob).toMatchObject({
      kind: 'posudek',
      status: 'pending',
      file: null,
      expiresAt: new Date(clock().now().getTime() + HOUR_MS).toISOString(),
    });
    // Must NEVER render on the HTTP request.
    expect(pdfs().rendered).toHaveLength(0);

    await jobs().drain();
    expect(pdfs().rendered).toHaveLength(1);

    const polled = await http()
      .get(`/api/portal/registrations/${registrationId}/pdf-jobs/${createdJob.id}`)
      .set(guardian);

    expect(polled.status).toBe(200);
    const readyJob = polled.body as GeneratedPdfJob;
    expect(readyJob).toMatchObject({
      id: createdJob.id,
      kind: 'posudek',
      status: 'ready',
      file: { url: expect.stringContaining('/api/downloads/') },
    });

    // Stored PDF is encrypted ciphertext (no raw plaintext leaked in storage).
    const [jobRow] = await query<{ file_id: string }>('SELECT file_id FROM generated_pdf_jobs WHERE id = $1', [
      createdJob.id,
    ]);
    const storedKey = `${organisationId}/${jobRow?.file_id ?? ''}`;
    const storedObject = files().objects.get(storedKey);
    expect(storedObject).toBeDefined();
    expect(storedObject?.toString('utf8')).not.toContain('POSUDEK');
    expect(storedObject?.toString('utf8')).not.toContain('Ema');

    // Download works while now < expiresAt; a link issued near expiry (at 59m) must also be capped strictly at expiresAt.
    expect((await http().get(readyJob.file?.url ?? '')).status).toBe(200);

    clock().advance(59 * 60 * 1000);
    const nearExpiryPoll = await http()
      .get(`/api/portal/registrations/${registrationId}/pdf-jobs/${createdJob.id}`)
      .set(guardian);
    const nearExpiryUrl = (nearExpiryPoll.body as GeneratedPdfJob).file?.url ?? '';
    expect((await http().get(nearExpiryUrl)).status).toBe(200);

    // Strictly blocked once 1 hour has elapsed (both polling and the previously issued link), even before housekeeping runs.
    clock().advance(2 * 60 * 1000);
    expect((await http().get(nearExpiryUrl)).status).toBe(404);
    const expiredPoll = await http()
      .get(`/api/portal/registrations/${registrationId}/pdf-jobs/${createdJob.id}`)
      .set(guardian);

    expect(expiredPoll.status).toBe(200);
    expect(expiredPoll.body).toMatchObject({
      id: createdJob.id,
      status: 'expired',
      file: null,
    });

    // Housekeeping sweeps expired job rows and deletes stored files via FileService.
    await jobs().due(housekeepingJob);
    await jobs().drain();

    expect(
      await query<{ status: string; file_id: string | null }>(
        'SELECT status, file_id FROM generated_pdf_jobs WHERE id = $1',
        [createdJob.id],
      ),
    ).toEqual([{ status: 'expired', file_id: null }]);
    expect(files().objects.has(storedKey)).toBe(false);
    expect(await query('SELECT id FROM files WHERE id = $1', [jobRow?.file_id])).toEqual([]);
  });

  it('renders exact statutory HTML for Posudek (no Camp logo, 2026 Poučení, graceful blank address) and Bezinfekčnost (branded, blank signing block, no rodné číslo)', async () => {
    // 1. Without optional participantAddress collected -> blank fallback lines in both PDFs.
    await http().post(`/api/participants/${participantId}/generated-documents/posudek`).set(owner);
    await http().post(`/api/participants/${participantId}/generated-documents/bezinfekcnost`).set(owner);
    await jobs().drain();

    expect(pdfs().rendered).toHaveLength(2);
    const posudekWithoutAddress = pdfs().rendered[0] ?? '';
    const bezinfekcnostWithoutAddress = pdfs().rendered[1] ?? '';

    // Posudek: exact 2026 statutory wording, generic purpose, NO Camp logo/letterhead, pre-filled child & Guardian 1, blank address fallback.
    expect(posudekWithoutAddress).toContain(
      'POSUDEK O ZDRAVOTNÍ ZPŮSOBILOSTI DÍTĚTE K ÚČASTI NA ZOTAVOVACÍ AKCI A ŠKOLE V PŘÍRODĚ',
    );
    expect(posudekWithoutAddress).toContain('Účast na zotavovací akci a škole v přírodě');
    expect(posudekWithoutAddress).toContain('Práva na přezkoumání lékařského posudku se lze vzdát.');
    expect(posudekWithoutAddress).toContain('Podle § 46 odst. 3 téhož zákona');
    expect(posudekWithoutAddress).toContain('má kontraindikaci proti očkování (typ/druh)');
    expect(posudekWithoutAddress).not.toContain('trvalou kontraindikaci');
    expect(posudekWithoutAddress).toContain('Ema Testovací');
    expect(posudekWithoutAddress).toContain('1. 5. 2016');
    expect(posudekWithoutAddress).toContain('Jana Testovací');
    expect(posudekWithoutAddress).toContain('data-blank="guardian-relation"');
    expect(posudekWithoutAddress).toContain('data-blank="participant-address"');
    expect(posudekWithoutAddress).not.toContain('Lesní tábor');
    expect(posudekWithoutAddress).not.toContain('<img');
    expect(posudekWithoutAddress).not.toContain('<header');

    // Bezinfekčnost: § 9 odst. 3 wording, Camp branding + org legal identity, blank signing date/place/signature & phones, no "u autobusu", no rodné číslo.
    expect(bezinfekcnostWithoutAddress).toContain('Prohlášení o bezinfekčnosti');
    expect(bezinfekcnostWithoutAddress).toContain('§ 9 odst. 3 zákona č. 258/2000 Sb.');
    expect(bezinfekcnostWithoutAddress).toContain('nejeví známky akutního onemocnění');
    expect(bezinfekcnostWithoutAddress).toContain('ve 14 kalendářních dnech před odjezdem');
    expect(bezinfekcnostWithoutAddress).toContain('Lesní tábor');
    expect(bezinfekcnostWithoutAddress).toContain('Ema Testovací');
    expect(bezinfekcnostWithoutAddress).toContain('1. 5. 2016');
    expect(bezinfekcnostWithoutAddress).toContain('data-blank="participant-address"');
    expect(bezinfekcnostWithoutAddress).toContain('data-blank="guardian-phone"');
    expect(bezinfekcnostWithoutAddress).toContain('data-blank="second-guardian-phone"');
    expect(bezinfekcnostWithoutAddress).toContain('data-blank="signing-place"');
    expect(bezinfekcnostWithoutAddress).toContain('data-blank="signing-date"');
    expect(bezinfekcnostWithoutAddress).toContain('data-blank="signature"');
    expect(bezinfekcnostWithoutAddress).not.toContain('u autobusu');
    expect(bezinfekcnostWithoutAddress).not.toContain('Rodné číslo');

    // 2. When participantAddress IS present on the Participant's answers -> pre-filled in both PDFs.
    await query(
      `UPDATE participants SET answers = jsonb_set(answers, '{participantAddress}', '"Lesní 42, Brno"') WHERE id = $1`,
      [participantId],
    );
    pdfs().rendered.length = 0;

    await http().post(`/api/participants/${participantId}/generated-documents/posudek`).set(owner);
    await http().post(`/api/participants/${participantId}/generated-documents/bezinfekcnost`).set(owner);
    await jobs().drain();

    expect(pdfs().rendered[0]).toContain('Lesní 42, Brno');
    expect(pdfs().rendered[0]).not.toContain('data-blank="participant-address"');
    expect(pdfs().rendered[1]).toContain('Lesní 42, Brno');
    expect(pdfs().rendered[1]).not.toContain('data-blank="participant-address"');
  });

  it('auto-marks linked requirements as health: true and enforces days_before_start and paper_at_checkin timing on uploads and reminders', async () => {
    // Turnus created by submitRegistration starts on 2027-07-04.
    await query(`UPDATE turnusy SET start_date = '2027-07-10', end_date = '2027-07-17' WHERE id = $1`, [turnusId]);

    const posudekReq = await http().post(`/api/camps/${campId}/document-types`).set(owner).send({
      kind: 'requirement',
      name: 'Posudek o zdravotní způsobilosti',
      description: '',
      dueDate: null,
      health: false,
      generatedTemplate: 'posudek',
      submissionMode: 'anytime',
      openDaysBeforeStart: null,
      turnusIds: [],
    });

    expect(posudekReq.status).toBe(201);
    expect(posudekReq.body).toMatchObject({
      health: true,
      generatedTemplate: 'posudek',
      submissionMode: 'anytime',
      openDaysBeforeStart: null,
    });

    const bezinfWindowReq = await http().post(`/api/camps/${campId}/document-types`).set(owner).send({
      kind: 'requirement',
      name: 'Bezinfekčnost (nahrání předem)',
      description: '',
      dueDate: null,
      health: false,
      generatedTemplate: 'bezinfekcnost',
      submissionMode: 'days_before_start',
      openDaysBeforeStart: 2,
      turnusIds: [],
    });

    expect(bezinfWindowReq.status).toBe(201);
    expect(bezinfWindowReq.body).toMatchObject({
      health: true,
      generatedTemplate: 'bezinfekcnost',
      submissionMode: 'days_before_start',
      openDaysBeforeStart: 2,
    });

    const bezinfPaperReq = await http().post(`/api/camps/${campId}/document-types`).set(owner).send({
      kind: 'requirement',
      name: 'Bezinfekčnost (papírově u nástupu)',
      description: '',
      dueDate: null,
      health: false,
      generatedTemplate: 'bezinfekcnost',
      submissionMode: 'paper_at_checkin',
      openDaysBeforeStart: null,
      turnusIds: [],
    });

    expect(bezinfPaperReq.status).toBe(201);
    expect(bezinfPaperReq.body).toMatchObject({
      health: true,
      generatedTemplate: 'bezinfekcnost',
      submissionMode: 'paper_at_checkin',
      openDaysBeforeStart: null,
    });

    // Clear the Posudek requirement so we isolate reminder behaviour of the two Bezinfekčnost timing modes.
    await http()
      .post(`/api/registrations/${registrationId}/participants/${participantId}/documents/${posudekReq.body.id}/paper`)
      .set(owner);

    // 2027-07-07 Prague (3 days before start, 1 day before days_before_start opens on 2027-07-08):
    clock().set(new Date('2027-07-07T12:00:00Z'));
    // Refresh sessions after jumping the clock 36 days forward past session expiry.
    owner = (await createAdmin(app(), { memberOf: [organisationId], owner: true })).headers(organisationId);
    guardian = (await createGuardianSession(app(), organisationId, 'jana.testovaci@example.com')).headers;

    const docsBefore = (await http().get(`/api/portal/registrations/${registrationId}/documents`).set(guardian))
      .body as GuardianDocuments;

    expect(docsBefore.generatedDocumentsEnabled).toBe(true);
    expect(docsBefore.requirements).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: bezinfWindowReq.body.id,
          generatedTemplate: 'bezinfekcnost',
          submissionMode: 'days_before_start',
          opensOn: '2027-07-08',
          uploadOpen: false,
        }),
        expect.objectContaining({
          id: bezinfPaperReq.body.id,
          generatedTemplate: 'bezinfekcnost',
          submissionMode: 'paper_at_checkin',
          opensOn: null,
          uploadOpen: false,
        }),
      ]),
    );

    const filesBeforeCount = files().objects.size;
    // Uploads are rejected for both, storing zero files.
    const earlyUpload = await http()
      .post(
        `/api/portal/registrations/${registrationId}/participants/${participantId}/documents/${bezinfWindowReq.body.id}`,
      )
      .set(guardian)
      .attach('file', PDF, 'bezinf.pdf');
    expect(earlyUpload.status).toBe(409);
    expect(earlyUpload.body.code).toBe('document_upload_not_open_yet');

    const paperUpload = await http()
      .post(
        `/api/portal/registrations/${registrationId}/participants/${participantId}/documents/${bezinfPaperReq.body.id}`,
      )
      .set(guardian)
      .attach('file', PDF, 'bezinf.pdf');
    expect(paperUpload.status).toBe(409);
    expect(paperUpload.body.code).toBe('document_upload_paper_only');
    expect(files().objects.size).toBe(filesBeforeCount);

    // Neither deferred requirement counts as open for guardians in checklist or reminders before opening!
    const checklistBefore = (await http().get(`/api/portal/registrations/${registrationId}/checklist`).set(guardian))
      .body as GuardianChecklist;
    expect(checklistBefore.participants[0]?.items.filter(isOpenForGuardians)).toEqual([]);
    expect((await http().get(`/api/turnusy/${turnusId}/open-items-reminders`).set(owner)).body).toMatchObject({
      registrations: 0,
    });

    // 2027-07-08 Prague (exactly Turnus.startDate - 2): days_before_start opens! paper_at_checkin still deferred!
    clock().set(new Date('2027-07-07T22:05:00Z')); // 00:05 Europe/Prague on 2027-07-08
    const checklistOpened = (await http().get(`/api/portal/registrations/${registrationId}/checklist`).set(guardian))
      .body as GuardianChecklist;
    expect(checklistOpened.participants[0]?.items.filter(isOpenForGuardians).map(({ key }) => key)).toEqual([
      bezinfWindowReq.body.id,
    ]);
    expect((await http().get(`/api/turnusy/${turnusId}/open-items-reminders`).set(owner)).body).toMatchObject({
      registrations: 1,
    });

    const openedUpload = await http()
      .post(
        `/api/portal/registrations/${registrationId}/participants/${participantId}/documents/${bezinfWindowReq.body.id}`,
      )
      .set(guardian)
      .attach('file', PDF, 'bezinf.pdf');
    expect(openedUpload.status).toBe(201);

    // Even on Turnus.startDate (2027-07-10), paper_at_checkin still refuses online upload.
    clock().set(new Date('2027-07-10T08:00:00Z'));
    guardian = (await createGuardianSession(app(), organisationId, 'jana.testovaci@example.com')).headers;
    const paperOnStart = await http()
      .post(
        `/api/portal/registrations/${registrationId}/participants/${participantId}/documents/${bezinfPaperReq.body.id}`,
      )
      .set(guardian)
      .attach('file', PDF, 'bezinf.pdf');
    expect(paperOnStart.status).toBe(409);
    expect(paperOnStart.body.code).toBe('document_upload_paper_only');
  });

  it('restricts guardians to their own Registered Participants when generatedDocuments is on, and isolates across families and Organisations', async () => {
    const stranger = (await createGuardianSession(app(), organisationId, 'cizi.rodic@example.com')).headers;
    const otherOrgId = await createOrganisation(app());
    const otherGuardian = (await createGuardianSession(app(), otherOrgId, 'jana.testovaci@example.com')).headers;

    // Another family gets 404.
    expect(
      (
        await http()
          .post(`/api/portal/registrations/${registrationId}/participants/${participantId}/generated-documents/posudek`)
          .set(stranger)
      ).status,
    ).toBe(404);

    // Another Organisation gets 404 and leaves DB untouched.
    await expectIsolated(() =>
      http()
        .post(`/api/portal/registrations/${registrationId}/participants/${participantId}/generated-documents/posudek`)
        .set(otherGuardian),
    );

    // Module off -> 403 generated_documents_disabled.
    await setCampModules({ generatedDocuments: false });
    const moduleOff = await http()
      .post(`/api/portal/registrations/${registrationId}/participants/${participantId}/generated-documents/posudek`)
      .set(guardian);
    expect(moduleOff.status).toBe(403);
    expect(moduleOff.body.code).toBe('generated_documents_disabled');

    // Re-enable module, create job, verify another guardian cannot poll it.
    await setCampModules({ generatedDocuments: true });
    const ownJob = (
      await http()
        .post(
          `/api/portal/registrations/${registrationId}/participants/${participantId}/generated-documents/bezinfekcnost`,
        )
        .set(guardian)
    ).body as GeneratedPdfJob;
    expect(
      (await http().get(`/api/portal/registrations/${registrationId}/pdf-jobs/${ownJob.id}`).set(stranger)).status,
    ).toBe(404);
    await expectIsolated(() =>
      http().get(`/api/portal/registrations/${registrationId}/pdf-jobs/${ownJob.id}`).set(otherGuardian),
    );

    // Cancelled Participant -> 404.
    const cancelled = await http()
      .post(`/api/registrations/${registrationId}/participants/${participantId}/cancel`)
      .set(owner);
    expect(cancelled.status).toBe(200);
    expect(
      (
        await http()
          .post(`/api/portal/registrations/${registrationId}/participants/${participantId}/generated-documents/posudek`)
          .set(guardian)
      ).status,
    ).toBe(404);
  });

  it('allows admins with registrations: read or health: read, refuses none with 403, isolates jobs per admin and Organisation, and audits requests', async () => {
    const registrationsReader = (
      await createAdmin(app(), {
        memberOf: [organisationId],
        permissions: { registrations: 'read', health: 'none', campSettings: 'none', oddily: 'none', vedouci: 'none' },
      })
    ).headers(organisationId);
    const healthReader = (
      await createAdmin(app(), {
        memberOf: [organisationId],
        permissions: { registrations: 'none', health: 'read', campSettings: 'none', oddily: 'none', vedouci: 'none' },
      })
    ).headers(organisationId);
    const noAccess = (
      await createAdmin(app(), {
        memberOf: [organisationId],
        permissions: {
          registrations: 'none',
          health: 'none',
          campSettings: 'write',
          oddily: 'write',
          vedouci: 'write',
        },
      })
    ).headers(organisationId);
    const otherOrgId = await createOrganisation(app());
    const otherOwner = (await createAdmin(app(), { memberOf: [otherOrgId], owner: true })).headers(otherOrgId);

    // Neither registrations:read nor health:read -> 403 permission_denied.
    const denied = await http().post(`/api/participants/${participantId}/generated-documents/posudek`).set(noAccess);
    expect(denied.status).toBe(403);
    expect(denied.body.code).toBe('permission_denied');

    // Registrations:read can generate Posudek and poll its own job; Health:read cannot poll Registrations:read's job.
    const regJobRes = await http()
      .post(`/api/participants/${participantId}/generated-documents/posudek`)
      .set(registrationsReader);
    expect(regJobRes.status).toBe(201);
    const regJob = regJobRes.body as GeneratedPdfJob;

    expect((await http().get(`/api/pdf-jobs/${regJob.id}`).set(registrationsReader)).status).toBe(200);
    expect((await http().get(`/api/pdf-jobs/${regJob.id}`).set(healthReader)).status).toBe(404);

    // Health:read can generate Bezinfekčnost and poll its own job.
    const healthJobRes = await http()
      .post(`/api/participants/${participantId}/generated-documents/bezinfekcnost`)
      .set(healthReader);
    expect(healthJobRes.status).toBe(201);
    const healthJob = healthJobRes.body as GeneratedPdfJob;

    await jobs().drain();
    const healthPoll = await http().get(`/api/pdf-jobs/${healthJob.id}`).set(healthReader);
    expect(healthPoll.status).toBe(200);
    expect(healthPoll.body).toMatchObject({
      status: 'ready',
      file: { url: expect.stringContaining('/api/downloads/') },
    });

    // Cross-Organisation isolation.
    await expectIsolated(() =>
      http().post(`/api/participants/${participantId}/generated-documents/posudek`).set(otherOwner),
    );
    await expectIsolated(() => http().get(`/api/pdf-jobs/${healthJob.id}`).set(otherOwner));

    // Audited without logging encrypted values.
    const auditActions = await query<{ action: string; actor_kind: string; target_id: string }>(
      `SELECT action, actor_kind, target_id FROM audit_entries WHERE action = 'generated_document.request' ORDER BY occurred_at`,
    );
    expect(auditActions).toEqual([
      { action: 'generated_document.request', actor_kind: 'admin', target_id: participantId },
      { action: 'generated_document.request', actor_kind: 'admin', target_id: participantId },
    ]);
  });

  it('removes generated_pdf_jobs and their stored encrypted files when a Registration is Erased', async () => {
    const jobRes = await http()
      .post(`/api/portal/registrations/${registrationId}/participants/${participantId}/generated-documents/posudek`)
      .set(guardian);
    expect(jobRes.status).toBe(201);
    await jobs().drain();

    const [jobRow] = await query<{ id: string; file_id: string }>(
      'SELECT id, file_id FROM generated_pdf_jobs WHERE id = $1',
      [jobRes.body.id],
    );
    const storedKey = `${organisationId}/${jobRow?.file_id ?? ''}`;
    expect(files().objects.has(storedKey)).toBe(true);

    const erased = await http().post(`/api/registrations/${registrationId}/erase`).set(owner);
    expect(erased.status).toBe(204);
    await jobs().drain();

    expect(await query('SELECT id FROM generated_pdf_jobs WHERE id = $1', [jobRow?.id])).toEqual([]);
    expect(await query('SELECT id FROM files WHERE id = $1', [jobRow?.file_id])).toEqual([]);
    expect(files().objects.has(storedKey)).toBe(false);
  });
});
