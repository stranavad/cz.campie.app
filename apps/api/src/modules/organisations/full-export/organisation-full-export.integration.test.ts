import { randomUUID } from 'node:crypto';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';

import { organisationFullExportSchema, type OrganisationFullExport } from '@repo/schema/organisations';
import { ACCESS_HEADERS } from '@repo/schema/shared';

import { UnitOfWork } from '../../../core/database/unit-of-work.ts';
import { EncryptionService } from '../../../core/encryption/encryption.service.ts';
import { FileService } from '../../../core/files/file.service.ts';
import { totpCode } from '../../../core/totp/totp.ts';
import {
  campLetters,
  consents,
  consentSignatures,
  consentVersions,
  documentTypes,
  documentUploads,
  healthIncidentRevisions,
  healthIncidents,
  healthRecordAttachments,
  healthRecords,
  internalDocuments,
  invoiceFiles,
  participantTicks,
  vedouciDocuments,
} from '../../../db/schema.ts';
import { HealthFormRepository } from '../../../repositories/health/health-form/health-form.repository.ts';
import { sealHealthIncidentPayload } from '../../../repositories/health/health-log/health-log-payload.helper.ts';
import { OddilRepository } from '../../../repositories/oddily/oddil/oddil.repository.ts';
import { InvoiceRequestRepository } from '../../../repositories/registrations/invoice-request/invoice-request.repository.ts';
import { PaymentRepository } from '../../../repositories/registrations/payment/payment.repository.ts';
import { RegistrationRepository } from '../../../repositories/registrations/registration/registration.repository.ts';
import { VedouciRepository } from '../../../repositories/vedouci/vedouci/vedouci.repository.ts';
import {
  createAdmin,
  createCamp,
  createOrganisation,
  FAKE_INVOICE_REQUEST,
  mainHost,
  offerInvoiceRequests,
  OPEN_TURNUS,
  submitRegistration,
} from '../../../testing/fixtures.ts';
import { createOperator } from '../../../testing/operator.ts';
import { withClient } from '../../../testing/services/postgres.ts';
import { useTestApp } from '../../../testing/test-app.ts';
import { sealCampLetterPayload } from '../../camp-letters/camp-letter-crypto.ts';
import { RegistrationFormService } from '../../camps/registration-form/services/registration-form.service.ts';
import { TurnusService } from '../../camps/turnus/services/turnus.service.ts';
import { HealthFormService } from '../../health/health-form/services/health-form.service.ts';
import { housekeepingJob } from '../../housekeeping/housekeeping.jobs.ts';

const PDF = (marker: string) => Buffer.from(`%PDF-1.7\n% ${marker}\n%%EOF\n`);
const JPEG = (marker: string) => Buffer.concat([Buffer.from('ffd8ffe0', 'hex'), Buffer.from(marker)]);

const OWNER_PASSWORD = 'SilneHesloProTest123!';
const HOUR_MS = 60 * 60 * 1000;

function decodeBase32(encoded: string): Buffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0;
  let value = 0;
  const output: number[] = [];

  for (const char of encoded.toUpperCase()) {
    const idx = alphabet.indexOf(char);

    if (idx === -1) {
      continue;
    }

    value = (value << 5) | idx;
    bits += 5;

    if (bits >= 8) {
      output.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }

  return Buffer.from(output);
}

async function readSheetRows(zip: JSZip, path: string, sheetName?: string): Promise<string[][]> {
  const entry = zip.file(path);
  expect(entry, `Expected ZIP entry ${path}`).not.toBeNull();
  const buf = await entry!.async('nodebuffer');
  const workbook = new ExcelJS.Workbook();

  await workbook.xlsx.load(buf as unknown as ArrayBuffer);
  const sheet = sheetName === undefined ? workbook.worksheets[0] : workbook.getWorksheet(sheetName);
  expect(sheet, `Expected worksheet ${sheetName ?? 'first'} in ${path}`).toBeDefined();

  const rows: string[][] = [];

  sheet!.eachRow((row) => {
    const values = Array.isArray(row.values) ? row.values.slice(1) : [];

    rows.push(
      values.map((cell) => {
        if (cell === null || cell === undefined) {
          return '';
        }

        return typeof cell === 'object' ? JSON.stringify(cell) : String(cell);
      }),
    );
  });

  return rows;
}

