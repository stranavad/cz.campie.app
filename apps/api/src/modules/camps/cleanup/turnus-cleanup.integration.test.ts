import { describe, expect, it } from 'vitest';

import type { TurnusCleanupPreview } from '@repo/schema/camps';
import type { GuardianChecklist } from '@repo/schema/checklist';
import type { GuardianDocuments, RegistrationDocuments } from '@repo/schema/documents';
import type { VedouciTurnusAssignment } from '@repo/schema/vedouci';

import {
  createAdmin,
  createCamp,
  createGuardianSession,
  createOrganisation,
  FAKE_INVOICE_REQUEST,
  offerInvoiceRequests,
  signIn,
  submitRegistration,
} from '../../../testing/fixtures.ts';
import { withClient } from '../../../testing/services/postgres.ts';
import { useTestApp } from '../../../testing/test-app.ts';
import { housekeepingJob } from '../../housekeeping/housekeeping.jobs.ts';

const RULES_ITEM = '0190a2b4-0000-7000-8000-0000000000ef';
const PDF = Buffer.from('%PDF-1.7 testovaci dokument');
// Valid 1x1 red PNG image for Camp letter photo upload.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

const TURNUS_DEFAULTS = {
  place: 'Lesní tábor',
  capacity: 20,
  minAge: 7,
  maxAge: 15,
  opensAt: null,
  closesAt: null,
  closedManually: false,
  websiteUrl: null,
  basePrice: 5000,
  earlyBirdPrice: null,
  earlyBirdLastDay: null,
  deposit: null,
  depositDueDays: 14,
  balanceDueDate: null,
};

