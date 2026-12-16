import { beforeEach, describe, expect, it } from 'vitest';

import type { Permissions } from '@repo/schema/admins';
import type { FileLink } from '@repo/schema/files';
import type { OddilBoard } from '@repo/schema/oddily';
import type { VedouciDetail, VedouciDocument, VedouciRoster, VedouciTurnusAssignment } from '@repo/schema/vedouci';

import {
  createAdmin,
  createCamp,
  createOrganisation,
  OPEN_TURNUS,
  type RequestHeaders,
} from '../../../testing/fixtures.ts';
import { withClient } from '../../../testing/services/postgres.ts';
import { useTestApp } from '../../../testing/test-app.ts';

const PDF_VYPIS = Buffer.from('%PDF-1.7\n% fake vypis pro praci s detmi - Testovaci Vedouci\n%%EOF\n');
const PDF_CERT = Buffer.from('%PDF-1.7\n% fake osvedceni hlavniho vedouciho\n%%EOF\n');
const WEBP_SCAN = Buffer.concat([Buffer.from('RIFF'), Buffer.from('0000'), Buffer.from('WEBP'), Buffer.from('VP8 ')]);

const ODDILY_READ_ONLY: Permissions = {
  registrations: 'none',
  campSettings: 'none',
  health: 'none',
  oddily: 'read',
  vedouci: 'none',
};

const ODDILY_WRITE_NO_VEDOUCI: Permissions = {
  registrations: 'none',
  campSettings: 'none',
  health: 'none',
  oddily: 'write',
  vedouci: 'none',
};

const VEDOUCI_READ_ONLY: Permissions = {
  registrations: 'none',
  campSettings: 'none',
  health: 'none',
  oddily: 'none',
  vedouci: 'read',
};

