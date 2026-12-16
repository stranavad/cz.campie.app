import ExcelJS from 'exceljs';
import { beforeEach, describe, expect, it } from 'vitest';

import type { Permissions } from '@repo/schema/admins';
import type { VedouciExport } from '@repo/schema/vedouci';

import {
  createAdmin,
  createCamp,
  createOrganisation,
  OPEN_TURNUS,
  signIn,
  type RequestHeaders,
} from '../../../testing/fixtures.ts';
import { withClient } from '../../../testing/services/postgres.ts';
import { useTestApp } from '../../../testing/test-app.ts';
import { housekeepingJob } from '../../housekeeping/housekeeping.jobs.ts';

const VEDOUCI_READ_ONLY: Permissions = {
  registrations: 'none',
  campSettings: 'none',
  health: 'none',
  oddily: 'none',
  vedouci: 'read',
};

const DAY_MS = 24 * 60 * 60 * 1000;

describe('vedouci export', () => {
  const { app, http, clock, database, jobs, files, expectIsolated, expectPermission } = useTestApp();

  let organisationId: string;
  let campId: string;
  let otherCampId: string;
  let turnus1Id: string;
  let turnus2Id: string;
  let otherCampTurnusId: string;
  let ownerAdminId: string;
  let owner: RequestHeaders;
  let vedouciReader: RequestHeaders;

  const query = <T>(sql: string, values: unknown[] = []) =>
    withClient(database().ownerUrl, async (client) => (await client.query(sql, values)).rows as T[]);

  const downloadWorkbook = async (url: string) => {
    const file = await http()
      .get(url)
      .buffer(true)
      .parse((response, done) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () => done(null, Buffer.concat(chunks)));
      });

    expect(file.status).toBe(200);
    const bytes = file.body as Buffer;
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(Uint8Array.from(bytes).buffer);
    const sheet = workbook.worksheets[0];
    const rows: unknown[][] = [];
    sheet?.eachRow((row) => rows.push((row.values as unknown[]).slice(1)));

    return { sheetName: sheet?.name, rows, bytes };
  };

  const runExport = async (body: object = {}, headers: RequestHeaders = owner) => {
    const started = await http().post(`/api/camps/${campId}/vedouci/export`).set(headers).send(body).expect(201);
    const startedBody = started.body as VedouciExport;
    expect(startedBody).toMatchObject({ status: 'pending', file: null });

    await jobs().drain();

    const ready = await http().get(`/api/vedouci-exports/${startedBody.id}`).set(headers).expect(200);
    const readyBody = ready.body as VedouciExport;
    expect(readyBody.status).toBe('ready');
    expect(readyBody.file).not.toBeNull();

    const downloaded = await downloadWorkbook(readyBody.file?.url ?? '');

    return { exportId: startedBody.id, exportDto: readyBody, ...downloaded };
  };

  beforeEach(async () => {
    clock().set(new Date('2027-05-15T10:00:00Z'));
    organisationId = await createOrganisation(app());
    campId = await createCamp(app(), organisationId, 'Letní tábor', 'letni-tabor');
    otherCampId = await createCamp(app(), organisationId, 'Zimní tábor', 'zimni-tabor');
    const ownerAdmin = await createAdmin(app(), {
      memberOf: [organisationId],
      owner: true,
    });
    ownerAdminId = ownerAdmin.id;
    await query('UPDATE admins SET first_name = $1, last_name = $2 WHERE id = $3', ['Petr', 'Kontrolor', ownerAdminId]);
    owner = ownerAdmin.headers(organisationId);
    vedouciReader = (await createAdmin(app(), { memberOf: [organisationId], permissions: VEDOUCI_READ_ONLY })).headers(
      organisationId,
    );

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
      .send({ ...OPEN_TURNUS, name: '2. turnus', startDate: '2027-08-15', endDate: '2027-08-28' })
      .expect(201);
    turnus2Id = (t2.body as { id: string }).id;

    const otherTurnus = await http()
      .post(`/api/camps/${otherCampId}/turnusy`)
      .set(owner)
      .send({ ...OPEN_TURNUS, name: 'Zimní', startDate: '2027-12-27', endDate: '2027-12-31' })
      .expect(201);
    otherCampTurnusId = (otherTurnus.body as { id: string }).id;
  });

  it('exports Turnus-scoped Vedoucí with Czech headers, assigned Oddíl and 2027 výpis columns while omitting rodné číslo by default', async () => {
    const secretBirthNumber = '920514/1234';

    const oddilRes = await http()
      .post(`/api/turnusy/${turnus1Id}/oddily`)
      .set(owner)
      .send({ name: 'Lišky' })
      .expect(201);
    const oddilId = (oddilRes.body as { id: string }).id;

    const karel = (
      await http()
        .post(`/api/camps/${campId}/vedouci`)
        .set(owner)
        .send({
          firstName: 'Karel',
          lastName: 'Dvořák',
          role: 'Oddílový vedoucí',
          birthDate: '1992-05-14',
          birthNumber: secretBirthNumber,
          address: 'Lesní 14, Brno',
          email: 'karel@example.test',
          phone: '+420 777 111 222',
          bankAccount: '123456789/0100',
          turnusIds: [turnus1Id, turnus2Id],
        })
        .expect(201)
    ).body as { id: string };

    const jana = (
      await http()
        .post(`/api/camps/${campId}/vedouci`)
        .set(owner)
        .send({
          firstName: 'Jana',
          lastName: 'Benešová',
          role: 'Zdravotník',
          birthDate: '1988-09-01',
          birthNumber: '885901/5678',
          address: 'Polní 3, Praha',
          email: 'jana@example.test',
          phone: '+420 602 333 444',
          bankAccount: '987654321/0800',
          turnusIds: [turnus1Id],
        })
        .expect(201)
    ).body as { id: string };

    const milan = (
      await http()
        .post(`/api/camps/${campId}/vedouci`)
        .set(owner)
        .send({
          firstName: 'Milan',
          lastName: 'Novotný',
          role: 'Kuchař',
          birthDate: '1980-01-10',
          birthNumber: null,
          address: null,
          email: null,
          phone: null,
          bankAccount: null,
          turnusIds: [turnus1Id],
        })
        .expect(201)
    ).body as { id: string };

    // Vedoucí assigned only to Turnus 2 must be excluded from Turnus 1 export.
    await http()
      .post(`/api/camps/${campId}/vedouci`)
      .set(owner)
      .send({
        firstName: 'Eva',
        lastName: 'Zelená',
        role: 'Praktikant',
        birthDate: '2004-04-04',
        birthNumber: null,
        address: null,
        email: null,
        phone: null,
        bankAccount: null,
        turnusIds: [turnus2Id],
      })
      .expect(201);

    // Assign Karel to Oddíl Lišky on Turnus 1.
    await http()
      .put(`/api/turnusy/${turnus1Id}/oddily/vedouci/${karel.id}/assignment`)
      .set(owner)
      .send({ oddilId })
      .expect(200);

    // Record 2027 výpis checks: Karel valid, Jana exempt_health, Milan expired (>3 months before 2027-07-04).
    await http()
      .put(`/api/vedouci/${karel.id}/turnusy/${turnus1Id}/vypis`)
      .set(owner)
      .send({ status: 'verified', issueDate: '2027-05-01' })
      .expect(200);
    await http()
      .put(`/api/vedouci/${jana.id}/turnusy/${turnus1Id}/vypis`)
      .set(owner)
      .send({ status: 'exempt_health', issueDate: null })
      .expect(200);
    await http()
      .put(`/api/vedouci/${milan.id}/turnusy/${turnus1Id}/vypis`)
      .set(owner)
      .send({ status: 'verified', issueDate: '2027-03-01' })
      .expect(200);

    // Specialist admin with only vedouci:read can export Turnus 1 without rodné číslo.
    const { sheetName, rows } = await runExport({ turnusId: turnus1Id }, vedouciReader);

    expect(sheetName).toBe('Vedoucí');
    expect(rows).toHaveLength(4);
    expect(rows[0]).toEqual([
      'Jméno',
      'Příjmení',
      'Funkce',
      'Datum narození',
      'Adresa',
      'E-mail',
      'Telefon',
      'Číslo účtu',
      'Oddíl',
      'Výpis - stav',
      'Datum vydání výpisu',
      'Zkontroloval',
      'Datum kontroly',
    ]);
    expect(rows[0]).not.toContain('Rodné číslo');
    expect(JSON.stringify(rows)).not.toContain(secretBirthNumber);
    expect(JSON.stringify(rows)).not.toContain('885901/5678');

    // Ordered alphabetically by surname: Benešová, Dvořák, Novotný.
    expect(rows[1]).toEqual([
      'Jana',
      'Benešová',
      'Zdravotník',
      '1. 9. 1988',
      'Polní 3, Praha',
      'jana@example.test',
      '+420 602 333 444',
      '987654321/0800',
      undefined,
      'Výjimka - zdravotnický pracovník',
      undefined,
      'Petr Kontrolor',
      '15. 5. 2027 12:00',
    ]);
    expect(rows[2]).toEqual([
      'Karel',
      'Dvořák',
      'Oddílový vedoucí',
      '14. 5. 1992',
      'Lesní 14, Brno',
      'karel@example.test',
      '+420 777 111 222',
      '123456789/0100',
      'Lišky',
      'Ověřeno',
      '1. 5. 2027',
      'Petr Kontrolor',
      '15. 5. 2027 12:00',
    ]);
    expect(rows[3]).toEqual([
      'Milan',
      'Novotný',
      'Kuchař',
      '10. 1. 1980',
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      'Neplatný pro turnus',
      '1. 3. 2027',
      'Petr Kontrolor',
      '15. 5. 2027 12:00',
    ]);

    const auditRows = await query<{
      target_type: string;
      target_id: string;
      changes: Record<string, { old: unknown; new: unknown }>;
    }>(`SELECT target_type, target_id, changes FROM audit_entries WHERE action = 'export.create'`);
    expect(auditRows).toEqual([
      {
        target_type: 'turnus',
        target_id: turnus1Id,
        changes: {
          kind: { old: null, new: 'vedouci' },
          scope: { old: null, new: 'turnus' },
          sensitiveColumns: { old: null, new: [] },
        },
      },
    ]);
  });

  it('exports all Camp Vedoucí with Turnusy, decrypts opt-in rodné číslo inside the job and audits sensitiveColumns', async () => {
    const secretBirthNumber = '920514/1234';

    const karel = (
      await http()
        .post(`/api/camps/${campId}/vedouci`)
        .set(owner)
        .send({
          firstName: 'Karel',
          lastName: 'Dvořák',
          role: 'Hlavní vedoucí',
          birthDate: '1992-05-14',
          birthNumber: secretBirthNumber,
          address: 'Lesní 14, Brno',
          email: 'karel@example.test',
          phone: '+420 777 111 222',
          bankAccount: '123456789/0100',
          turnusIds: [turnus1Id, turnus2Id],
        })
        .expect(201)
    ).body as { id: string };

    // Vedoucí with zero Turnus assignments still appears in Camp-scoped export.
    await http()
      .post(`/api/camps/${campId}/vedouci`)
      .set(owner)
      .send({
        firstName: 'Alena',
        lastName: 'Bezturnusová',
        role: 'Záskok',
        birthDate: null,
        birthNumber: null,
        address: null,
        email: 'alena@example.test',
        phone: null,
        bankAccount: null,
        turnusIds: [],
      })
      .expect(201);

    await http()
      .put(`/api/vedouci/${karel.id}/turnusy/${turnus1Id}/vypis`)
      .set(owner)
      .send({ status: 'verified', issueDate: '2027-05-01' })
      .expect(200);
    await http()
      .put(`/api/vedouci/${karel.id}/turnusy/${turnus2Id}/vypis`)
      .set(owner)
      .send({ status: 'exempt_pedagogical', issueDate: null })
      .expect(200);

    const { rows } = await runExport({ turnusId: null, includeBirthNumber: true }, owner);

    expect(rows[0]).toEqual([
      'Jméno',
      'Příjmení',
      'Funkce',
      'Datum narození',
      'Rodné číslo',
      'Adresa',
      'E-mail',
      'Telefon',
      'Číslo účtu',
      'Turnusy',
      'Výpis - stav',
      'Datum vydání výpisu',
      'Zkontroloval',
      'Datum kontroly',
    ]);
    expect(rows).toHaveLength(3);

    // Alena (no Turnusy, no rodné číslo)
    expect(rows[1]?.[0]).toBe('Alena');
    expect(rows[1]?.[4]).toBeUndefined();
    expect(rows[1]?.[9]).toBeUndefined();
    expect(rows[1]?.[10]).toBeUndefined();

    // Karel (2 Turnusy + decrypted rodné číslo)
    expect(rows[2]).toEqual([
      'Karel',
      'Dvořák',
      'Hlavní vedoucí',
      '14. 5. 1992',
      secretBirthNumber,
      'Lesní 14, Brno',
      'karel@example.test',
      '+420 777 111 222',
      '123456789/0100',
      '1. turnus, 2. turnus',
      '1. turnus: Ověřeno; 2. turnus: Výjimka - pedagogický pracovník',
      '1. turnus: 1. 5. 2027',
      '1. turnus: Petr Kontrolor; 2. turnus: Petr Kontrolor',
      '1. turnus: 15. 5. 2027 12:00; 2. turnus: 15. 5. 2027 12:00',
    ]);

    const auditRows = await query<{
      target_type: string;
      target_id: string;
      changes: Record<string, { old: unknown; new: unknown }>;
    }>(`SELECT target_type, target_id, changes FROM audit_entries WHERE action = 'export.create'`);
    expect(auditRows).toEqual([
      {
        target_type: 'camp',
        target_id: campId,
        changes: {
          kind: { old: null, new: 'vedouci' },
          scope: { old: null, new: 'camp' },
          sensitiveColumns: { old: null, new: ['birthNumber'] },
        },
      },
    ]);
    expect(JSON.stringify(auditRows)).not.toContain(secretBirthNumber);
  });

  it('stores the export encrypted in FileStorage and expires + deletes it via housekeeping after 24 hours', async () => {
    const secretBirthNumber = '910203/4567';
    await http()
      .post(`/api/camps/${campId}/vedouci`)
      .set(owner)
      .send({
        firstName: 'Karel',
        lastName: 'Tajný',
        role: 'Hlavní vedoucí',
        birthDate: '1991-02-03',
        birthNumber: secretBirthNumber,
        address: null,
        email: null,
        phone: null,
        bankAccount: null,
        turnusIds: [turnus1Id],
      })
      .expect(201);

    const { exportId } = await runExport({ turnusId: turnus1Id, includeBirthNumber: true }, owner);

    // Stored bytes in FileStorage must be ciphertext (no ZIP PK header, no plaintext names or rodné číslo).
    const storedObjects = [...files().objects.values()];
    expect(storedObjects).toHaveLength(1);
    const ciphertext = storedObjects[0];
    expect(ciphertext?.subarray(0, 4).equals(Buffer.from('504b0304', 'hex'))).toBe(false);
    expect(ciphertext?.includes('Tajný')).toBe(false);
    expect(ciphertext?.includes(secretBirthNumber)).toBe(false);

    // Housekeeping before 24 hours keeps the export and its encrypted file.
    clock().advance(DAY_MS - 60_000);
    const freshOwner = { ...owner, Cookie: (await signIn(app(), ownerAdminId)).Cookie };
    await jobs().due(housekeepingJob);
    await jobs().drain();
    expect(files().objects.size).toBe(1);
    const stillReady = await http().get(`/api/vedouci-exports/${exportId}`).set(freshOwner).expect(200);
    expect((stillReady.body as VedouciExport).status).toBe('ready');
    const preExpiryUrl = (stillReady.body as VedouciExport).file?.url ?? '';

    // Past 24 hours: polling reports expired immediately and the link issued at 23:59 is already expired before housekeeping runs.
    clock().advance(2 * 60_000);
    const expiredBeforeSweep = await http().get(`/api/vedouci-exports/${exportId}`).set(freshOwner).expect(200);
    expect(expiredBeforeSweep.body).toEqual({ id: exportId, status: 'expired', file: null });
    await http().get(preExpiryUrl).expect(404);

    await jobs().due(housekeepingJob);
    await jobs().drain();

    expect(files().objects.size).toBe(0);
    // Previously issued download link still returns 404 after housekeeping deletes the stored object.
    await http().get(preExpiryUrl).expect(404);
    const dbState = await query<{ status: string; file_id: string | null }>(
      'SELECT status, file_id FROM vedouci_exports WHERE id = $1',
      [exportId],
    );
    expect(dbState).toEqual([{ status: 'expired', file_id: null }]);
  });

  it('deduplicates pending requests, restricts polling to the requesting admin and rejects cross-camp turnusId', async () => {
    const first = await http()
      .post(`/api/camps/${campId}/vedouci/export`)
      .set(owner)
      .send({ turnusId: turnus1Id, includeBirthNumber: false })
      .expect(201);
    const second = await http()
      .post(`/api/camps/${campId}/vedouci/export`)
      .set(owner)
      .send({ turnusId: turnus1Id, includeBirthNumber: false })
      .expect(201);

    expect((second.body as VedouciExport).id).toBe((first.body as VedouciExport).id);
    expect(await query(`SELECT id FROM audit_entries WHERE action = 'export.create'`)).toHaveLength(1);

    // Another admin in the same Organisation cannot read this admin's export.
    await http()
      .get(`/api/vedouci-exports/${(first.body as VedouciExport).id}`)
      .set(vedouciReader)
      .expect(404);

    // A Turnus belonging to a different Camp is refused with 404.
    await http()
      .post(`/api/camps/${campId}/vedouci/export`)
      .set(owner)
      .send({ turnusId: otherCampTurnusId, includeBirthNumber: false })
      .expect(404);
  });

  it('enforces vedouci:read permission and strict cross-Organisation isolation', async () => {
    await expectPermission(['vedouci', 'read'], organisationId, (headers) =>
      http().post(`/api/camps/${campId}/vedouci/export`).set(headers).send({ turnusId: turnus1Id }),
    );

    const started = await http()
      .post(`/api/camps/${campId}/vedouci/export`)
      .set(vedouciReader)
      .send({ turnusId: turnus1Id })
      .expect(201);
    const exportId = (started.body as VedouciExport).id;
    await jobs().drain();

    // Admin with vedouci:none gets 403 on polling too.
    await expectPermission(['vedouci', 'read'], organisationId, (headers) =>
      http().get(`/api/vedouci-exports/${exportId}`).set(headers),
    );

    // Cross-Organisation start and poll requests are strictly isolated (403/404, no DB changes).
    const otherOrgId = await createOrganisation(app());
    const otherOwner = (await createAdmin(app(), { memberOf: [otherOrgId], owner: true })).headers(otherOrgId);

    await expectIsolated(() =>
      http().post(`/api/camps/${campId}/vedouci/export`).set(otherOwner).send({ turnusId: turnus1Id }),
    );
    await expectIsolated(() => http().get(`/api/vedouci-exports/${exportId}`).set(otherOwner));
  });
});