describe('Post-Turnus cleanup and 6-month Owner reminder', () => {
  const { app, http, clock, database, jobs, files, mail, expectIsolated, expectPermission } = useTestApp();

  const query = <T>(sql: string, values: unknown[] = []) =>
    withClient(database().ownerUrl, async (client) => (await client.query(sql, values)).rows as T[]);

  const createTurnus = async (
    headers: Record<string, string>,
    campId: string,
    overrides: { name: string; startDate: string; endDate: string; balanceDueDate?: string | null },
  ): Promise<string> =>
    (
      (
        await http()
          .post(`/api/camps/${campId}/turnusy`)
          .set(headers)
          .send({ ...TURNUS_DEFAULTS, ...overrides })
          .expect(201)
      ).body as { id: string }
    ).id;

  const enableCampModules = async (
    headers: Record<string, string>,
    campId: string,
    enabled: Record<string, boolean>,
    extra: Record<string, unknown> = {},
  ) => {
    const camp = (await http().get(`/api/camps/${campId}`).set(headers).expect(200)).body as {
      modules: Record<string, boolean>;
    };

    await http()
      .patch(`/api/camps/${campId}`)
      .set(headers)
      .send({ modules: { ...camp.modules, ...enabled }, ...extra })
      .expect(200);
  };

  const runHousekeeping = async () => {
    await jobs().due(housekeepingJob);

    return jobs().drain();
  };

  it('enforces Owner-only access, tenant isolation and blocks cleanup before the Turnus ends', async () => {
    clock().set(new Date('2027-07-15T10:00:00Z'));
    const orgA = await createOrganisation(app());
    const orgB = await createOrganisation(app());
    const ownerAdminA = await createAdmin(app(), { memberOf: [orgA], owner: true });
    const ownerA = ownerAdminA.headers(orgA);
    const ownerB = (await createAdmin(app(), { memberOf: [orgB], owner: true })).headers(orgB);
    const campId = await createCamp(app(), orgA, 'Letní tábor', 'letni-tabor');
    const turnusId = await createTurnus(ownerA, campId, {
      name: '1. turnus',
      startDate: '2027-07-04',
      endDate: '2027-07-15',
    });

    // Running cleanup on the Turnus's last day (before Prague midnight) is refused with 409 turnus_not_finished.
    const previewBefore = (await http().get(`/api/turnusy/${turnusId}/cleanup`).set(ownerA).expect(200))
      .body as TurnusCleanupPreview;
    expect(previewBefore.finished).toBe(false);
    const refused = await http()
      .post(`/api/turnusy/${turnusId}/cleanup`)
      .set(ownerA)
      .send({ categories: ['camp_letters'] })
      .expect(409);
    expect((refused.body as { code: string }).code).toBe('turnus_not_finished');

    // Advance past Turnus end for permission & isolation checks.
    clock().set(new Date('2027-07-16T10:00:00Z'));
    const ownerBPost = {
      ...ownerB,
      ...(await signIn(app(), (await createAdmin(app(), { memberOf: [orgB], owner: true })).id)),
    };

    await expectPermission(['owner'], orgA, (headers) => http().get(`/api/turnusy/${turnusId}/cleanup`).set(headers));
    await expectPermission(['owner'], orgA, (headers) =>
      http()
        .post(`/api/turnusy/${turnusId}/cleanup`)
        .set(headers)
        .send({ categories: ['camp_letters'] }),
    );

    await expectIsolated(() => http().get(`/api/turnusy/${turnusId}/cleanup`).set(ownerBPost));
    await expectIsolated(() =>
      http()
        .post(`/api/turnusy/${turnusId}/cleanup`)
        .set(ownerBPost)
        .send({ categories: ['camp_letters', 'camp_health_log', 'signed_consents'] }),
    );
  });

  it('cleans immediate categories (Camp letters and Vedouci wypis scans) while preserving Vedouci metadata and Turnus 2 scan', async () => {
    clock().set(new Date('2027-05-15T10:00:00Z'));
    const organisationId = await createOrganisation(app());
    const ownerAdmin = await createAdmin(app(), {
      memberOf: [organisationId],
      owner: true,
      name: { firstName: 'Karel', lastName: 'Vlastník' },
    });
    const owner = ownerAdmin.headers(organisationId);
    const campId = await createCamp(app(), organisationId, 'Letní tábor', 'letni-tabor');

    await enableCampModules(
      owner,
      campId,
      { vedouci: true, campLetters: true },
      { campLettersShareLinksEnabled: true },
    );

    const turnus1Id = await createTurnus(owner, campId, {
      name: '1. turnus',
      startDate: '2027-07-04',
      endDate: '2027-07-15',
    });
    const turnus2Id = await createTurnus(owner, campId, {
      name: '2. turnus',
      startDate: '2027-08-01',
      endDate: '2027-08-12',
    });

    const { id: registrationId } = await submitRegistration(app(), organisationId, campId, { turnusId: turnus1Id });
    const [participant] = await query<{ id: string }>('SELECT id FROM participants WHERE registration_id = $1', [
      registrationId,
    ]);
    const participantId = participant?.id ?? '';

    const vedouci = (
      await http()
        .post(`/api/camps/${campId}/vedouci`)
        .set(owner)
        .send({
          firstName: 'Petr',
          lastName: 'Vedoucí',
          role: 'Oddílový vedoucí',
          birthDate: '1998-06-10',
          birthNumber: null,
          address: null,
          email: 'petr.vedouci@example.com',
          phone: null,
          bankAccount: null,
          note: null,
          turnusIds: [turnus1Id, turnus2Id],
        })
        .expect(201)
    ).body as { id: string };
    await http()
      .put(`/api/vedouci/${vedouci.id}/turnusy/${turnus1Id}/vypis`)
      .set(owner)
      .send({ status: 'verified', issueDate: '2027-05-05' })
      .expect(200);
    const t1Scan = (
      await http()
        .post(`/api/vedouci/${vedouci.id}/turnusy/${turnus1Id}/vypis/file`)
        .set(owner)
        .attach('file', PDF, 'vypis-t1.pdf')
        .expect(201)
    ).body as VedouciTurnusAssignment;
    const t2Carryover = (
      await http()
        .post(`/api/vedouci/${vedouci.id}/turnusy/${turnus2Id}/carryover-vypis`)
        .set(owner)
        .send({ sourceTurnusId: turnus1Id })
        .expect(201)
    ).body as VedouciTurnusAssignment;
    const t1ScanFileId = t1Scan.vypisFile?.id ?? '';
    const t2ScanFileId = t2Carryover.vypisFile?.id ?? '';
    expect(t1ScanFileId).not.toBe('');
    expect(t2ScanFileId).not.toBe('');
    expect(t2ScanFileId).not.toBe(t1ScanFileId);

    // Advance to camp time (2027-07-05): add Camp letter + photo + share link.
    clock().set(new Date('2027-07-05T10:00:00Z'));
    const guardianCamp = (await createGuardianSession(app(), organisationId, 'jana.testovaci@example.com')).headers;
    const createdLetter = (
      await http()
        .post(`/api/portal/participants/${participantId}/camp-letters`)
        .set(guardianCamp)
        .send({
          targetDeliveryDate: '2027-07-06',
          recipientTitle: 'Milá Emo',
          body: 'Pozdrav z domova!',
          senderName: 'Maminka',
        })
        .expect(201)
    ).body as { id: string };
    await http()
      .post(`/api/portal/camp-letters/${createdLetter.id}/photo`)
      .set(guardianCamp)
      .attach('file', PNG, 'pozdrav.png')
      .expect(200);
    await http().post(`/api/portal/participants/${participantId}/letter-share-links`).set(guardianCamp).expect(201);
    await jobs().drain();

    // Advance to day after Turnus 1 ends: 2027-07-16 (before 6-month statutory deadline).
    clock().set(new Date('2027-07-16T10:00:00Z'));
    const ownerPost = { ...owner, ...(await signIn(app(), ownerAdmin.id)) };

    const preview = (await http().get(`/api/turnusy/${turnus1Id}/cleanup`).set(ownerPost).expect(200))
      .body as TurnusCleanupPreview;
    expect(preview.finished).toBe(true);
    expect(preview.statutoryRetainUntil).toBe('2028-01-15');
    expect(preview.beforeStatutoryDeadline).toBe(true);
    expect(preview.counts.camp_letters).toBe(2);
    expect(preview.counts.vedouci_vypis_scans).toBe(1);

    const after = (
      await http()
        .post(`/api/turnusy/${turnus1Id}/cleanup`)
        .set(ownerPost)
        .send({ categories: ['camp_letters', 'vedouci_vypis_scans'] })
        .expect(200)
    ).body as TurnusCleanupPreview;
    await jobs().drain();

    expect(after.counts.camp_letters).toBe(0);
    expect(after.counts.vedouci_vypis_scans).toBe(0);
    expect(after.history).toHaveLength(1);
    expect(after.history[0]?.clearedByName).toBe('Karel Vlastník');
    expect(after.history[0]?.categories).toEqual(['camp_letters', 'vedouci_vypis_scans']);

    // Turnus 1 scan deleted, metadata kept, Turnus 2 copied scan untouched.
    expect(files().objects.has(`${organisationId}/${t1ScanFileId}`)).toBe(false);
    expect(files().objects.has(`${organisationId}/${t2ScanFileId}`)).toBe(true);
    const [vt1] = await query<{
      vypis_status: string;
      vypis_issue_date: string;
      vypis_checked_at: Date | null;
      vypis_file_id: string | null;
    }>(
      'SELECT vypis_status, vypis_issue_date::text, vypis_checked_at, vypis_file_id FROM vedouci_turnusy WHERE vedouci_id = $1 AND turnus_id = $2',
      [vedouci.id, turnus1Id],
    );
    expect(vt1).toMatchObject({ vypis_status: 'verified', vypis_issue_date: '2027-05-05', vypis_file_id: null });
    expect(vt1?.vypis_checked_at).not.toBeNull();
    const [vt2] = await query<{ vypis_file_id: string | null }>(
      'SELECT vypis_file_id FROM vedouci_turnusy WHERE vedouci_id = $1 AND turnus_id = $2',
      [vedouci.id, turnus2Id],
    );
    expect(vt2?.vypis_file_id).toBe(t2ScanFileId);
  });

  it('cleans statutory categories across repeatable runs, keeps checklists Cleared, scrubs consent audits, preserves Turnus 2 and accounting', async () => {
    clock().set(new Date('2027-05-15T10:00:00Z'));
    const organisationId = await createOrganisation(app());
    const ownerAdmin = await createAdmin(app(), {
      memberOf: [organisationId],
      owner: true,
      name: { firstName: 'Karel', lastName: 'Vlastník' },
    });
    const owner = ownerAdmin.headers(organisationId);
    const campId = await createCamp(app(), organisationId, 'Letní tábor', 'letni-tabor');

    // Publish the preset registration form BEFORE enabling healthRecord (which turns healthNote off in draft),
    // so both birthNumber (encrypted) and healthNote (health) are active in the published form.
    await http().post(`/api/camps/${campId}/registration-form/versions`).set(owner).expect(201);
    await enableCampModules(owner, campId, {
      consents: true,
      documents: true,
      healthRecord: true,
      campHealthLog: true,
    });
    await offerInvoiceRequests(app(), organisationId, campId);
    await http().post(`/api/camps/${campId}/health-form/publish`).set(owner).expect(201);

    const turnus1Id = await createTurnus(owner, campId, {
      name: '1. turnus',
      startDate: '2027-07-04',
      endDate: '2027-07-15',
      balanceDueDate: '2027-06-20',
    });
    const turnus2Id = await createTurnus(owner, campId, {
      name: '2. turnus',
      startDate: '2027-08-01',
      endDate: '2027-08-12',
      balanceDueDate: '2027-07-20',
    });

    const consent = (
      await http()
        .post(`/api/camps/${campId}/consents`)
        .set(owner)
        .send({
          title: 'Táborový řád',
          introduction: '',
          items: [{ id: RULES_ITEM, kind: 'must_agree', text: 'Souhlasím.' }],
          withdrawable: true,
          fileId: null,
        })
        .expect(201)
    ).body as { id: string; versions: { id: string }[] };
    const docType = (
      await http()
        .post(`/api/camps/${campId}/document-types`)
        .set(owner)
        .send({ kind: 'requirement', name: 'Posudek', description: '', dueDate: null, health: true, turnusIds: [] })
        .expect(201)
    ).body as { id: string };

    // Registration on Turnus 1 with birthNumber + healthNote, invoice request + file, payment, adjustment.
    const { id: reg1Id } = await submitRegistration(app(), organisationId, campId, {
      turnusId: turnus1Id,
      children: [
        {
          firstName: 'Ema',
          lastName: 'Testovací',
          birthDate: '2016-05-04',
          birthNumber: '165504/0024',
          healthNote: 'Alergie na pyl',
        },
      ],
      invoiceRequest: { ...FAKE_INVOICE_REQUEST, amount: 2000 },
    });
    const [p1Row] = await query<{ id: string }>('SELECT id FROM participants WHERE registration_id = $1', [reg1Id]);
    const p1Id = p1Row?.id ?? '';

    // Registration on Turnus 2 to verify Turnus-scoped protected deletion never touches another Turnus!
    const { id: reg2Id } = await submitRegistration(app(), organisationId, campId, {
      turnusId: turnus2Id,
      children: [{ firstName: 'Jan', lastName: 'Druhý', birthDate: '2016-08-10' }],
    });
    const [p2Row] = await query<{ id: string }>('SELECT id FROM participants WHERE registration_id = $1', [reg2Id]);
    const p2Id = p2Row?.id ?? '';

    await http()
      .post(`/api/registrations/${reg1Id}/invoice-request/files`)
      .set(owner)
      .attach('file', PDF, 'faktura-2027.pdf')
      .expect(201);
    const [invoiceFileRow] = await query<{ file_id: string }>(
      'SELECT f.file_id FROM invoice_files f JOIN invoice_requests r ON r.id = f.invoice_request_id WHERE r.registration_id = $1',
      [reg1Id],
    );
    const invoiceFileId = invoiceFileRow?.file_id ?? '';
    await http()
      .post(`/api/registrations/${reg1Id}/payments`)
      .set(owner)
      .send({ kind: 'payment', amount: 3000, paidOn: '2027-05-15', note: 'Převod' })
      .expect(201);
    await http()
      .post(`/api/registrations/${reg1Id}/price-adjustments`)
      .set(owner)
      .send({ amount: -200, note: 'Úprava' })
      .expect(201);

    // Guardian signs & withdraws Consent on Turnus 1, signs Consent on Turnus 2, uploads Document, fills Health record + attachment.
    const guardian = (await createGuardianSession(app(), organisationId, 'jana.testovaci@example.com')).headers;
    await http()
      .post(`/api/portal/registrations/${reg1Id}/participants/${p1Id}/consents/${consent.id}/signatures`)
      .set(guardian)
      .send({
        consentVersionId: consent.versions[0]?.id,
        answers: { [RULES_ITEM]: true },
        signerName: 'Jana Testovací',
        signerPlace: 'Testov',
      })
      .expect(201);
    await http()
      .post(`/api/portal/registrations/${reg1Id}/participants/${p1Id}/consents/${consent.id}/withdrawal`)
      .set(guardian)
      .expect(201);
    await http()
      .post(`/api/portal/registrations/${reg2Id}/participants/${p2Id}/consents/${consent.id}/signatures`)
      .set(guardian)
      .send({
        consentVersionId: consent.versions[0]?.id,
        answers: { [RULES_ITEM]: true },
        signerName: 'Jana Testovací',
        signerPlace: 'Testov',
      })
      .expect(201);

    const uploadedDoc = (
      await http()
        .post(`/api/portal/registrations/${reg1Id}/participants/${p1Id}/documents/${docType.id}`)
        .set(guardian)
        .attach('file', PDF, 'posudek.pdf')
        .expect(201)
    ).body as GuardianDocuments;
    const uploadId = uploadedDoc.participants[0]?.uploads[docType.id]?.[0]?.id ?? '';
    await http().post(`/api/document-uploads/${uploadId}/approve`).set(owner).expect(201);
    await http()
      .post(`/api/registrations/${reg1Id}/participants/${p1Id}/internal-documents`)
      .set(owner)
      .attach('file', PDF, 'interni-poznamka.pdf')
      .expect(201);

    await http()
      .put(`/api/portal/registrations/${reg1Id}/participants/${p1Id}/health-record`)
      .set(guardian)
      .send({ version: 0, answers: {}, medications: [] })
      .expect(200);
    await http()
      .post(`/api/portal/registrations/${reg1Id}/participants/${p1Id}/health-record/attachments`)
      .set(guardian)
      .attach('file', PDF, 'lekarska-zprava.pdf')
      .expect(201);

    // Add Camp health log entries (incident + revision + tick) on BOTH Turnus 1 and Turnus 2.
    clock().set(new Date('2027-07-05T10:00:00Z'));
    const ownerCamp = { ...owner, ...(await signIn(app(), ownerAdmin.id)) };
    const inc1 = (
      await http()
        .post(`/api/turnusy/${turnus1Id}/health-incidents`)
        .set(ownerCamp)
        .send({
          participantId: p1Id,
          occurredAt: '2027-07-05T09:30:00Z',
          description: 'Odřené koleno',
          procedure: 'Vyčištěno a zalepeno',
          signature: 'MUDr. Test',
          visibleToGuardians: false,
          guardianDescription: null,
          notifyGuardians: false,
        })
        .expect(201)
    ).body as { id: string };
    await http()
      .patch(`/api/health-incidents/${inc1.id}`)
      .set(ownerCamp)
      .send({
        occurredAt: '2027-07-05T09:35:00Z',
        description: 'Odřené pravé koleno',
        procedure: 'Dezinfekce a náplast',
        signature: 'MUDr. Test',
        visibleToGuardians: false,
        guardianDescription: null,
        notifyGuardians: false,
      })
      .expect(200);
    await http()
      .post(`/api/turnusy/${turnus1Id}/ticks`)
      .set(ownerCamp)
      .send({
        participantId: p1Id,
        side: 'front',
        xPct: 40,
        yPct: 60,
        removalStatus: 'removed_whole',
        foundAt: '2027-07-05T10:00:00Z',
        note: 'Bez zarudnutí',
      })
      .expect(201);
    await http()
      .post(`/api/turnusy/${turnus2Id}/health-incidents`)
      .set(ownerCamp)
      .send({
        participantId: p2Id,
        occurredAt: '2027-08-02T09:30:00Z',
        description: 'Bolest hlavy',
        procedure: 'Odpočinek',
        signature: 'MUDr. Test',
        visibleToGuardians: false,
        guardianDescription: null,
        notifyGuardians: false,
      })
      .expect(201);
    await http()
      .post(`/api/turnusy/${turnus2Id}/ticks`)
      .set(ownerCamp)
      .send({
        participantId: p2Id,
        side: 'back',
        xPct: 50,
        yPct: 50,
        removalStatus: 'removed_whole',
        foundAt: '2027-08-02T10:00:00Z',
        note: 'OK',
      })
      .expect(201);

    await jobs().drain();

    // Advance past 6 months after Turnus 1: 2028-01-15.
    clock().set(new Date('2028-01-15T10:00:00Z'));
    const ownerSixMonths = { ...owner, ...(await signIn(app(), ownerAdmin.id)) };

    const preview = (await http().get(`/api/turnusy/${turnus1Id}/cleanup`).set(ownerSixMonths).expect(200))
      .body as TurnusCleanupPreview;
    expect(preview.beforeStatutoryDeadline).toBe(false);
    expect(preview.counts).toEqual({
      camp_letters: 0,
      vedouci_vypis_scans: 0,
      health_records: 1,
      registration_health_note: 1,
      guardian_uploads: 1,
      internal_documents: 1,
      prihlasky: 1,
      birth_numbers: 1,
      camp_health_log: 2,
      signed_consents: 1,
    });

    // Run 1: strip registration_health_note alone and verify birthNumber stays resealed intact.
    const afterHealthNote = (
      await http()
        .post(`/api/turnusy/${turnus1Id}/cleanup`)
        .set(ownerSixMonths)
        .send({ categories: ['registration_health_note'] })
        .expect(200)
    ).body as TurnusCleanupPreview;
    expect(afterHealthNote.counts.registration_health_note).toBe(0);
    expect(afterHealthNote.counts.birth_numbers).toBe(1);
    const detailMid = (await http().get(`/api/registrations/${reg1Id}`).set(ownerSixMonths).expect(200)).body as {
      participants: { answers: { key: string; value: unknown }[] }[];
    };
    const answersMid = detailMid.participants[0]?.answers ?? [];
    expect(answersMid.find(({ key }) => key === 'healthNote')?.value).toBeNull();
    expect(answersMid.find(({ key }) => key === 'birthNumber')?.value).toBe('165504/0024');

    // Run 2: clear all remaining statutory categories (including protected camp_health_log & signed_consents).
    const afterAll = (
      await http()
        .post(`/api/turnusy/${turnus1Id}/cleanup`)
        .set(ownerSixMonths)
        .send({
          categories: [
            'health_records',
            'guardian_uploads',
            'internal_documents',
            'prihlasky',
            'birth_numbers',
            'camp_health_log',
            'signed_consents',
          ],
        })
        .expect(200)
    ).body as TurnusCleanupPreview;
    await jobs().drain();

    expect(afterAll.counts).toEqual({
      camp_letters: 0,
      vedouci_vypis_scans: 0,
      health_records: 0,
      registration_health_note: 0,
      guardian_uploads: 0,
      internal_documents: 0,
      prihlasky: 0,
      birth_numbers: 0,
      camp_health_log: 0,
      signed_consents: 0,
    });
    expect(afterAll.history).toHaveLength(2);

    // Checklist items stay Cleared / done: true for documents, health records, and signed consents!
    const guardianSixMonths = (await createGuardianSession(app(), organisationId, 'jana.testovaci@example.com'))
      .headers;
    const checklist = (
      await http().get(`/api/portal/registrations/${reg1Id}/checklist`).set(guardianSixMonths).expect(200)
    ).body as GuardianChecklist;
    const items = checklist.participants[0]?.items ?? [];
    expect(items.find((item) => item.kind === 'document')).toMatchObject({ state: 'cleared', done: true });
    expect(items.find((item) => item.kind === 'health_record')).toMatchObject({ state: 'cleared', done: true });
    expect(items.find((item) => item.kind === 'consent')).toMatchObject({ state: 'cleared', done: true });

    const portalDocs = (
      await http().get(`/api/portal/registrations/${reg1Id}/documents`).set(guardianSixMonths).expect(200)
    ).body as GuardianDocuments;
    expect(portalDocs.participants[0]?.uploads[docType.id]?.[0]).toMatchObject({ status: 'cleared', file: null });

    const adminDocs = (await http().get(`/api/registrations/${reg1Id}/documents`).set(ownerSixMonths).expect(200))
      .body as RegistrationDocuments;
    expect(adminDocs.participants[0]?.uploads[docType.id]?.[0]).toMatchObject({ status: 'cleared', hasFile: false });

    const healthList = (await http().get(`/api/turnusy/${turnus1Id}/health-records`).set(ownerSixMonths).expect(200))
      .body as { participants: { healthDocuments: { status: string; onPaper: boolean }[] }[] };
    expect(healthList.participants[0]?.healthDocuments[0]).toMatchObject({ status: 'cleared', onPaper: false });

    // Cleared uploads cannot be reviewed or returned again.
    await http()
      .post(`/api/document-uploads/${uploadId}/return`)
      .set(ownerSixMonths)
      .send({ note: 'Pokus' })
      .expect(409);

    // Turnus 1 protected tables are empty while Turnus 2's Consent signature, Health incident and Tick survive!
    expect(await query('SELECT id FROM health_incidents WHERE turnus_id = $1', [turnus1Id])).toEqual([]);
    expect(await query('SELECT id FROM participant_ticks WHERE turnus_id = $1', [turnus1Id])).toEqual([]);
    expect(await query('SELECT id FROM consent_signatures WHERE participant_id = $1', [p1Id])).toEqual([]);
    expect(await query('SELECT id FROM consent_withdrawals')).toEqual([]);
    expect(await query('SELECT id FROM health_incidents WHERE turnus_id = $1', [turnus2Id])).toHaveLength(1);
    expect(await query('SELECT id FROM participant_ticks WHERE turnus_id = $1', [turnus2Id])).toHaveLength(1);
    expect(await query('SELECT id FROM consent_signatures WHERE participant_id = $1', [p2Id])).toHaveLength(1);

    // Consent sign & withdraw audit entries for Turnus 1 are scrubbed, while Turnus 2's remain intact!
    const t1ConsentAudits = await query<{
      action: string;
      changes: unknown;
      ip_address: string | null;
      actor_identity: string | null;
    }>(
      "SELECT action, changes, ip_address, actor_identity FROM audit_entries WHERE target_id = $1 AND action IN ('consent.sign', 'consent.withdraw')",
      [p1Id],
    );
    expect(t1ConsentAudits).toHaveLength(2);
    for (const entry of t1ConsentAudits) {
      expect(entry.changes).toBeNull();
      expect(entry.ip_address).toBeNull();
      expect(entry.actor_identity).toBeNull();
    }
    const [t2ConsentAudit] = await query<{ changes: unknown }>(
      "SELECT changes FROM audit_entries WHERE target_id = $1 AND action = 'consent.sign'",
      [p2Id],
    );
    expect(t2ConsentAudit?.changes).not.toBeNull();

    // Only invoice file + Turnus 2 files (Přihláška & signed Consent PDF) remain in object storage!
    const [p2Files] = await query<{ prihlaska_file_id: string }>(
      'SELECT prihlaska_file_id FROM participants WHERE id = $1',
      [p2Id],
    );
    const [c2Files] = await query<{ file_id: string }>(
      'SELECT file_id FROM consent_signatures WHERE participant_id = $1',
      [p2Id],
    );
    expect([...files().objects.keys()].sort()).toEqual(
      [
        `${organisationId}/${invoiceFileId}`,
        `${organisationId}/${p2Files?.prihlaska_file_id ?? ''}`,
        `${organisationId}/${c2Files?.file_id ?? ''}`,
      ].sort(),
    );

    // Accounting data & Participant names remain untouched.
    expect(
      await query(
        'SELECT f.id FROM invoice_files f JOIN invoice_requests r ON r.id = f.invoice_request_id WHERE r.registration_id = $1',
        [reg1Id],
      ),
    ).toHaveLength(1);
    expect(await query('SELECT amount FROM payments WHERE registration_id = $1', [reg1Id])).toEqual([{ amount: 3000 }]);
    expect(await query('SELECT amount FROM price_adjustments WHERE registration_id = $1', [reg1Id])).toEqual([
      { amount: -200 },
    ]);
    expect((await query('SELECT id FROM price_lines WHERE registration_id = $1', [reg1Id])).length).toBeGreaterThan(0);
    const [keptParticipant] = await query<{
      first_name: string;
      last_name: string;
      encrypted_answers: Buffer | null;
      prihlaska_file_id: string | null;
    }>('SELECT first_name, last_name, encrypted_answers, prihlaska_file_id FROM participants WHERE id = $1', [p1Id]);
    expect(keptParticipant).toEqual({
      first_name: 'Ema',
      last_name: 'Testovací',
      encrypted_answers: null,
      prihlaska_file_id: null,
    });

    // Every cleanup run was audited with categories and zero personal data.
    const cleanupAudits = await query<{ action: string; target_id: string; changes: Record<string, unknown> }>(
      "SELECT action, target_id, changes FROM audit_entries WHERE action = 'turnus.cleanup' ORDER BY id",
    );
    expect(cleanupAudits).toHaveLength(2);
    expect(cleanupAudits[0]?.target_id).toBe(turnus1Id);
    expect(cleanupAudits[0]?.changes).toEqual({
      categories: { old: null, new: ['registration_health_note'] },
    });
    expect(JSON.stringify(cleanupAudits)).not.toContain('Alergie');
    expect(JSON.stringify(cleanupAudits)).not.toContain('165504');
  });

  it('scopes cleanup_turnus_protected to app.organisation_id and keeps turnus_cleanups append-only under campie_app', async () => {
    clock().set(new Date('2027-07-16T10:00:00Z'));
    const orgA = await createOrganisation(app());
    const orgB = await createOrganisation(app());
    const ownerA = (await createAdmin(app(), { memberOf: [orgA], owner: true })).headers(orgA);
    const campId = await createCamp(app(), orgA, 'Tábor A', 'tabor-a');
    const turnusId = await createTurnus(ownerA, campId, {
      name: '1. turnus',
      startDate: '2027-07-04',
      endDate: '2027-07-15',
    });

    // Record one cleanup run so turnus_cleanups has a row to test REVOKE UPDATE/DELETE.
    await http()
      .post(`/api/turnusy/${turnusId}/cleanup`)
      .set(ownerA)
      .send({ categories: ['camp_letters'] })
      .expect(200);

    await withClient(database().appUrl, async (client) => {
      // Without app.organisation_id set, cleanup_turnus_protected refuses to run.
      await expect(
        client.query(`SELECT cleanup_turnus_protected($1::uuid, ARRAY['camp_health_log']::text[])`, [turnusId]),
      ).rejects.toThrow(/needs a current Organisation/);

      // Under Org B's context, Org A's Turnus id is rejected.
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.organisation_id', $1, true)`, [orgB]);
      await expect(
        client.query(`SELECT cleanup_turnus_protected($1::uuid, ARRAY['camp_health_log']::text[])`, [turnusId]),
      ).rejects.toThrow(/found no such Turnus/);
      await client.query('ROLLBACK');

      // Under Org A's context, campie_app cannot UPDATE or DELETE turnus_cleanups (append-only).
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.organisation_id', $1, true)`, [orgA]);
      await expect(client.query('DELETE FROM turnus_cleanups WHERE turnus_id = $1', [turnusId])).rejects.toThrow(
        /permission denied/,
      );
      await client.query('ROLLBACK');
    });
  });

  it('sends the 6-month reminder email once to all Owners at 6 months when statutory data remains, and skips early, cleaned or suspended cases', async () => {
    clock().set(new Date('2027-05-15T10:00:00Z'));
    const orgActive = await createOrganisation(app());
    const orgSuspended = await createOrganisation(app());

    const owner1 = await createAdmin(app(), { memberOf: [orgActive], owner: true });
    const owner2 = await createAdmin(app(), { memberOf: [orgActive], owner: true });
    await createAdmin(app(), {
      memberOf: [orgActive],
      owner: false,
      permissions: { registrations: 'write', campSettings: 'write', health: 'write' },
    });
    const suspendedOwner = await createAdmin(app(), { memberOf: [orgSuspended], owner: true });

    const campActive = await createCamp(app(), orgActive, 'Tábor Aktivní', 'tabor-aktivni');
    const campSuspended = await createCamp(app(), orgSuspended, 'Tábor Pozastavený', 'tabor-pozastaveny');

    const dirtyTurnusId = await createTurnus(owner1.headers(orgActive), campActive, {
      name: 'Turnus k vyčištění',
      startDate: '2027-07-04',
      endDate: '2027-07-15',
    });
    await submitRegistration(app(), orgActive, campActive, { turnusId: dirtyTurnusId });

    const cleanTurnusId = await createTurnus(owner1.headers(orgActive), campActive, {
      name: 'Již vyčištěný turnus',
      startDate: '2027-07-04',
      endDate: '2027-07-15',
    });
    await submitRegistration(app(), orgActive, campActive, { turnusId: cleanTurnusId });

    const suspendedTurnusId = await createTurnus(suspendedOwner.headers(orgSuspended), campSuspended, {
      name: 'Pozastavený turnus',
      startDate: '2027-07-04',
      endDate: '2027-07-15',
    });
    await submitRegistration(app(), orgSuspended, campSuspended, { turnusId: suspendedTurnusId });

    await jobs().drain();

    // Advance past Turnus end and clean `cleanTurnusId` of its Přihláška before the 6-month mark.
    clock().set(new Date('2027-07-16T10:00:00Z'));
    const owner1Post = { ...owner1.headers(orgActive), ...(await signIn(app(), owner1.id)) };
    await http()
      .post(`/api/turnusy/${cleanTurnusId}/cleanup`)
      .set(owner1Post)
      .send({ categories: ['prihlasky'] })
      .expect(200);
    await jobs().drain();

    // Suspend the second Organisation directly in DB.
    await query("UPDATE organisations SET status = 'suspended' WHERE id = $1", [orgSuspended]);
    mail().sent.length = 0;

    // At 3 months: nothing sent.
    clock().set(new Date('2027-10-15T10:00:00Z'));
    await runHousekeeping();
    expect(mail().sent).toHaveLength(0);

    // At 5 months: nothing sent.
    clock().set(new Date('2027-12-15T10:00:00Z'));
    await runHousekeeping();
    expect(mail().sent).toHaveLength(0);

    // 1 minute before Prague midnight on 2028-01-15 (CET = UTC+1): nothing sent.
    clock().set(new Date('2028-01-14T22:59:00Z'));
    await runHousekeeping();
    expect(mail().sent).toHaveLength(0);

    // Exactly at Prague midnight on 2028-01-15: sends once to both Owners of orgActive for dirtyTurnusId only!
    clock().set(new Date('2028-01-14T23:00:00Z'));
    await runHousekeeping();
    expect(mail().sent).toHaveLength(2);
    expect(
      mail()
        .sent.map((entry) => entry.to)
        .flat()
        .sort(),
    ).toEqual([owner1.email, owner2.email].sort());
    expect(mail().sent[0]?.subject).toContain('Turnus k vyčištění');
    expect(mail().sent[0]?.html).toContain(`/tabory?tabor=${campActive}&amp;sekce=turnusy`);

    // Running housekeeping again sends nothing more.
    clock().set(new Date('2028-01-16T10:00:00Z'));
    await runHousekeeping();
    expect(mail().sent).toHaveLength(2);

    // Already-cleaned Turnus is stamped so housekeeping won't re-scan it; suspended Turnus stays unstamped.
    const [cleanRow] = await query<{ cleanup_reminder_sent_at: Date | null }>(
      'SELECT cleanup_reminder_sent_at FROM turnusy WHERE id = $1',
      [cleanTurnusId],
    );
    expect(cleanRow?.cleanup_reminder_sent_at).not.toBeNull();
    const [suspendedRow] = await query<{ cleanup_reminder_sent_at: Date | null }>(
      'SELECT cleanup_reminder_sent_at FROM turnusy WHERE id = $1',
      [suspendedTurnusId],
    );
    expect(suspendedRow?.cleanup_reminder_sent_at).toBeNull();
  });
});