describe('vedouci', () => {
  const { app, http, clock, database, files, jobs, expectIsolated, expectPermission } = useTestApp();

  let organisationId: string;
  let campId: string;
  let turnus1Id: string;
  let turnus2Id: string;
  let turnus3Id: string;
  let owner: RequestHeaders;
  let vedouciReader: RequestHeaders;
  let oddilyReader: RequestHeaders;
  let oddilyWriter: RequestHeaders;

  const query = <T>(sql: string, values: unknown[] = []) =>
    withClient(database().ownerUrl, async (client) => (await client.query(sql, values)).rows as T[]);

  beforeEach(async () => {
    clock().set(new Date('2027-05-15T10:00:00Z'));
    organisationId = await createOrganisation(app());
    campId = await createCamp(app(), organisationId, 'Letní tábor', 'letni-tabor');
    owner = (await createAdmin(app(), { memberOf: [organisationId], owner: true })).headers(organisationId);
    vedouciReader = (await createAdmin(app(), { memberOf: [organisationId], permissions: VEDOUCI_READ_ONLY })).headers(
      organisationId,
    );
    oddilyReader = (await createAdmin(app(), { memberOf: [organisationId], permissions: ODDILY_READ_ONLY })).headers(
      organisationId,
    );
    oddilyWriter = (
      await createAdmin(app(), { memberOf: [organisationId], permissions: ODDILY_WRITE_NO_VEDOUCI })
    ).headers(organisationId);

    await http()
      .patch(`/api/camps/${campId}`)
      .set(owner)
      .send({ modules: { oddily: true, vedouci: true } })
      .expect(200);

    const t1 = await http()
      .post(`/api/camps/${campId}/turnusy`)
      .set(owner)
      .send({ ...OPEN_TURNUS, name: '1. turnus', startDate: '2027-07-04', endDate: '2027-07-17' })
      .expect(201);
    turnus1Id = (t1.body as { id: string }).id;

    const t2 = await http()
      .post(`/api/camps/${campId}/turnusy`)
      .set(owner)
      .send({ ...OPEN_TURNUS, name: '2. turnus', startDate: '2027-08-01', endDate: '2027-08-14' })
      .expect(201);
    turnus2Id = (t2.body as { id: string }).id;

    const t3 = await http()
      .post(`/api/camps/${campId}/turnusy`)
      .set(owner)
      .send({ ...OPEN_TURNUS, name: 'Podzimní turnus', startDate: '2027-10-25', endDate: '2027-10-29' })
      .expect(201);
    turnus3Id = (t3.body as { id: string }).id;
  });

  it('stores encrypted rodné číslo, supports pre-1954/pre-2000 values, filters by Turnus and never leaks RČ to roster or audit', async () => {
    const secretBirthNumber = '520312/123';
    const created = (
      await http()
        .post(`/api/camps/${campId}/vedouci`)
        .set(owner)
        .send({
          firstName: 'Karel',
          lastName: 'Dvořák',
          role: 'Hlavní vedoucí',
          birthDate: '1952-03-12',
          birthNumber: secretBirthNumber,
          address: 'Lesní 14, Brno',
          email: 'karel@example.test',
          phone: '+420 777 111 222',
          bankAccount: '123456789/0100',
          turnusIds: [turnus1Id],
        })
        .expect(201)
    ).body as VedouciDetail;

    expect(created.firstName).toBe('Karel');
    expect(created.birthDate).toBe('1952-03-12');
    expect(created.birthNumber).toBe(secretBirthNumber);
    expect(created.turnusAssignments.map(({ turnusId }) => turnusId)).toEqual([turnus1Id]);

    // Stored strictly encrypted in the database.
    const dbRows = await query<{ encrypted_birth_number: Buffer }>(
      'SELECT encrypted_birth_number FROM vedouci WHERE id = $1',
      [created.id],
    );
    expect(dbRows[0]?.encrypted_birth_number).toBeInstanceOf(Buffer);
    expect(dbRows[0]?.encrypted_birth_number.includes(secretBirthNumber)).toBe(false);

    // Roster omits decrypted birthNumber and supports Turnus filtering.
    const filteredT1 = (
      await http().get(`/api/camps/${campId}/vedouci`).query({ turnusId: turnus1Id }).set(vedouciReader).expect(200)
    ).body as VedouciRoster;
    expect(filteredT1.vedouci).toHaveLength(1);
    expect(filteredT1.vedouci[0]?.hasBirthNumber).toBe(true);
    expect(JSON.stringify(filteredT1)).not.toContain(secretBirthNumber);

    const filteredT2 = (
      await http().get(`/api/camps/${campId}/vedouci`).query({ turnusId: turnus2Id }).set(vedouciReader).expect(200)
    ).body as VedouciRoster;
    expect(filteredT2.vedouci).toHaveLength(0);

    // Selected Turnus exposes hasVedouci without needing campSettings: read.
    const selected = (await http().get('/api/selected-turnus').set(vedouciReader).expect(200)).body as {
      hasVedouci: boolean;
      turnusy: { id: string; hasVedouci: boolean }[];
    };
    expect(selected.hasVedouci).toBe(true);
    expect(selected.turnusy.every(({ hasVedouci }) => hasVedouci)).toBe(true);

    // Viewing detail audits vedouci.view_birth_number.
    const detail = (await http().get(`/api/vedouci/${created.id}`).set(vedouciReader).expect(200))
      .body as VedouciDetail;
    expect(detail.birthNumber).toBe(secretBirthNumber);

    // Editing another field with full payload does NOT falsely report birthNumber as changed in audit.
    await http()
      .patch(`/api/vedouci/${created.id}`)
      .set(owner)
      .send({
        firstName: 'Karel',
        lastName: 'Dvořák',
        role: 'Zástupce hlavního vedoucího',
        birthDate: '1952-03-12',
        birthNumber: secretBirthNumber,
        address: 'Lesní 14, Brno',
        email: 'karel@example.test',
        phone: '+420 777 111 222',
        bankAccount: '123456789/0100',
      })
      .expect(200);

    // Partial PATCH omitting birthNumber and contact fields preserves them without wiping.
    const partialPatched = (
      await http().patch(`/api/vedouci/${created.id}`).set(owner).send({ role: 'Kuchař' }).expect(200)
    ).body as VedouciDetail;
    expect(partialPatched.role).toBe('Kuchař');
    expect(partialPatched.birthNumber).toBe(secretBirthNumber);
    expect(partialPatched.address).toBe('Lesní 14, Brno');
    expect(partialPatched.email).toBe('karel@example.test');
    expect(partialPatched.phone).toBe('+420 777 111 222');
    expect(partialPatched.bankAccount).toBe('123456789/0100');

    // Changing Turnus assignments never decrypts birthNumber or logs a spurious view audit.
    const updatedAssignments = (
      await http()
        .put(`/api/vedouci/${created.id}/turnusy`)
        .set(owner)
        .send({ turnusIds: [turnus1Id, turnus2Id] })
        .expect(200)
    ).body as VedouciTurnusAssignment[];
    expect(updatedAssignments).toHaveLength(2);
    expect(JSON.stringify(updatedAssignments)).not.toContain(secretBirthNumber);

    const auditRows = await query<{
      action: string;
      changes: unknown;
      encrypted_fields: string[];
    }>('SELECT action, changes, encrypted_fields FROM audit_entries WHERE target_id = $1 ORDER BY occurred_at, id', [
      created.id,
    ]);
    expect(auditRows.map(({ action }) => action)).toEqual([
      'vedouci.create',
      'vedouci.view_birth_number',
      'vedouci.update',
      'vedouci.update',
      'vedouci.view_birth_number',
      'vedouci.update_turnusy',
    ]);
    expect(auditRows[0]?.encrypted_fields).toEqual(['birthNumber']);
    expect(auditRows[1]?.encrypted_fields).toEqual(['birthNumber']);
    expect(auditRows[2]?.encrypted_fields).toEqual([]);
    expect(auditRows[3]?.encrypted_fields).toEqual([]);
    expect(auditRows[4]?.encrypted_fields).toEqual(['birthNumber']);
    expect(JSON.stringify(auditRows)).not.toContain(secretBirthNumber);

    // Hard-deleting a Vedoucí scrubs personal data from all prior audit entries while keeping the delete event.
    await http().delete(`/api/vedouci/${created.id}`).set(owner).expect(204);

    const afterDeleteAudit = await query<{
      action: string;
      changes: unknown;
      encrypted_fields: string[];
    }>('SELECT action, changes, encrypted_fields FROM audit_entries WHERE target_id = $1 ORDER BY occurred_at, id', [
      created.id,
    ]);
    expect(afterDeleteAudit.at(-1)?.action).toBe('vedouci.remove');
    expect(afterDeleteAudit.every(({ changes }) => changes === null)).toBe(true);
    expect(afterDeleteAudit.every(({ encrypted_fields }) => encrypted_fields.length === 0)).toBe(true);
    const serializedAudit = JSON.stringify(afterDeleteAudit);
    expect(serializedAudit).not.toContain('Lesní 14, Brno');
    expect(serializedAudit).not.toContain('karel@example.test');
    expect(serializedAudit).not.toContain('123456789/0100');
    expect(serializedAudit).not.toContain(secretBirthNumber);
  });

  it('tracks 2027 výpis anchored to Turnus.startDate and carries over independent scan copies', async () => {
    const person = (
      await http()
        .post(`/api/camps/${campId}/vedouci`)
        .set(owner)
        .send({
          firstName: 'Petra',
          lastName: 'Králová',
          role: 'Oddílová vedoucí',
          turnusIds: [turnus1Id, turnus2Id, turnus3Id],
        })
        .expect(201)
    ).body as VedouciDetail;

    // Verified without issueDate is rejected.
    const missingDate = await http()
      .put(`/api/vedouci/${person.id}/turnusy/${turnus1Id}/vypis`)
      .set(owner)
      .send({ status: 'verified', issueDate: null });
    expect(missingDate.status).toBe(400);
    expect((missingDate.body as { code: string }).code).toBe('vedouci_vypis_issue_date_required');

    // Issue date in the future (Clock is 2027-05-15) is rejected.
    const futureDate = await http()
      .put(`/api/vedouci/${person.id}/turnusy/${turnus1Id}/vypis`)
      .set(owner)
      .send({ status: 'verified', issueDate: '2027-05-16' });
    expect(futureDate.status).toBe(400);
    expect((futureDate.body as { code: string }).code).toBe('vedouci_vypis_issue_date_in_future');

    // Issue date supplied with an exemption status is rejected rather than silently dropped.
    const exemptWithDate = await http()
      .put(`/api/vedouci/${person.id}/turnusy/${turnus1Id}/vypis`)
      .set(owner)
      .send({ status: 'exempt_pedagogical', issueDate: '2027-05-05' });
    expect(exemptWithDate.status).toBe(400);
    expect((exemptWithDate.body as { code: string }).code).toBe('vedouci_vypis_issue_date_not_allowed');

    // Issue date 2027-05-05 is valid for Turnus 1 (2027-07-04) and Turnus 2 (2027-08-01), expired for Turnus 3 (2027-10-25).
    const verifiedT1 = (
      await http()
        .put(`/api/vedouci/${person.id}/turnusy/${turnus1Id}/vypis`)
        .set(owner)
        .send({ status: 'verified', issueDate: '2027-05-05' })
        .expect(200)
    ).body as VedouciTurnusAssignment;
    expect(verifiedT1.vypisCompliance).toBe('ok');
    expect(verifiedT1.vypisCheckedBy).not.toBeNull();
    expect(verifiedT1.vypisCheckedBy).not.toHaveProperty('email');

    // Upload encrypted scan to Turnus 1.
    const withScan = (
      await http()
        .post(`/api/vedouci/${person.id}/turnusy/${turnus1Id}/vypis/file`)
        .set(owner)
        .attach('file', PDF_VYPIS, 'vypis-petra.pdf')
        .expect(201)
    ).body as VedouciTurnusAssignment;
    expect(withScan.vypisFile?.name).toBe('vypis-petra.pdf');
    expect(files().objects.size).toBe(1);
    const storedT1 = [...files().objects.values()][0];
    expect(storedT1?.includes('%PDF')).toBe(false);

    // Carryover to Turnus 2 succeeds and creates an independent encrypted copy.
    const carriedT2 = (
      await http()
        .post(`/api/vedouci/${person.id}/turnusy/${turnus2Id}/carryover-vypis`)
        .set(owner)
        .send({ sourceTurnusId: turnus1Id })
        .expect(201)
    ).body as VedouciTurnusAssignment;
    expect(carriedT2.vypisCompliance).toBe('ok');
    expect(carriedT2.vypisIssueDate).toBe('2027-05-05');
    expect(carriedT2.vypisFile).not.toBeNull();
    expect(carriedT2.vypisFile?.id).not.toBe(withScan.vypisFile?.id);
    expect(files().objects.size).toBe(2);

    // Carryover to Turnus 3 (starts 2027-10-25 -> earliest 2027-07-25) is rejected because 2027-05-05 is too old.
    const rejectedT3 = await http()
      .post(`/api/vedouci/${person.id}/turnusy/${turnus3Id}/carryover-vypis`)
      .set(owner)
      .send({ sourceTurnusId: turnus1Id });
    expect(rejectedT3.status).toBe(400);
    expect((rejectedT3.body as { code: string }).code).toBe('vedouci_vypis_carryover_unavailable');

    // Deleting Turnus 1's scan leaves Turnus 2's scan intact and downloadable, and keeps Turnus 1's verification metadata.
    const afterDeleteT1Scan = (
      await http().delete(`/api/vedouci/${person.id}/turnusy/${turnus1Id}/vypis/file`).set(owner).expect(200)
    ).body as VedouciTurnusAssignment;
    expect(afterDeleteT1Scan.vypisFile).toBeNull();
    expect(afterDeleteT1Scan.vypisStatus).toBe('verified');
    expect(afterDeleteT1Scan.vypisIssueDate).toBe('2027-05-05');
    expect(await jobs().drain()).toEqual([{ job: 'files.delete-stored', outcome: 'completed' }]);
    expect(files().objects.size).toBe(1);

    const t2Link = (
      await http().post(`/api/vedouci/${person.id}/turnusy/${turnus2Id}/vypis/file/link`).set(vedouciReader).expect(201)
    ).body as FileLink;
    const t2Download = await http().get(t2Link.url).buffer(true);
    expect(t2Download.status).toBe(200);
    expect(t2Download.body).toEqual(PDF_VYPIS);

    // Months later (KHS inspection in December 2027), compliance stays 'ok' because it is anchored to Turnus.startDate.
    clock().set(new Date('2027-12-10T10:00:00Z'));
    const laterOwner = (await createAdmin(app(), { memberOf: [organisationId], owner: true })).headers(organisationId);
    const laterDetail = (await http().get(`/api/vedouci/${person.id}`).set(laterOwner).expect(200))
      .body as VedouciDetail;
    const t2Later = laterDetail.turnusAssignments.find(({ turnusId }) => turnusId === turnus2Id);
    expect(t2Later?.vypisCompliance).toBe('ok');

    // Setting exemption on Turnus 2 clears its scan via FileService and can carry over to Turnus 3.
    const exemptT2 = (
      await http()
        .put(`/api/vedouci/${person.id}/turnusy/${turnus2Id}/vypis`)
        .set(laterOwner)
        .send({ status: 'exempt_pedagogical', issueDate: null })
        .expect(200)
    ).body as VedouciTurnusAssignment;
    expect(exemptT2.vypisCompliance).toBe('exempt');
    expect(exemptT2.vypisFile).toBeNull();
    expect(await jobs().drain()).toEqual([{ job: 'files.delete-stored', outcome: 'completed' }]);
    expect(files().objects.size).toBe(0);

    const exemptCarriedT3 = (
      await http()
        .post(`/api/vedouci/${person.id}/turnusy/${turnus3Id}/carryover-vypis`)
        .set(laterOwner)
        .send({})
        .expect(201)
    ).body as VedouciTurnusAssignment;
    expect(exemptCarriedT3.vypisStatus).toBe('exempt_pedagogical');
    expect(exemptCarriedT3.vypisCompliance).toBe('exempt');
  });

  it('encrypts Leader documents and removes stored objects with zero orphans on document, Turnus assignment, Turnus, and Vedoucí deletes', async () => {
    const person = (
      await http()
        .post(`/api/camps/${campId}/vedouci`)
        .set(owner)
        .send({ firstName: 'Jan', lastName: 'Novotný', turnusIds: [turnus1Id, turnus2Id, turnus3Id] })
        .expect(201)
    ).body as VedouciDetail;

    // Upload PDF and WebP Leader documents; default name strips extension.
    const doc1 = (
      await http()
        .post(`/api/vedouci/${person.id}/documents`)
        .set(owner)
        .attach('file', PDF_CERT, 'Osvědčení hlavního vedoucího.pdf')
        .expect(201)
    ).body as VedouciDocument;
    expect(doc1.name).toBe('Osvědčení hlavního vedoucího');
    expect(doc1.contentType).toBe('application/pdf');

    const doc2 = (
      await http()
        .post(`/api/vedouci/${person.id}/documents`)
        .set(owner)
        .attach('file', WEBP_SCAN, 'zdravotnik-kurz.webp')
        .expect(201)
    ).body as VedouciDocument;
    expect(doc2.name).toBe('zdravotnik-kurz');
    expect(doc2.contentType).toBe('image/webp');

    // Rename & download doc1.
    const renamed = (
      await http()
        .patch(`/api/vedouci/${person.id}/documents/${doc1.id}`)
        .set(owner)
        .send({ name: 'Kurz hlavního vedoucího 2027' })
        .expect(200)
    ).body as VedouciDocument;
    expect(renamed.name).toBe('Kurz hlavního vedoucího 2027');

    const docLink = (
      await http().post(`/api/vedouci/${person.id}/documents/${doc1.id}/link`).set(vedouciReader).expect(201)
    ).body as FileLink;
    const downloaded = await http().get(docLink.url).buffer(true);
    expect(downloaded.status).toBe(200);
    expect(downloaded.body).toEqual(PDF_CERT);

    // Attach výpis scans to Turnus 1, Turnus 2, Turnus 3.
    await http()
      .post(`/api/vedouci/${person.id}/turnusy/${turnus1Id}/vypis/file`)
      .set(owner)
      .attach('file', PDF_VYPIS, 't1.pdf')
      .expect(201);
    await http()
      .post(`/api/vedouci/${person.id}/turnusy/${turnus2Id}/vypis/file`)
      .set(owner)
      .attach('file', PDF_VYPIS, 't2.pdf')
      .expect(201);
    await http()
      .post(`/api/vedouci/${person.id}/turnusy/${turnus3Id}/vypis/file`)
      .set(owner)
      .attach('file', PDF_VYPIS, 't3.pdf')
      .expect(201);
    expect(files().objects.size).toBe(5);

    // 1) Deleting a Leader document immediately removes its DB row and stored object.
    await http().delete(`/api/vedouci/${person.id}/documents/${doc1.id}`).set(owner).expect(204);
    expect((await http().get(docLink.url)).status).toBe(404);
    expect(await jobs().drain()).toHaveLength(1);
    expect(files().objects.size).toBe(4);

    // 2) Unticking Turnus 1 removes Turnus 1's scan from storage.
    await http()
      .put(`/api/vedouci/${person.id}/turnusy`)
      .set(owner)
      .send({ turnusIds: [turnus2Id, turnus3Id] })
      .expect(200);
    expect(await jobs().drain()).toHaveLength(1);
    expect(files().objects.size).toBe(3);

    // 3) Deleting Turnus 3 removes Turnus 3's výpis scan from storage.
    await http().delete(`/api/turnusy/${turnus3Id}`).set(owner).expect(204);
    expect(await jobs().drain()).toHaveLength(1);
    expect(files().objects.size).toBe(2);

    // 4) Deleting the Vedoucí removes remaining Leader document (doc2) and Turnus 2's výpis scan with zero orphans.
    await http().delete(`/api/vedouci/${person.id}`).set(owner).expect(204);
    expect(await jobs().drain()).toHaveLength(2);
    expect(files().objects.size).toBe(0);

    const remainingFiles = await query<{ count: number }>('SELECT count(*)::int AS count FROM files');
    expect(remainingFiles[0]?.count).toBe(0);
  });

  it('wires Oddíl Vedoucí assignment under oddily permissions, cascades on Turnus removal, and rejects unassigned Turnus', async () => {
    const foxes = (
      await http().post(`/api/turnusy/${turnus1Id}/oddily`).set(oddilyWriter).send({ name: 'Lišky' }).expect(201)
    ).body as { id: string };
    const bears = (
      await http().post(`/api/turnusy/${turnus1Id}/oddily`).set(oddilyWriter).send({ name: 'Medvědi' }).expect(201)
    ).body as { id: string };

    const anna = (
      await http()
        .post(`/api/camps/${campId}/vedouci`)
        .set(owner)
        .send({
          firstName: 'Anna',
          lastName: 'Malá',
          role: 'Oddílová vedoucí',
          birthNumber: '955101/1234',
          email: 'anna@example.test',
          turnusIds: [turnus1Id],
        })
        .expect(201)
    ).body as VedouciDetail;

    const tomas = (
      await http()
        .post(`/api/camps/${campId}/vedouci`)
        .set(owner)
        .send({
          firstName: 'Tomáš',
          lastName: 'Velký',
          role: 'Praktikant',
          turnusIds: [turnus1Id],
        })
        .expect(201)
    ).body as VedouciDetail;

    const onlyTurnus2 = (
      await http()
        .post(`/api/camps/${campId}/vedouci`)
        .set(owner)
        .send({ firstName: 'Lukáš', lastName: 'Jiný', turnusIds: [turnus2Id] })
        .expect(201)
    ).body as VedouciDetail;

    // oddily: write (with vedouci: none) can assign multiple Vedoucí to one Oddíl.
    await http()
      .put(`/api/turnusy/${turnus1Id}/oddily/vedouci/${anna.id}/assignment`)
      .set(oddilyWriter)
      .send({ oddilId: foxes.id })
      .expect(200);
    await http()
      .put(`/api/turnusy/${turnus1Id}/oddily/vedouci/${tomas.id}/assignment`)
      .set(oddilyWriter)
      .send({ oddilId: foxes.id })
      .expect(200);

    // Assigning a Vedoucí who does NOT work at Turnus 1 is rejected.
    const rejected = await http()
      .put(`/api/turnusy/${turnus1Id}/oddily/vedouci/${onlyTurnus2.id}/assignment`)
      .set(oddilyWriter)
      .send({ oddilId: foxes.id });
    expect(rejected.status).toBe(400);
    expect((rejected.body as { code: string }).code).toBe('oddil_vedouci_not_in_turnus');

    // Assigning a Turnus 1 Vedoucí to an Oddíl belonging to Turnus 2 is rejected as not found.
    const turnus2Oddil = (
      await http().post(`/api/turnusy/${turnus2Id}/oddily`).set(oddilyWriter).send({ name: 'Orli' }).expect(201)
    ).body as { id: string };
    await http()
      .put(`/api/turnusy/${turnus1Id}/oddily/vedouci/${anna.id}/assignment`)
      .set(oddilyWriter)
      .send({ oddilId: turnus2Oddil.id })
      .expect(404);

    // oddily: read (with vedouci: none) sees only { id, firstName, lastName, role } on the board - zero sensitive data.
    const board = (await http().get(`/api/turnusy/${turnus1Id}/oddily`).set(oddilyReader).expect(200))
      .body as OddilBoard;
    expect(board.vedouciEnabled).toBe(true);
    expect(board.oddily.find(({ id }) => id === foxes.id)?.vedouci).toEqual([
      { id: anna.id, firstName: 'Anna', lastName: 'Malá', role: 'Oddílová vedoucí' },
      { id: tomas.id, firstName: 'Tomáš', lastName: 'Velký', role: 'Praktikant' },
    ]);
    expect(board.turnusVedouci).toEqual([
      { id: anna.id, firstName: 'Anna', lastName: 'Malá', role: 'Oddílová vedoucí', oddilId: foxes.id },
      { id: tomas.id, firstName: 'Tomáš', lastName: 'Velký', role: 'Praktikant', oddilId: foxes.id },
    ]);
    expect(JSON.stringify(board)).not.toContain('955101/1234');
    expect(JSON.stringify(board)).not.toContain('anna@example.test');

    // Reassigning Anna to Bears moves her cleanly (at most 1 Oddíl per Vedoucí per Turnus).
    await http()
      .put(`/api/turnusy/${turnus1Id}/oddily/vedouci/${anna.id}/assignment`)
      .set(oddilyWriter)
      .send({ oddilId: bears.id })
      .expect(200);

    // Removing Anna from Turnus 1 automatically cascades her oddil_vedouci assignment.
    await http().put(`/api/vedouci/${anna.id}/turnusy`).set(owner).send({ turnusIds: [] }).expect(200);

    const oddilVedouciRows = await query<{ vedouci_id: string }>(
      'SELECT vedouci_id FROM oddil_vedouci WHERE turnus_id = $1',
      [turnus1Id],
    );
    expect(oddilVedouciRows.map(({ vedouci_id }) => vedouci_id)).toEqual([tomas.id]);

    // Unassigning Tomáš removes his Oddíl assignment.
    await http()
      .put(`/api/turnusy/${turnus1Id}/oddily/vedouci/${tomas.id}/assignment`)
      .set(oddilyWriter)
      .send({ oddilId: null })
      .expect(200);

    const boardAfter = (await http().get(`/api/turnusy/${turnus1Id}/oddily`).set(oddilyReader).expect(200))
      .body as OddilBoard;
    expect(boardAfter.oddily.every(({ vedouci }) => vedouci.length === 0)).toBe(true);
  });

  it('enforces vedouci read and oddily write permissions', async () => {
    const person = (
      await http()
        .post(`/api/camps/${campId}/vedouci`)
        .set(owner)
        .send({ firstName: 'Eva', lastName: 'Svobodová', turnusIds: [turnus1Id, turnus2Id] })
        .expect(201)
    ).body as VedouciDetail;
    await http()
      .post(`/api/vedouci/${person.id}/turnusy/${turnus1Id}/vypis/file`)
      .set(owner)
      .attach('file', PDF_VYPIS, 'scan.pdf')
      .expect(201);
    const doc = (
      await http()
        .post(`/api/vedouci/${person.id}/documents`)
        .set(owner)
        .attach('file', PDF_CERT, 'cert.pdf')
        .expect(201)
    ).body as VedouciDocument;
    const foxes = (await http().post(`/api/turnusy/${turnus1Id}/oddily`).set(owner).send({ name: 'Lišky' }).expect(201))
      .body as { id: string };

    await expectPermission(['vedouci', 'read'], organisationId, (headers) =>
      http().get(`/api/camps/${campId}/vedouci`).set(headers),
    );
    await expectPermission(['vedouci', 'read'], organisationId, (headers) =>
      http().get(`/api/vedouci/${person.id}`).set(headers),
    );
    await expectPermission(['vedouci', 'read'], organisationId, (headers) =>
      http().post(`/api/vedouci/${person.id}/turnusy/${turnus1Id}/vypis/file/link`).set(headers),
    );
    await expectPermission(['vedouci', 'read'], organisationId, (headers) =>
      http().post(`/api/vedouci/${person.id}/documents/${doc.id}/link`).set(headers),
    );
    // Oddíl Vedoucí assignment requires oddily: write (NOT vedouci: read).
    await expectPermission(['oddily', 'write'], organisationId, (headers) =>
      http()
        .put(`/api/turnusy/${turnus1Id}/oddily/vedouci/${person.id}/assignment`)
        .set(headers)
        .send({ oddilId: foxes.id }),
    );
  });

  it('enforces vedouci write permissions on mutations', async () => {
    const person = (
      await http()
        .post(`/api/camps/${campId}/vedouci`)
        .set(owner)
        .send({ firstName: 'Eva', lastName: 'Svobodová', turnusIds: [turnus1Id, turnus2Id] })
        .expect(201)
    ).body as VedouciDetail;
    await http()
      .put(`/api/vedouci/${person.id}/turnusy/${turnus1Id}/vypis`)
      .set(owner)
      .send({ status: 'verified', issueDate: '2027-05-01' })
      .expect(200);
    const doc = (
      await http()
        .post(`/api/vedouci/${person.id}/documents`)
        .set(owner)
        .attach('file', PDF_CERT, 'cert.pdf')
        .expect(201)
    ).body as VedouciDocument;

    await expectPermission(['vedouci', 'write'], organisationId, (headers) =>
      http().post(`/api/camps/${campId}/vedouci`).set(headers).send({ firstName: 'Test', lastName: 'Admin' }),
    );
    await expectPermission(['vedouci', 'write'], organisationId, (headers) =>
      http().patch(`/api/vedouci/${person.id}`).set(headers).send({ firstName: 'Eva', lastName: 'Svobodová' }),
    );
    await expectPermission(['vedouci', 'write'], organisationId, (headers) =>
      http()
        .put(`/api/vedouci/${person.id}/turnusy`)
        .set(headers)
        .send({ turnusIds: [turnus1Id, turnus2Id] }),
    );
    await expectPermission(['vedouci', 'write'], organisationId, (headers) =>
      http()
        .put(`/api/vedouci/${person.id}/turnusy/${turnus1Id}/vypis`)
        .set(headers)
        .send({ status: 'verified', issueDate: '2027-05-01' }),
    );
    await expectPermission(['vedouci', 'write'], organisationId, (headers) =>
      http()
        .post(`/api/vedouci/${person.id}/turnusy/${turnus2Id}/carryover-vypis`)
        .set(headers)
        .send({ sourceTurnusId: turnus1Id }),
    );
    await expectPermission(['vedouci', 'write'], organisationId, (headers) =>
      http().patch(`/api/vedouci/${person.id}/documents/${doc.id}`).set(headers).send({ name: 'Certifikát' }),
    );
    await expectPermission(['vedouci', 'write'], organisationId, (headers) =>
      http().post(`/api/vedouci/${person.id}/documents`).set(headers).attach('file', PDF_CERT, 'extra.pdf'),
    );
    await expectPermission(['vedouci', 'write'], organisationId, (headers) =>
      http()
        .post(`/api/vedouci/${person.id}/turnusy/${turnus1Id}/vypis/file`)
        .set(headers)
        .attach('file', PDF_VYPIS, 'scan-perm.pdf'),
    );
    await expectPermission(['vedouci', 'write'], organisationId, (headers) =>
      http().delete(`/api/vedouci/${person.id}/turnusy/${turnus1Id}/vypis/file`).set(headers),
    );
    await expectPermission(['vedouci', 'write'], organisationId, (headers) =>
      http().delete(`/api/vedouci/${person.id}/documents/${doc.id}`).set(headers),
    );
    await expectPermission(['vedouci', 'write'], organisationId, (headers) =>
      http().delete(`/api/vedouci/${person.id}`).set(headers),
    );
  });

  it('isolates vedouci, výpis scans, documents and Oddíl assignments across Organisations', async () => {
    const person = (
      await http()
        .post(`/api/camps/${campId}/vedouci`)
        .set(owner)
        .send({ firstName: 'Eva', lastName: 'Svobodová', turnusIds: [turnus1Id, turnus2Id] })
        .expect(201)
    ).body as VedouciDetail;
    await http()
      .post(`/api/vedouci/${person.id}/turnusy/${turnus1Id}/vypis/file`)
      .set(owner)
      .attach('file', PDF_VYPIS, 'scan.pdf')
      .expect(201);
    const doc = (
      await http()
        .post(`/api/vedouci/${person.id}/documents`)
        .set(owner)
        .attach('file', PDF_CERT, 'cert.pdf')
        .expect(201)
    ).body as VedouciDocument;
    const foxes = (await http().post(`/api/turnusy/${turnus1Id}/oddily`).set(owner).send({ name: 'Lišky' }).expect(201))
      .body as { id: string };

    // Tenant isolation: Organisation B cannot reach any of Organisation A's records.
    const otherOrgId = await createOrganisation(app());
    const otherOwner = (await createAdmin(app(), { memberOf: [otherOrgId], owner: true })).headers(otherOrgId);

    await expectIsolated(() => http().get(`/api/camps/${campId}/vedouci`).set(otherOwner));
    await expectIsolated(() =>
      http().post(`/api/camps/${campId}/vedouci`).set(otherOwner).send({ firstName: 'Cizí', lastName: 'Člověk' }),
    );
    await expectIsolated(() => http().get(`/api/vedouci/${person.id}`).set(otherOwner));
    await expectIsolated(() =>
      http().patch(`/api/vedouci/${person.id}`).set(otherOwner).send({ firstName: 'X', lastName: 'Y' }),
    );
    await expectIsolated(() => http().delete(`/api/vedouci/${person.id}`).set(otherOwner));
    await expectIsolated(() => http().put(`/api/vedouci/${person.id}/turnusy`).set(otherOwner).send({ turnusIds: [] }));
    await expectIsolated(() =>
      http()
        .put(`/api/vedouci/${person.id}/turnusy/${turnus1Id}/vypis`)
        .set(otherOwner)
        .send({ status: 'exempt_health', issueDate: null }),
    );
    await expectIsolated(() =>
      http()
        .post(`/api/vedouci/${person.id}/turnusy/${turnus2Id}/carryover-vypis`)
        .set(otherOwner)
        .send({ sourceTurnusId: turnus1Id }),
    );
    await expectIsolated(() =>
      http()
        .post(`/api/vedouci/${person.id}/turnusy/${turnus1Id}/vypis/file`)
        .set(otherOwner)
        .attach('file', PDF_VYPIS, 'other.pdf'),
    );
    await expectIsolated(() =>
      http().post(`/api/vedouci/${person.id}/turnusy/${turnus1Id}/vypis/file/link`).set(otherOwner),
    );
    await expectIsolated(() =>
      http().delete(`/api/vedouci/${person.id}/turnusy/${turnus1Id}/vypis/file`).set(otherOwner),
    );
    await expectIsolated(() =>
      http().post(`/api/vedouci/${person.id}/documents`).set(otherOwner).attach('file', PDF_CERT, 'other-doc.pdf'),
    );
    await expectIsolated(() =>
      http().patch(`/api/vedouci/${person.id}/documents/${doc.id}`).set(otherOwner).send({ name: 'Cizí' }),
    );
    await expectIsolated(() => http().post(`/api/vedouci/${person.id}/documents/${doc.id}/link`).set(otherOwner));
    await expectIsolated(() => http().delete(`/api/vedouci/${person.id}/documents/${doc.id}`).set(otherOwner));
    await expectIsolated(() =>
      http()
        .put(`/api/turnusy/${turnus1Id}/oddily/vedouci/${person.id}/assignment`)
        .set(otherOwner)
        .send({ oddilId: foxes.id }),
    );
  });
});