describe('organisation full export', () => {
  const testApp = useTestApp();
  const { app, http, clock, mail, files, jobs, database, expectIsolated, expectPermission } = testApp;

  it('refuses non-Owner admins with 403 and rejects wrong step-up password without starting any job or email', async () => {
    const organisationId = await createOrganisation(app());
    const owner = await createAdmin(app(), { memberOf: [organisationId], owner: true, password: OWNER_PASSWORD });
    const headers = owner.headers(organisationId);

    // Non-Owner admin (even with write everywhere) receives 403 permission_denied.
    await expectPermission(['owner'], organisationId, (memberHeaders) =>
      http().get('/api/organisation/full-export').set(memberHeaders),
    );
    const nonOwner = await createAdmin(app(), {
      memberOf: [organisationId],
      owner: false,
      password: OWNER_PASSWORD,
      permissions: {
        registrations: 'write',
        campSettings: 'write',
        health: 'write',
        oddily: 'write',
        vedouci: 'write',
      },
    });
    const forbiddenStart = await http()
      .post('/api/organisation/full-export')
      .set(nonOwner.headers(organisationId))
      .send({ password: OWNER_PASSWORD });
    expect(forbiddenStart.status).toBe(403);
    expect(forbiddenStart.body).toMatchObject({ code: 'permission_denied' });

    // Owner with wrong password receives 403 step_up_invalid and nothing is queued or created.
    const wrongPassword = await http()
      .post('/api/organisation/full-export')
      .set(headers)
      .send({ password: 'SpatneHeslo999!' });

    expect(wrongPassword.status).toBe(403);
    expect(wrongPassword.body).toMatchObject({ code: 'step_up_invalid' });

    // Owner without TOTP sending a TOTP code instead of password receives 403 step_up_invalid.
    const wrongMode = await http().post('/api/organisation/full-export').set(headers).send({ totpCode: '123456' });

    expect(wrongMode.status).toBe(403);
    expect(wrongMode.body).toMatchObject({ code: 'step_up_invalid' });

    expect(await jobs().drain()).toEqual([]);
    expect(mail().sent).toHaveLength(0);

    const listed = await http().get('/api/organisation/full-export').set(headers);
    expect(listed.status).toBe(200);
    expect(listed.body).toEqual([]);
  });

  it('requires a fresh single-use TOTP code when the Owner has TOTP enabled', async () => {
    const organisationId = await createOrganisation(app());
    const owner = await createAdmin(app(), {
      memberOf: [organisationId],
      owner: true,
      password: OWNER_PASSWORD,
      name: { firstName: 'Eva', lastName: 'Majitelová' },
    });
    const baseHeaders = owner.headers(organisationId);

    // Enrol TOTP for this Owner and obtain a second-factor session cookie.
    const enrol = await http()
      .post('/api/account/totp')
      .set({ ...baseHeaders, host: mainHost(app()) });
    expect(enrol.status).toBe(201);
    const secret = decodeBase32((enrol.body as { secret: string }).secret);

    const confirm = await http()
      .post('/api/account/totp/confirm')
      .set({ ...baseHeaders, host: mainHost(app()) })
      .send({ code: totpCode(secret, clock().now()) });
    expect(confirm.status).toBe(200);
    const setCookieHeader = confirm.headers['set-cookie'];
    const rawCookie = Array.isArray(setCookieHeader) ? setCookieHeader[0] : setCookieHeader;
    const secondFactorCookie = (rawCookie ?? '').split(';')[0] ?? '';
    const headers = {
      ...baseHeaders,
      cookie: secondFactorCookie,
      [ACCESS_HEADERS.organisation]: organisationId,
    };

    // Advance one TOTP step (30s) so we have a fresh unused code.
    clock().advance(31_000);

    // Sending password alone when TOTP is enabled is refused with 403.
    const passwordOnly = await http()
      .post('/api/organisation/full-export')
      .set(headers)
      .send({ password: OWNER_PASSWORD });
    expect(passwordOnly.status).toBe(403);
    expect(passwordOnly.body).toMatchObject({ code: 'step_up_invalid' });

    // Sending wrong TOTP code is refused with 403 and starts no job.
    const wrongCode = await http().post('/api/organisation/full-export').set(headers).send({ totpCode: '000000' });
    expect(wrongCode.status).toBe(403);
    expect(wrongCode.body).toMatchObject({ code: 'step_up_invalid' });
    expect(await jobs().drain()).toEqual([]);

    // Valid fresh TOTP code succeeds.
    const freshCode = totpCode(secret, clock().now());
    const ok = await http().post('/api/organisation/full-export').set(headers).send({ totpCode: freshCode });
    expect(ok.status).toBe(201);

    // Reusing the exact same TOTP code in the same time step is refused with 403.
    const replayed = await http().post('/api/organisation/full-export').set(headers).send({ totpCode: freshCode });
    expect(replayed.status).toBe(403);
    expect(replayed.body).toMatchObject({ code: 'step_up_invalid' });
  });

  it('emails every Owner on the auth stream, audits, builds an encrypted ZIP across all modules, enforces 1h expiry and deletes ciphertext on housekeeping', async () => {
    const organisationId = await createOrganisation(app(), {
      subdomain: 'lesni-spolek',
      displayName: 'Lesní spolek',
    });
    const ownerA = await createAdmin(app(), {
      memberOf: [organisationId],
      owner: true,
      password: OWNER_PASSWORD,
      name: { firstName: 'Karel', lastName: 'Vlastník' },
    });
    const ownerB = await createAdmin(app(), {
      memberOf: [organisationId],
      owner: true,
      password: OWNER_PASSWORD,
      name: { firstName: 'Marie', lastName: 'Druhá' },
    });
    const campId = await createCamp(app(), organisationId, 'Letní tábor Smrk', 'letni-tabor-smrk');
    await offerInvoiceRequests(app(), organisationId, campId, true);

    // Configure registration form (birthNumber + healthNote + custom field), health form, Turnus, Oddíl.
    const { turnusId, customFieldId } = await app()
      .get(UnitOfWork)
      .run(organisationId, async () => {
        const system = { kind: 'system' } as const;
        const turnus = await app()
          .get(TurnusService)
          .create(system, campId, {
            ...OPEN_TURNUS,
            name: 'Červencový turnus',
          });

        const form = await app().get(RegistrationFormService).get(campId);
        const fieldId = randomUUID();

        await app()
          .get(RegistrationFormService)
          .saveDraft(system, campId, {
            definition: {
              standard: form.draft.standard.map((item) =>
                item.key === 'birthNumber' || item.key === 'healthNote' ? { ...item, state: 'optional' } : item,
              ),
              custom: [
                {
                  id: fieldId,
                  type: 'short_text',
                  label: 'Poznámka k ubytování',
                  hint: null,
                  required: false,
                  scope: 'participant',
                  health: false,
                },
              ],
            },
            declarations: form.declarations.map(({ id, text, mandatory, url, file }) => ({
              id,
              text,
              mandatory,
              url,
              fileId: file?.id ?? null,
            })),
            maxParticipants: form.maxParticipants,
          });
        await app().get(RegistrationFormService).publish(system, campId);

        await app().get(HealthFormService).publish(system, campId);

        return { turnusId: turnus.id, customFieldId: fieldId };
      });

    // Submit Registration with encrypted birthNumber, healthNote, custom answer and Invoice request.
    const submitted = await submitRegistration(app(), organisationId, campId, {
      turnusId,
      invoiceRequest: FAKE_INVOICE_REQUEST,
      children: [
        {
          firstName: 'Adam',
          lastName: 'Dvořák',
          birthDate: '2016-05-01',
          birthNumber: '160501/0011',
          healthNote: 'Alergie na ořechy',
          [customFieldId]: 'Horní palanda',
        },
      ],
    });

    // Seed Oddíl, Payment, Invoice file, Přihláška, Consent PDF, Guardian upload, Internal doc,
    // Health record + attachment, Health log (2 revisions + Tick), Camp letter + photo, and Vedoucí + docs + výpis.
    await app()
      .get(UnitOfWork)
      .run(organisationId, async () => {
        const now = clock().now();
        const db = app().get(UnitOfWork).db;
        const cipher = await app().get(EncryptionService).cipher();
        const fileService = app().get(FileService);
        const regRepo = app().get(RegistrationRepository);
        const [participant] = await regRepo.listParticipants(submitted.id);

        if (participant === undefined) {
          throw new Error('Expected participant');
        }

        // Oddíl assignment
        const oddil = await app().get(OddilRepository).create({ turnusId, name: 'Lišky', position: 0, createdAt: now });
        await app().get(OddilRepository).upsertAssignment(participant.id, oddil.id, now);

        // Payment
        await app().get(PaymentRepository).create({
          registrationId: submitted.id,
          payer: 'guardian',
          source: 'manual',
          amount: 3000,
          paidOn: '2027-05-10',
          note: 'Záloha převodem',
          recordedAt: now,
        });

        // Invoice file
        const invoice = await app().get(InvoiceRequestRepository).getByRegistration(submitted.id);
        const invoicePdfId = await fileService.store({ name: 'faktura-2027.pdf', bytes: PDF('INVOICE_MARKER') });
        await db.insert(invoiceFiles).values({
          organisationId,
          invoiceRequestId: invoice!.id,
          fileId: invoicePdfId,
          uploadedByAdminId: ownerA.id,
          uploadedAt: now,
        });

        // Přihláška PDF
        const prihlaskaId = await fileService.store({ name: 'prihlaska.pdf', bytes: PDF('PRIHLASKA_MARKER') });
        await regRepo.setPrihlaska(participant.id, prihlaskaId);

        // Signed Consent PDF
        const [consentRow] = await db.insert(consents).values({ organisationId, campId, createdAt: now }).returning();
        const [consentVer] = await db
          .insert(consentVersions)
          .values({
            organisationId,
            consentId: consentRow.id,
            version: 1,
            title: 'GDPR souhlas',
            introduction: 'Text',
            items: [],
            withdrawable: true,
            publishedAt: now,
          })
          .returning();
        const consentPdfId = await fileService.store({ name: 'souhlas-gdpr.pdf', bytes: PDF('CONSENT_MARKER') });
        await db.insert(consentSignatures).values({
          organisationId,
          participantId: participant.id,
          consentId: consentRow.id,
          consentVersionId: consentVer.id,
          answers: {},
          signerName: 'Jana Testovací',
          signerPlace: 'Praha',
          signerEmail: 'jana.testovaci@example.com',
          ipAddress: '203.0.113.7',
          userAgent: 'TestBrowser',
          signedAt: now,
          fileId: consentPdfId,
        });

        // Guardian upload + Internal document
        const [docType] = await db
          .insert(documentTypes)
          .values({
            organisationId,
            campId,
            kind: 'requirement',
            name: 'Posudek',
            description: 'Lékařský posudek',
            createdAt: now,
          })
          .returning();
        const uploadPdfId = await fileService.store({ name: 'posudek.pdf', bytes: PDF('GUARDIAN_UPLOAD_MARKER') });
        await db.insert(documentUploads).values({
          organisationId,
          participantId: participant.id,
          documentTypeId: docType.id,
          fileId: uploadPdfId,
          status: 'approved',
          uploadedByEmail: 'jana.testovaci@example.com',
          uploadedAt: now,
        });
        const internalPdfId = await fileService.store({
          name: 'interni-poznamka.pdf',
          bytes: PDF('INTERNAL_DOC_MARKER'),
        });
        await db.insert(internalDocuments).values({
          organisationId,
          participantId: participant.id,
          fileId: internalPdfId,
          uploadedByAdminId: ownerA.id,
          uploadedAt: now,
        });

        // Health record + attachment
        const healthVersion = await app().get(HealthFormRepository).getLatestVersion(campId);
        const [healthRec] = await db
          .insert(healthRecords)
          .values({
            organisationId,
            participantId: participant.id,
            formVersionId: healthVersion!.id,
            status: 'filled',
            source: 'digital',
            version: 1,
            encryptedPayload: cipher.encrypt(
              JSON.stringify({
                answers: { cave: 'Silná alergie na včelí bodnutí' },
                medications: [{ name: 'Zyrtec', dosage: '1 tableta večer', purpose: 'Alergie', selfAdminister: false }],
              }),
            ),
            completedAt: now,
            updatedAt: now,
          })
          .returning();
        const healthAttId = await fileService.store({ name: 'lekarska-zprava.pdf', bytes: PDF('HEALTH_ATT_MARKER') });
        await db.insert(healthRecordAttachments).values({
          organisationId,
          healthRecordId: healthRec.id,
          fileId: healthAttId,
          uploadedAt: now,
          uploadedByActor: ownerA.id,
        });

        // Camp health log: 1 incident with 2 revisions + 1 Tick
        const [incident] = await db
          .insert(healthIncidents)
          .values({
            organisationId,
            turnusId,
            participantId: participant.id,
            occurredAt: now,
            visibleToGuardians: true,
            createdAt: now,
            createdByAdminId: ownerA.id,
          })
          .returning();
        await db.insert(healthIncidentRevisions).values([
          {
            organisationId,
            incidentId: incident.id,
            revisionNumber: 1,
            encryptedPayload: sealHealthIncidentPayload(cipher, {
              occurredAt: now.toISOString(),
              description: 'Odřené koleno při hře',
              procedure: 'Oplach vodou',
              signature: 'MUDr. Nováková',
              guardianDescription: 'Drobné odření kolene',
            }),
            createdAt: now,
            createdByAdminId: ownerA.id,
          },
          {
            organisationId,
            incidentId: incident.id,
            revisionNumber: 2,
            encryptedPayload: sealHealthIncidentPayload(cipher, {
              occurredAt: now.toISOString(),
              description: 'Odřené pravé koleno při hře v lese',
              procedure: 'Dezinfekce Betadine a náplast',
              signature: 'MUDr. Nováková',
              guardianDescription: 'Drobné odření pravého kolene, ošetřeno',
            }),
            createdAt: now,
            createdByAdminId: ownerA.id,
          },
        ]);
        await db.insert(participantTicks).values({
          organisationId,
          turnusId,
          participantId: participant.id,
          sequenceNumber: 1,
          side: 'back',
          xPct: 45.5,
          yPct: 30.2,
          removalStatus: 'removed_whole',
          foundAt: now,
          encryptedNote: cipher.encrypt('Vytaženo pinzetou, bez zarudnutí'),
          foundByAdminId: ownerA.id,
          createdAt: now,
        });

        // Camp letter + back photo
        const letterPhotoId = await fileService.store({
          name: 'rodinna-fotka.jpg',
          bytes: JPEG('LETTER_PHOTO_MARKER'),
        });
        await db.insert(campLetters).values({
          organisationId,
          turnusId,
          participantId: participant.id,
          targetDeliveryDate: '2027-07-06',
          status: 'pending',
          writerKind: 'guardian',
          writerEmail: 'jana.testovaci@example.com',
          encryptedPayload: sealCampLetterPayload(cipher, {
            recipientTitle: 'Milý Adame',
            body: 'Moc tě zdravíme z domova, užij si tábor!',
            senderName: 'Máma a táta',
          }),
          photoFileId: letterPhotoId,
          createdAt: now,
          updatedAt: now,
        });

        // Vedoucí + encrypted birth number + výpis scan + Leader document
        const vedouciRepo = app().get(VedouciRepository);
        const leader = await vedouciRepo.create(
          campId,
          {
            firstName: 'Tomáš',
            lastName: 'Vedoucí',
            role: 'Hlavní vedoucí',
            birthDate: '1995-03-15',
            encryptedBirthNumber: cipher.encrypt('950315/1234'),
            address: 'Táborová 5, Brno',
            email: 'tomas.vedouci@example.com',
            phone: '+420 777 888 999',
            bankAccount: '123456789/0100',
          },
          now,
        );
        await vedouciRepo.addTurnusAssignments(leader.id, [turnusId]);
        const vypisScanId = await fileService.store({ name: 'vypis-rt.pdf', bytes: PDF('VYPIS_SCAN_MARKER') });
        await vedouciRepo.updateVypis(leader.id, turnusId, {
          vypisStatus: 'verified',
          vypisIssueDate: '2027-06-01',
          vypisCheckedAt: now,
          vypisCheckedByAdminId: ownerA.id,
        });
        await vedouciRepo.setVypisFile(leader.id, turnusId, vypisScanId);

        const leaderDocId = await fileService.store({ name: 'certifikat.pdf', bytes: PDF('LEADER_DOC_MARKER') });
        await db.insert(vedouciDocuments).values({
          organisationId,
          vedouciId: leader.id,
          name: 'Osvědčení hlavního vedoucího',
          fileId: leaderDocId,
          createdAt: now,
        });
      });

    // Drain any background jobs from setup and clear captured emails.
    await jobs().drain();
    mail().sent.length = 0;

    // Request full export with valid step-up password.
    const startResponse = await http()
      .post('/api/organisation/full-export')
      .set(ownerA.headers(organisationId))
      .send({ password: OWNER_PASSWORD });

    expect(startResponse.status).toBe(201);
    const started = organisationFullExportSchema.parse(startResponse.body);
    expect(started.status).toBe('pending');
    expect(started.file).toBeNull();

    // Audit entry recorded immediately inside the request UoW.
    const auditRows = await withClient(database().ownerUrl, async (client) => {
      const result = await client.query<{
        action: string;
        target_type: string;
        target_id: string;
        actor_identity: string;
        changes: Record<string, { old: unknown; new: unknown }>;
      }>(
        `SELECT action, target_type, target_id, actor_identity, changes
         FROM audit_entries
         WHERE organisation_id = $1 AND action = 'organisation.full_export.create'`,
        [organisationId],
      );

      return result.rows;
    });

    expect(auditRows).toHaveLength(1);
    expect(auditRows[0]).toMatchObject({
      action: 'organisation.full_export.create',
      target_type: 'organisation',
      target_id: organisationId,
      actor_identity: ownerA.id,
      changes: {
        kind: { old: null, new: 'full' },
      },
    });

    // Run queued jobs: alert emails to BOTH Owners + batched archive builder.
    const drained = await jobs().drain();
    expect(drained).toEqual(
      expect.arrayContaining([
        { job: 'organisations.full-export-alert', outcome: 'completed' },
        { job: 'organisations.full-export-build', outcome: 'completed' },
      ]),
    );

    // Every Owner received the security alert email on the 'auth' stream naming requester & time.
    expect(mail().sent).toHaveLength(2);
    const recipients = mail()
      .sent.flatMap((m) => m.to)
      .toSorted();
    expect(recipients).toEqual([ownerA.email, ownerB.email].toSorted());

    for (const message of mail().sent) {
      expect(message.from).toContain('prihlaseni@auth.campie.test');
      expect(message.text).toContain('Karel Vlastník');
      expect(message.text).toContain(ownerA.email);
      expect(message.text).toContain('Lesní spolek');
    }

    // Poll export: status ready, expires exactly 1 hour after completedAt.
    const pollResponse = await http()
      .get(`/api/organisation/full-export/${started.id}`)
      .set(ownerA.headers(organisationId));
    expect(pollResponse.status).toBe(200);
    const ready: OrganisationFullExport = organisationFullExportSchema.parse(pollResponse.body);
    expect(ready.status).toBe('ready');
    expect(ready.sizeBytes).toBeGreaterThan(0);
    expect(ready.completedAt).not.toBeNull();
    expect(ready.expiresAt).toBe(new Date(new Date(ready.completedAt!).getTime() + HOUR_MS).toISOString());
    expect(ready.file).not.toBeNull();

    // Stored ZIP object in FileStorage MUST be encrypted ciphertext (never plaintext ZIP or PII).
    const { rows: exportDbRows } = await withClient(database().ownerUrl, (client) =>
      client.query<{ file_id: string }>('SELECT file_id FROM organisation_full_exports WHERE id = $1', [started.id]),
    );
    const zipFileId = exportDbRows[0].file_id;
    const zipStorageKey = `${organisationId}/${zipFileId}`;
    const storedZipBytes = files().objects.get(zipStorageKey);

    expect(storedZipBytes).toBeDefined();
    expect(storedZipBytes!.subarray(0, 4).equals(Buffer.from('504b0304', 'hex'))).toBe(false);
    expect(storedZipBytes!.includes('ucastnici.xlsx')).toBe(false);
    expect(storedZipBytes!.includes('160501/0011')).toBe(false);
    expect(storedZipBytes!.includes('950315/1234')).toBe(false);
    expect(storedZipBytes!.includes('PRIHLASKA_MARKER')).toBe(false);

    // Download decrypted ZIP via signed link and verify every Excel workbook and decrypted file!
    const download = await http()
      .get(ready.file!.url)
      .buffer(true)
      .parse((response, done) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () => done(null, Buffer.concat(chunks)));
      });
    expect(download.status).toBe(200);
    expect(download.headers['content-type']).toBe('application/zip');

    const zip = await JSZip.loadAsync(download.body as Buffer);
    const entryNames = Object.keys(zip.files).toSorted();

    // All 6 top-level Excel workbooks exist.
    expect(entryNames).toEqual(
      expect.arrayContaining([
        'ucastnici.xlsx',
        'platby.xlsx',
        'zdravotni-listy.xlsx',
        'zdravotni-denik.xlsx',
        'vedouci.xlsx',
        'audit-log.xlsx',
      ]),
    );

    // Verify ucastnici.xlsx contains decrypted standard, custom, Oddíl, payment, invoice & health data.
    const ucastniciRows = await readSheetRows(zip, 'ucastnici.xlsx');
    const ucastniciFlat = ucastniciRows.map((row) => row.join(' | ')).join('\n');
    expect(ucastniciFlat).toContain('Dvořák');
    expect(ucastniciFlat).toContain('Lišky');
    expect(ucastniciFlat).toContain('160501/0011');
    expect(ucastniciFlat).toContain('Alergie na ořechy');
    expect(ucastniciFlat).toContain('Horní palanda');
    expect(ucastniciFlat).toContain('Fiktivní firma s.r.o.');
    expect(ucastniciFlat).toContain('Silná alergie na včelí bodnutí');
    expect(ucastniciFlat).toContain('Zyrtec');

    // Verify platby.xlsx (both sheets).
    const platbyRows = await readSheetRows(zip, 'platby.xlsx', 'Platby');
    expect(platbyRows.map((r) => r.join(' | ')).join('\n')).toContain('Záloha převodem');
    const fakturyRows = await readSheetRows(zip, 'platby.xlsx', 'Žádosti o fakturu');
    expect(fakturyRows.map((r) => r.join(' | ')).join('\n')).toContain('Fiktivní firma s.r.o.');

    // Verify zdravotni-listy.xlsx.
    const healthRows = await readSheetRows(zip, 'zdravotni-listy.xlsx');
    const healthFlat = healthRows.map((r) => r.join(' | ')).join('\n');
    expect(healthFlat).toContain('Silná alergie na včelí bodnutí');
    expect(healthFlat).toContain('Zyrtec');

    // Verify zdravotni-denik.xlsx (both revisions AND Tick!).
    const incidentSheet = await readSheetRows(zip, 'zdravotni-denik.xlsx', 'Události a revize');
    const incidentFlat = incidentSheet.map((r) => r.join(' | ')).join('\n');
    expect(incidentFlat).toContain('Oplach vodou');
    expect(incidentFlat).toContain('Dezinfekce Betadine a náplast');
    const tickSheet = await readSheetRows(zip, 'zdravotni-denik.xlsx', 'Klíšťata');
    expect(tickSheet.map((r) => r.join(' | ')).join('\n')).toContain('Vytaženo pinzetou, bez zarudnutí');

    // Verify vedouci.xlsx (decrypted rodné číslo + výpis verification).
    const vedouciSheet = await readSheetRows(zip, 'vedouci.xlsx');
    const vedouciFlat = vedouciSheet.map((r) => r.join(' | ')).join('\n');
    expect(vedouciFlat).toContain('Tomáš');
    expect(vedouciFlat).toContain('950315/1234');
    expect(vedouciFlat).toContain('Ověřeno');

    // Verify audit-log.xlsx.
    const auditSheet = await readSheetRows(zip, 'audit-log.xlsx');
    expect(auditSheet.map((r) => r.join(' | ')).join('\n')).toContain('organisation.full_export.create');

    // Verify decrypted files in participant & vedouci folders!
    const participantPrefix = 'tabory/letni-tabor-smrk/Cervencovy_turnus/Dvorak_Adam/';
    const readZipText = async (path: string) => (await zip.file(path)!.async('nodebuffer')).toString('utf8');

    expect(await readZipText(`${participantPrefix}prihlaska.pdf`)).toContain('PRIHLASKA_MARKER');
    expect(await readZipText(`${participantPrefix}souhlas-gdpr.pdf`)).toContain('CONSENT_MARKER');
    expect(await readZipText(`${participantPrefix}posudek.pdf`)).toContain('GUARDIAN_UPLOAD_MARKER');
    expect(await readZipText(`${participantPrefix}interni-poznamka.pdf`)).toContain('INTERNAL_DOC_MARKER');
    expect(await readZipText(`${participantPrefix}lekarska-zprava.pdf`)).toContain('HEALTH_ATT_MARKER');
    expect(await readZipText(`${participantPrefix}faktura-2027.pdf`)).toContain('INVOICE_MARKER');
    expect(await readZipText(`${participantPrefix}dopis-2027-07-06.txt`)).toContain('Moc tě zdravíme z domova');
    expect(await readZipText(`${participantPrefix}dopis-2027-07-06-foto.jpg`)).toContain('LETTER_PHOTO_MARKER');

    const vedouciPrefix = 'vedouci/letni-tabor-smrk/Vedouci_Tomas/';
    expect(await readZipText(`${vedouciPrefix}Osvedceni_hlavniho_vedouciho.pdf`)).toContain('LEADER_DOC_MARKER');
    expect(await readZipText(`${vedouciPrefix}vypis-Cervencovy_turnus.pdf`)).toContain('VYPIS_SCAN_MARKER');

    // Still downloadable 1 second before the 1-hour expiry, with the newly issued link capped at expiresAt.
    clock().advance(HOUR_MS - 1000);
    const beforeExpiry = await http()
      .get(`/api/organisation/full-export/${started.id}`)
      .set(ownerA.headers(organisationId));
    expect(beforeExpiry.status).toBe(200);
    const beforeExpiryDto = organisationFullExportSchema.parse(beforeExpiry.body);
    expect(beforeExpiryDto.status).toBe('ready');
    expect(beforeExpiryDto.file).not.toBeNull();
    expect(beforeExpiryDto.file!.expiresAt).toBe(ready.expiresAt);
    expect((await http().get(beforeExpiryDto.file!.url)).status).toBe(200);

    // Strictly past 1 hour: poll refuses download link and even the 1-second-old download link returns 404.
    clock().advance(1000);
    const afterExpiry = await http()
      .get(`/api/organisation/full-export/${started.id}`)
      .set(ownerA.headers(organisationId));
    expect(afterExpiry.status).toBe(200);
    const expiredDto = organisationFullExportSchema.parse(afterExpiry.body);
    expect(expiredDto.status).toBe('expired');
    expect(expiredDto.file).toBeNull();
    expect((await http().get(beforeExpiryDto.file!.url)).status).toBe(404);

    // Hourly housekeeping sweeps the expired export and deletes its encrypted ZIP from FileStorage.
    await jobs().due(housekeepingJob);
    await jobs().drain();

    expect(files().objects.has(zipStorageKey)).toBe(false);
    const { rows: remainingFileRows } = await withClient(database().ownerUrl, (client) =>
      client.query('SELECT id FROM files WHERE id = $1', [zipFileId]),
    );
    expect(remainingFileRows).toHaveLength(0);
  });

  it('enforces strict tenant isolation and omits empty module workbooks', async () => {
    const orgA = await createOrganisation(app(), { subdomain: 'org-a', displayName: 'Organizace A' });
    const orgB = await createOrganisation(app(), { subdomain: 'org-b', displayName: 'Organizace B' });
    const ownerA = await createAdmin(app(), { memberOf: [orgA], owner: true, password: OWNER_PASSWORD });
    const ownerB = await createAdmin(app(), { memberOf: [orgB], owner: true, password: OWNER_PASSWORD });

    const campA = await createCamp(app(), orgA, 'Tábor A', 'tabor-a');
    await submitRegistration(app(), orgA, campA, {
      children: [{ firstName: 'Alice', lastName: 'Áčková', birthDate: '2016-01-01' }],
    });
    const campB = await createCamp(app(), orgB, 'Tábor B', 'tabor-b');
    await submitRegistration(app(), orgB, campB, {
      children: [{ firstName: 'Bob', lastName: 'Béčkový', birthDate: '2016-02-02' }],
    });
    await jobs().drain();

    // Start & build Org A's full export.
    const startA = await http()
      .post('/api/organisation/full-export')
      .set(ownerA.headers(orgA))
      .send({ password: OWNER_PASSWORD });
    expect(startA.status).toBe(201);
    const exportA = organisationFullExportSchema.parse(startA.body);
    await jobs().drain();

    // Org B cannot poll Org A's export and Org B's list does not contain it.
    await expectIsolated(() => http().get(`/api/organisation/full-export/${exportA.id}`).set(ownerB.headers(orgB)));

    const listB = await http().get('/api/organisation/full-export').set(ownerB.headers(orgB));
    expect(listB.status).toBe(200);
    expect(listB.body).toEqual([]);

    // Download Org A's ZIP: contains Alice Áčková, NEVER Bob Béčkový, and omits empty workbooks.
    const pollA = await http().get(`/api/organisation/full-export/${exportA.id}`).set(ownerA.headers(orgA));
    const readyA = organisationFullExportSchema.parse(pollA.body);
    const zipRes = await http()
      .get(readyA.file!.url)
      .buffer(true)
      .parse((response, done) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () => done(null, Buffer.concat(chunks)));
      });
    const zipA = await JSZip.loadAsync(zipRes.body as Buffer);

    const ucastniciA = await readSheetRows(zipA, 'ucastnici.xlsx');
    const flatA = ucastniciA.map((r) => r.join(' | ')).join('\n');
    expect(flatA).toContain('Áčková');
    expect(flatA).not.toContain('Béčkový');

    // Empty modules are omitted cleanly.
    expect(zipA.file('audit-log.xlsx')).not.toBeNull();
    expect(zipA.file('platby.xlsx')).toBeNull();
    expect(zipA.file('zdravotni-listy.xlsx')).toBeNull();
    expect(zipA.file('zdravotni-denik.xlsx')).toBeNull();
    expect(zipA.file('vedouci.xlsx')).toBeNull();
  });

  it('refuses a Platform operator under a write support grant with 403 and blocks concurrent pending exports with 409', async () => {
    const organisationId = await createOrganisation(app());
    const owner = await createAdmin(app(), { memberOf: [organisationId], owner: true, password: OWNER_PASSWORD });
    const ownerHeaders = owner.headers(organisationId);
    const operator = await createOperator(testApp);
    const asOperator = { ...operator.headers, [ACCESS_HEADERS.organisation]: organisationId };

    // Grant full write support access across every area and enter the Organisation as Platform operator.
    const grantRes = await http()
      .post('/api/support-access')
      .set(ownerHeaders)
      .send({ hours: 2, allowWrites: true, areas: ['registrations', 'campSettings', 'health', 'oddily', 'vedouci'] });
    expect(grantRes.status).toBe(201);
    expect((await http().post('/api/support-access/enter').set(asOperator)).status).toBe(204);

    // Operator can never trigger or read an Owner-only full Organisation export.
    const opStart = await http()
      .post('/api/organisation/full-export')
      .set(asOperator)
      .send({ password: OWNER_PASSWORD });
    expect(opStart.status).toBe(403);
    expect(opStart.body).toMatchObject({ code: 'permission_denied' });

    const opList = await http().get('/api/organisation/full-export').set(asOperator);
    expect(opList.status).toBe(403);
    expect(opList.body).toMatchObject({ code: 'permission_denied' });

    // Owner starts one export; a second request while it is still pending returns 409 full_export_in_progress.
    const first = await http()
      .post('/api/organisation/full-export')
      .set(ownerHeaders)
      .send({ password: OWNER_PASSWORD });
    expect(first.status).toBe(201);

    const second = await http()
      .post('/api/organisation/full-export')
      .set(ownerHeaders)
      .send({ password: OWNER_PASSWORD });
    expect(second.status).toBe(409);
    expect(second.body).toMatchObject({ code: 'full_export_in_progress' });
  });

  it('lists missing stored objects in chybejici-soubory.txt and fails cleanly on corrupt ciphertext', async () => {
    const organisationId = await createOrganisation(app());
    const owner = await createAdmin(app(), { memberOf: [organisationId], owner: true, password: OWNER_PASSWORD });
    const headers = owner.headers(organisationId);
    const campId = await createCamp(app(), organisationId, 'Letní tábor', 'letni-tabor');
    const submitted = await submitRegistration(app(), organisationId, campId, {
      children: [{ firstName: 'Klara', lastName: 'Nová', birthDate: '2016-04-01' }],
    });

    const { missingKey, corruptKey } = await app()
      .get(UnitOfWork)
      .run(organisationId, async () => {
        const now = clock().now();
        const db = app().get(UnitOfWork).db;
        const fileService = app().get(FileService);
        const [participant] = await app().get(RegistrationRepository).listParticipants(submitted.id);
        const missingFileId = await fileService.store({ name: 'chybny.pdf', bytes: PDF('MISSING_DOC') });
        const corruptFileId = await fileService.store({ name: 'poskozeny.pdf', bytes: PDF('CORRUPT_DOC') });

        await db.insert(internalDocuments).values([
          {
            organisationId,
            participantId: participant.id,
            fileId: missingFileId,
            uploadedByAdminId: owner.id,
            uploadedAt: now,
          },
          {
            organisationId,
            participantId: participant.id,
            fileId: corruptFileId,
            uploadedByAdminId: owner.id,
            uploadedAt: now,
          },
        ]);

        return {
          missingKey: `${organisationId}/${missingFileId}`,
          corruptKey: `${organisationId}/${corruptFileId}`,
        };
      });

    await jobs().drain();

    // Case 1: Delete one stored object -> export succeeds and records it in chybejici-soubory.txt.
    files().objects.delete(missingKey);

    const startMissing = await http()
      .post('/api/organisation/full-export')
      .set(headers)
      .send({ password: OWNER_PASSWORD });
    expect(startMissing.status).toBe(201);
    const missingExport = organisationFullExportSchema.parse(startMissing.body);
    await jobs().drain();

    const readyMissing = organisationFullExportSchema.parse(
      (await http().get(`/api/organisation/full-export/${missingExport.id}`).set(headers)).body,
    );
    expect(readyMissing.status).toBe('ready');

    const zipRes = await http()
      .get(readyMissing.file!.url)
      .buffer(true)
      .parse((response, done) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () => done(null, Buffer.concat(chunks)));
      });
    const zip = await JSZip.loadAsync(zipRes.body as Buffer);
    const manifestEntry = zip.file('chybejici-soubory.txt');
    expect(manifestEntry).not.toBeNull();
    expect((await manifestEntry!.async('nodebuffer')).toString('utf8')).toContain('chybny.pdf');

    // Case 2: Flip a byte in ciphertext -> build fails cleanly (status failed, no ready archive, no crash).
    const corruptBuf = files().objects.get(corruptKey)!;
    corruptBuf.writeUInt8(corruptBuf.readUInt8(corruptBuf.length - 1) ^ 0xff, corruptBuf.length - 1);

    const startCorrupt = await http()
      .post('/api/organisation/full-export')
      .set(headers)
      .send({ password: OWNER_PASSWORD });
    expect(startCorrupt.status).toBe(201);
    const corruptExport = organisationFullExportSchema.parse(startCorrupt.body);

    const drainedCorrupt = await jobs().drain();
    expect(drainedCorrupt).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ job: 'organisations.full-export-build', outcome: 'failed' }),
        { job: 'jobs.failed', outcome: 'completed' },
      ]),
    );

    const failedPoll = organisationFullExportSchema.parse(
      (await http().get(`/api/organisation/full-export/${corruptExport.id}`).set(headers)).body,
    );
    expect(failedPoll.status).toBe('failed');
    expect(failedPoll.file).toBeNull();
  });

  it('expires an active full export on Registration erasure and still alerts Owners of a suspended Organisation', async () => {
    const organisationId = await createOrganisation(app(), { displayName: 'Pozastavený spolek' });
    const owner = await createAdmin(app(), { memberOf: [organisationId], owner: true, password: OWNER_PASSWORD });
    const headers = owner.headers(organisationId);
    const campId = await createCamp(app(), organisationId, 'Letní tábor', 'letni-tabor');
    const submitted = await submitRegistration(app(), organisationId, campId, {
      children: [{ firstName: 'Petr', lastName: 'Smazaný', birthDate: '2016-06-01' }],
    });
    await jobs().drain();

    // Build a ready full export, then erase the Registration -> export becomes expired and ZIP is deleted.
    const started = organisationFullExportSchema.parse(
      (await http().post('/api/organisation/full-export').set(headers).send({ password: OWNER_PASSWORD })).body,
    );
    await jobs().drain();

    const beforeErase = organisationFullExportSchema.parse(
      (await http().get(`/api/organisation/full-export/${started.id}`).set(headers)).body,
    );
    expect(beforeErase.status).toBe('ready');

    const { rows: beforeRows } = await withClient(database().ownerUrl, (client) =>
      client.query<{ file_id: string }>('SELECT file_id FROM organisation_full_exports WHERE id = $1', [started.id]),
    );
    const zipStorageKey = `${organisationId}/${beforeRows[0].file_id}`;
    expect(files().objects.has(zipStorageKey)).toBe(true);

    const eraseRes = await http()
      .post(`/api/registrations/${submitted.id}/erase`)
      .set(headers)
      .send({ variableSymbol: submitted.variableSymbol });
    expect(eraseRes.status).toBe(204);
    await jobs().drain();

    expect(files().objects.has(zipStorageKey)).toBe(false);
    const afterErase = organisationFullExportSchema.parse(
      (await http().get(`/api/organisation/full-export/${started.id}`).set(headers)).body,
    );
    expect(afterErase.status).toBe('expired');
    expect(afterErase.file).toBeNull();
    expect((await http().get(beforeErase.file!.url)).status).toBe(404);

    // Suspend the Organisation and request a full export -> security alert email is STILL delivered to the Owner.
    await withClient(database().ownerUrl, (client) =>
      client.query(`UPDATE organisations SET status = 'suspended' WHERE id = $1`, [organisationId]),
    );
    mail().sent.length = 0;

    const suspendedStart = await http()
      .post('/api/organisation/full-export')
      .set(headers)
      .send({ password: OWNER_PASSWORD });
    expect(suspendedStart.status).toBe(201);
    await jobs().drain();

    expect(mail().sent).toHaveLength(1);
    expect(mail().sent[0]?.to).toEqual([owner.email]);
    expect(mail().sent[0]?.from).toContain('prihlaseni@auth.campie.test');
  });
});

describe('organisation full export step-up rate limiting', () => {
  const { app, http } = useTestApp({
    env: { LOGIN_MAX_FAILURES_PER_ACCOUNT: '2', LOGIN_MAX_FAILURES_PER_IP: '10' },
  });

  it('throttles repeated wrong step-up passwords with 429 step_up_throttled', async () => {
    const organisationId = await createOrganisation(app());
    const owner = await createAdmin(app(), { memberOf: [organisationId], owner: true, password: OWNER_PASSWORD });
    const headers = owner.headers(organisationId);

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const response = await http()
        .post('/api/organisation/full-export')
        .set(headers)
        .send({ password: 'SpatneHeslo!' });
      expect(response.status).toBe(403);
      expect(response.body).toMatchObject({ code: 'step_up_invalid' });
    }

    const throttled = await http()
      .post('/api/organisation/full-export')
      .set(headers)
      .send({ password: OWNER_PASSWORD });
    expect(throttled.status).toBe(429);
    expect(throttled.body).toMatchObject({ code: 'step_up_throttled' });
  });
});
