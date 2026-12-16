import { readdirSync, readFileSync } from 'node:fs';
import { Controller, Get } from '@nestjs/common';
import { describe, expect, it } from 'vitest';

import { PERMISSION_AREAS } from '@repo/schema/admins';
import { CURRENT_LEGAL_VERSIONS } from '@repo/schema/organisations';
import { ACCESS_HEADERS } from '@repo/schema/shared';

import { runOperatorCommand } from '../../../cli/operator-command.ts';
import { Access } from '../../../core/access/access.decorator.ts';
import { UnitOfWork } from '../../../core/database/unit-of-work.ts';
import { FileService } from '../../../core/files/file.service.ts';
import { camps } from '../../../db/schema.ts';
import { CampRepository } from '../../../repositories/camps/camp/camp.repository.ts';
import { OrganisationUsageRepository } from '../../../repositories/platform/organisation-usage/organisation-usage.repository.ts';
import { RegistrationRepository } from '../../../repositories/registrations/registration/registration.repository.ts';
import {
  createAdmin,
  createCamp,
  createOrganisation,
  mainHost,
  OPEN_TURNUS,
  organisationHost,
  signIn,
  submitRegistration,
  type RequestHeaders,
} from '../../../testing/fixtures.ts';
import { createOperator } from '../../../testing/operator.ts';
import { withClient } from '../../../testing/services/postgres.ts';
import { useTestApp } from '../../../testing/test-app.ts';
import { CampService } from '../../camps/camp/services/camp.service.ts';
import { TurnusService } from '../../camps/turnus/services/turnus.service.ts';
import { housekeepingJob, organisationHousekeepingJob } from '../../housekeeping/housekeeping.jobs.ts';

// Stands in for a console route that tried to reach an Organisation's own data.
@Access('operator')
@Controller('test-console')
class ReachingController {
  constructor(private readonly unitOfWork: UnitOfWork) {}

  @Get('camps')
  public async camps(): Promise<number> {
    return (await this.unitOfWork.db.select().from(camps)).length;
  }

  @Get('enter')
  public async enter(): Promise<number> {
    const [camp] = await this.unitOfWork.db.select().from(camps);
    await this.unitOfWork.enter(camp?.organisationId ?? '00000000-0000-7000-8000-000000000000');

    return (await this.unitOfWork.db.select().from(camps)).length;
  }
}

// An obviously made-up camp association signing up.
const signUpBody = (subdomain: string, email: string) => ({
  legalName: 'Testovací tábornický spolek z. s.',
  ico: '12345679',
  vatId: '',
  address: 'Smyšlená 12, 123 45 Testov',
  statutoryRepresentative: 'Jana Testovací',
  contactEmail: 'kontakt@spolek.example.com',
  contactPhone: '+420 123 456 789',
  billingEmail: 'fakturace@spolek.example.com',
  campName: 'Letní tábor Pokusník',
  subdomain,
  firstName: 'Jana',
  lastName: 'Testovací',
  email,
  password: 'dlouhe heslo pro letni tabor',
  acceptedVersions: { ...CURRENT_LEGAL_VERSIONS },
});

describe('operator console', () => {
  const testApp = useTestApp({ controllers: [ReachingController] });
  const { app, http, database, jobs, mail, clock } = testApp;

  const platform = () => ({ Host: mainHost(app()), [ACCESS_HEADERS.csrf]: '1' });
  const list = (headers: RequestHeaders) => http().get('/api/console/organisations').set(headers);
  const act = (headers: RequestHeaders, organisationId: string, action: 'approve' | 'suspend') =>
    http().post(`/api/console/organisations/${organisationId}/${action}`).set(headers);
  const rename = (headers: RequestHeaders, organisationId: string, subdomain: string) =>
    http().patch(`/api/console/organisations/${organisationId}`).set(headers).send({ subdomain });
  const reject = (headers: RequestHeaders, organisationId: string) =>
    http().delete(`/api/console/organisations/${organisationId}`).set(headers);
  const signUp = (subdomain: string, email: string) =>
    http().post('/api/organisations').set(platform()).send(signUpBody(subdomain, email));

  const query = <T>(sql: string, values: unknown[] = []) =>
    withClient(database().ownerUrl, async (client) => (await client.query(sql, values)).rows as T[]);
  const platformLog = () =>
    query(
      `SELECT actor_kind, actor_identity, host(ip_address) AS ip, action, target_type, target_id, changes
       FROM platform_audit_entries WHERE actor_kind = 'operator' ORDER BY id`,
    );
  const statusOf = async (organisationId: string) =>
    (await query<{ status: string }>(`SELECT status FROM organisations WHERE id = $1`, [organisationId]))[0]?.status;

  describe('access', () => {
    it('admits only the Platform operator, with a session that passed a TOTP code', async () => {
      const operator = await createOperator(testApp);

      expect((await list(operator.headers)).status).toBe(200);
      expect((await list({ Host: mainHost(app()) })).status).toBe(401);
      expect((await list({ ...operator.headers, Host: 'tabor.campie.test' })).status).toBe(404);

      const admin = await createAdmin(app(), { memberOf: [await createOrganisation(app())], owner: true });
      const notOperator = await list(await signIn(app(), admin.id));
      expect(notOperator.status).toBe(403);
      expect(notOperator.body).toMatchObject({ code: 'not_operator' });

      const withoutCode = await list(await signIn(app(), operator.id));
      expect(withoutCode.status).toBe(403);
      expect(withoutCode.body).toMatchObject({ code: 'second_factor_required' });
    });

    it('makes an operator without TOTP set it up before reaching the console', async () => {
      const admin = await createAdmin(app(), { memberOf: [] });
      await runOperatorCommand(database().ownerUrl, ['grant', admin.email]);
      const headers = await signIn(app(), admin.id);

      expect((await list(headers)).body).toMatchObject({ code: 'second_factor_required' });
      expect(
        (await http().post('/api/sessions/current/totp').set(headers).send({ code: '123456' })).body,
      ).toMatchObject({ code: 'totp_not_enabled' });
      expect((await http().post('/api/account/totp').set(headers)).status).toBe(201);
    });

    it('checks the operator flag on every request', async () => {
      const operator = await createOperator(testApp);

      await runOperatorCommand(database().ownerUrl, ['revoke', operator.email]);

      expect((await list(operator.headers)).body).toMatchObject({ code: 'not_operator' });
    });
  });

  it('lists every Organisation, newest first, with its identity and status only', async () => {
    clock().set(new Date('2027-01-31T23:30:00.000Z'));
    const older = await createOrganisation(app(), { subdomain: 'starsi', status: 'approved' });
    clock().set(new Date('2027-02-03T09:15:00.000Z'));
    const newer = await createOrganisation(app(), { subdomain: 'novejsi', status: 'pending' });
    const operator = await createOperator(testApp);

    const response = await list(operator.headers);

    expect(response.status).toBe(200);
    expect(response.body).toEqual(
      [newer, older].map((id) => ({
        id,
        subdomain: id === newer ? 'novejsi' : 'starsi',
        status: id === newer ? 'pending' : 'approved',
        displayName: expect.stringMatching(/^Tábor /),
        legalName: expect.stringMatching(/^Testovací spolek /),
        ico: '12345678',
        vatId: null,
        address: 'Smyšlená 1, 123 45 Testov',
        statutoryRepresentative: 'Jana Testovací',
        contactEmail: expect.stringMatching(/^kontakt-.*@example\.com$/),
        contactPhone: '+420 123 456 789',
        createdAt: id === newer ? '2027-02-03T09:15:00.000Z' : '2027-01-31T23:30:00.000Z',
        mail: {
          total: { sent: 0, bounced: 0, complained: 0 },
          lastSevenDays: { sent: 0, bounced: 0, complained: 0 },
        },
        usage: {
          registeredParticipants: 0,
          cancelledParticipants: 0,
          activeModules: [],
          storedFileBytes: 0,
          updatedAt: null,
          turnusy: [],
        },
      })),
    );
  });

  it('dates Organisations from before signup dates by their id, keeping their mail totals', async () => {
    // A UUIDv7 made at 23:30 UTC on 31 January 2027, 00:30 on 1 February in Prague.
    const id = '01a36e15-80c0-7000-8000-000000000001';
    const [backfill] = readdirSync(new URL('../../../../drizzle/', import.meta.url)).filter((name) =>
      name.endsWith('_backfill-signup-date-and-mail-day'),
    );
    const sql = readFileSync(new URL(`../../../../drizzle/${backfill}/migration.sql`, import.meta.url), 'utf8');
    await query('ALTER TABLE mail_statistics DROP CONSTRAINT mail_statistics_pkey');
    await query('ALTER TABLE mail_statistics ALTER COLUMN day DROP NOT NULL');
    await query('ALTER TABLE organisations ALTER COLUMN created_at DROP NOT NULL');
    await query(
      `INSERT INTO organisations (id, subdomain, legal_name, ico, address, statutory_representative,
                                  contact_email, contact_phone, billing_email, display_name)
       VALUES ($1, 'puvodni', 'Původní spolek z. s.', '12345678', 'Smyšlená 1, 123 45 Testov',
               'Jana Testovací', 'kontakt@puvodni.example.com', '+420 123 456 789',
               'fakturace@puvodni.example.com', 'Tábor Původní')`,
      [id],
    );
    await query(
      `INSERT INTO mail_statistics (organisation_id, sent, skipped, bounced, complained) VALUES ($1, 40, 2, 3, 1)`,
      [id],
    );

    await query(sql);

    expect(await query(`SELECT created_at FROM organisations WHERE id = $1`, [id])).toEqual([
      { created_at: new Date('2027-01-31T23:30:00.000Z') },
    ]);
    expect(
      await query(`SELECT to_char(day, 'YYYY-MM-DD') AS day, sent, skipped, bounced, complained FROM mail_statistics`),
    ).toEqual([{ day: '2027-02-01', sent: 40, skipped: 2, bounced: 3, complained: 1 }]);
  });

  it('approves a pending Organisation once, audited as the Platform operator', async () => {
    const operator = await createOperator(testApp);
    const organisationId = await createOrganisation(app(), { status: 'pending' });

    const approved = await act(operator.headers, organisationId, 'approve');

    expect(approved.status).toBe(200);
    expect(approved.body).toMatchObject({ id: organisationId, status: 'approved' });
    expect(await platformLog()).toEqual([
      {
        actor_kind: 'operator',
        actor_identity: operator.id,
        ip: expect.any(String),
        action: 'organisation.approve',
        target_type: 'organisation',
        target_id: organisationId,
        changes: { status: { old: 'pending', new: 'approved' } },
      },
    ]);

    const again = await act(operator.headers, organisationId, 'approve');
    expect(again.status).toBe(409);
    expect(again.body).toMatchObject({ code: 'organisation_not_pending' });
    expect(await platformLog()).toHaveLength(1);
  });

  it('renames a pending Organisation within the subdomain rules, and never an approved one', async () => {
    const operator = await createOperator(testApp);
    const organisationId = await createOrganisation(app(), { subdomain: 'puvodni', status: 'pending' });
    await createOrganisation(app(), { subdomain: 'obsazeno', status: 'pending' });

    expect((await rename(operator.headers, organisationId, 'admin')).body).toMatchObject({
      code: 'subdomain_reserved',
    });
    expect((await rename(operator.headers, organisationId, 'ne--platne')).body).toMatchObject({
      code: 'subdomain_malformed',
    });
    const taken = await rename(operator.headers, organisationId, 'obsazeno');
    expect(taken.status).toBe(409);
    expect(taken.body).toMatchObject({ code: 'subdomain_taken' });

    const renamed = await rename(operator.headers, organisationId, ' Nove-Jmeno ');
    expect(renamed.status).toBe(200);
    expect(renamed.body).toMatchObject({ subdomain: 'nove-jmeno', status: 'pending' });
    expect(await organisationHost(app(), organisationId)).toBe('nove-jmeno.campie.test');
    expect(await platformLog()).toEqual([
      expect.objectContaining({
        action: 'organisation.update',
        target_id: organisationId,
        changes: { subdomain: { old: 'puvodni', new: 'nove-jmeno' } },
      }),
    ]);

    await act(operator.headers, organisationId, 'approve');
    const fixed = await rename(operator.headers, organisationId, 'jeste-jine');
    expect(fixed.status).toBe(409);
    expect(fixed.body).toMatchObject({ code: 'organisation_not_pending' });
  });

  it('rejects a pending Organisation: deleted with its data, its subdomain and its signer free again', async () => {
    const operator = await createOperator(testApp);
    expect((await signUp('pokusnik', 'jana.testovaci@example.com')).status).toBe(204);
    const [signed] = await query<{ id: string }>(`SELECT id FROM organisations WHERE subdomain = 'pokusnik'`);
    const organisationId = signed?.id ?? '';
    const [signer] = await query<{ id: string }>(`SELECT id FROM admins WHERE email = 'jana.testovaci@example.com'`);
    const signerId = signer?.id;
    // A member who belongs to another Organisation as well keeps their account.
    const other = await createOrganisation(app(), { status: 'approved' });
    const member = await createAdmin(app(), { memberOf: [organisationId, other] });

    const rejected = await reject(operator.headers, organisationId);

    expect(rejected.status).toBe(204);
    expect((await list(operator.headers)).body).toEqual([expect.objectContaining({ id: other })]);
    expect(await query(`SELECT count(*)::int AS n FROM camps`)).toEqual([{ n: 0 }]);
    expect(await query(`SELECT email FROM admins ORDER BY email`)).toEqual(
      [{ email: member.email }, { email: operator.email }].toSorted((a, b) => a.email.localeCompare(b.email)),
    );
    expect(await platformLog()).toEqual([
      expect.objectContaining({
        action: 'organisation.remove',
        target_type: 'organisation',
        target_id: organisationId,
        changes: expect.objectContaining({ subdomain: { old: 'pokusnik', new: null } }),
      }),
      expect.objectContaining({ action: 'admin.remove', target_type: 'admin', target_id: signerId, changes: null }),
    ]);

    expect((await signUp('pokusnik', 'jana.testovaci@example.com')).status).toBe(204);
  });

  it('keeps an account that signed for another Organisation, though it belongs nowhere else now', async () => {
    const operator = await createOperator(testApp);
    expect((await signUp('drivejsi', 'zakladatel@example.com')).status).toBe(204);
    const [founder] = await query<{ id: string; organisation_id: string }>(
      `SELECT admin_id AS id, organisation_id FROM memberships`,
    );
    // Another Owner takes over the first Organisation; the founder then helps with a new, pending one.
    await createAdmin(app(), { memberOf: [founder?.organisation_id ?? ''], owner: true });
    await query(`DELETE FROM memberships WHERE admin_id = $1`, [founder?.id]);
    const pending = await createOrganisation(app(), { status: 'pending' });
    await query(`INSERT INTO memberships (organisation_id, admin_id, owner) VALUES ($1, $2, true)`, [
      pending,
      founder?.id,
    ]);

    expect((await reject(operator.headers, pending)).status).toBe(204);

    expect(await query(`SELECT id FROM admins WHERE id = $1`, [founder?.id])).toEqual([{ id: founder?.id }]);
  });

  it('rejects only a pending Organisation', async () => {
    const operator = await createOperator(testApp);
    const organisationId = await createOrganisation(app(), { status: 'approved' });

    const refused = await reject(operator.headers, organisationId);

    expect(refused.status).toBe(409);
    expect(refused.body).toMatchObject({ code: 'organisation_not_pending' });
    expect(await statusOf(organisationId)).toBe('approved');
    expect((await reject(operator.headers, '00000000-0000-7000-8000-000000000000')).status).toBe(404);
  });

  it('suspends an approved Organisation: its subdomain goes offline and its mail stops', async () => {
    const operator = await createOperator(testApp);
    const organisationId = await createOrganisation(app(), { status: 'approved' });
    const owner = await createAdmin(app(), { memberOf: [organisationId], owner: true });
    const publicHeaders = { Host: await organisationHost(app(), organisationId) };

    expect((await http().get('/api/organisation').set(publicHeaders)).status).toBe(200);

    const suspended = await act(operator.headers, organisationId, 'suspend');

    expect(suspended.status).toBe(200);
    expect(suspended.body).toMatchObject({ status: 'suspended' });
    expect(await platformLog()).toEqual([
      expect.objectContaining({
        action: 'organisation.suspend',
        changes: { status: { old: 'approved', new: 'suspended' } },
      }),
    ]);

    const offline = await http().get('/api/organisation').set(publicHeaders);
    expect(offline.status).toBe(403);
    expect(offline.body).toMatchObject({ code: 'organisation_suspended' });

    const invited = await http()
      .post('/api/invitations')
      .set(owner.headers(organisationId))
      .send({
        email: 'nova-vedouci@example.com',
        permissions: Object.fromEntries(PERMISSION_AREAS.map((area) => [area, 'read'])),
      });
    expect(invited.status).toBe(201);
    await jobs().drain();
    expect(mail().sent).toEqual([]);
    expect(await jobs().failed()).toEqual([]);

    const again = await act(operator.headers, organisationId, 'suspend');
    expect(again.status).toBe(409);
    expect(again.body).toMatchObject({ code: 'organisation_not_approved' });
  });

  it('suspends only an approved Organisation', async () => {
    const operator = await createOperator(testApp);
    const organisationId = await createOrganisation(app(), { status: 'pending' });

    expect((await act(operator.headers, organisationId, 'suspend')).body).toMatchObject({
      code: 'organisation_not_approved',
    });
    expect(await statusOf(organisationId)).toBe('pending');
  });

  it("cannot reach any Organisation's own data, not even by entering it", async () => {
    const operator = await createOperator(testApp);
    await createOrganisation(app(), { status: 'pending' });
    expect(await query(`SELECT count(*)::int AS n FROM camps`)).toEqual([{ n: 0 }]);
    expect((await signUp('pokusnik', 'jana.testovaci@example.com')).status).toBe(204);
    expect(await query(`SELECT count(*)::int AS n FROM camps`)).toEqual([{ n: 1 }]);

    expect((await http().get('/api/test-console/camps').set(operator.headers)).text).toBe('0');
    expect((await http().get('/api/test-console/enter').set(operator.headers)).status).toBe(500);
  });

  describe('usage counts', () => {
    const runHousekeeping = async () => {
      await jobs().due(housekeepingJob);

      return jobs().drain();
    };

    // Valid minimal 1x1 PNG bytes for FileService.store().
    const SAMPLE_PNG = Buffer.from(
      '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cf' +
        'c0f01f00050001ff89993d1d0000000049454e44ae426082',
      'hex',
    );
    const SAMPLE_PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n', 'utf8');

    it('aggregates registered/cancelled Participants per Turnus, active Camp modules and stored bytes per Organisation without leaking personal data', async () => {
      clock().set(new Date('2027-05-01T10:00:00.000Z'));
      const operator = await createOperator(testApp);

      const orgA = await createOrganisation(app(), { subdomain: 'tabor-alfa', status: 'approved' });
      const orgB = await createOrganisation(app(), { subdomain: 'tabor-beta', status: 'approved' });

      const campA1 = await createCamp(app(), orgA, 'Letní tábor Alfa');
      const campA2 = await createCamp(app(), orgA, 'Zimní soustředění Alfa');
      const campB1 = await createCamp(app(), orgB, 'Tábor Beta');

      const turnusA1 = await app()
        .get(UnitOfWork)
        .run(orgA, async () => {
          const current = await app().get(CampRepository).getByIdOrThrow(campA1);
          await app()
            .get(CampService)
            .update({ kind: 'system' }, campA1, {
              modules: { ...current.toDto(false).modules, consents: true, healthRecord: true },
            });

          // Camp A2 has a module enabled even though it has no Turnusy yet.
          const currentA2 = await app().get(CampRepository).getByIdOrThrow(campA2);
          await app()
            .get(CampService)
            .update({ kind: 'system' }, campA2, {
              modules: { ...currentA2.toDto(false).modules, campLetters: true },
            });

          const t1 = await app()
            .get(TurnusService)
            .create({ kind: 'system' }, campA1, {
              ...OPEN_TURNUS,
              name: '1. turnus',
              startDate: '2027-07-04',
              endDate: '2027-07-17',
            });
          const t2 = await app()
            .get(TurnusService)
            .create({ kind: 'system' }, campA1, {
              ...OPEN_TURNUS,
              name: '2. turnus',
              startDate: '2027-07-18',
              endDate: '2027-07-31',
            });

          await app().get(FileService).store({ name: 'logo.png', bytes: SAMPLE_PNG });
          await app().get(FileService).store({ name: 'dokument.pdf', bytes: SAMPLE_PDF });

          return { t1: t1.id, t2: t2.id };
        });

      const regA = await submitRegistration(app(), orgA, campA1, {
        turnusId: turnusA1.t1,
        children: [
          { firstName: 'Ema', lastName: 'Tajna', birthDate: '2016-05-01' },
          { firstName: 'Adam', lastName: 'Tajny', birthDate: '2015-08-12' },
          { firstName: 'Klara', lastName: 'Zrusena', birthDate: '2017-01-20' },
        ],
      });

      // Cancel the third Participant so orgA has 2 registered and 1 cancelled on turnus 1, and 0 on turnus 2.
      await app()
        .get(UnitOfWork)
        .run(orgA, async () => {
          const participants = await app().get(RegistrationRepository).listParticipants(regA.id);
          const toCancel = participants.find((participant) => participant.firstName === 'Klara');

          if (toCancel === undefined) {
            throw new Error('Expected Participant to cancel');
          }

          await app().get(RegistrationRepository).cancelParticipants([toCancel.id]);
        });

      // Org B has its own Turnus, 1 registered child, different modules, and only one PDF stored.
      const turnusB1 = await app()
        .get(UnitOfWork)
        .run(orgB, async () => {
          const current = await app().get(CampRepository).getByIdOrThrow(campB1);
          await app()
            .get(CampService)
            .update({ kind: 'system' }, campB1, {
              modules: { ...current.toDto(false).modules, oddily: true, vedouci: true },
            });
          const t1 = await app()
            .get(TurnusService)
            .create({ kind: 'system' }, campB1, {
              ...OPEN_TURNUS,
              name: 'Turnus Beta',
              startDate: '2027-08-01',
              endDate: '2027-08-14',
            });
          await app().get(FileService).store({ name: 'beta.pdf', bytes: SAMPLE_PDF });

          return t1.id;
        });

      await submitRegistration(app(), orgB, campB1, {
        turnusId: turnusB1,
        children: [{ firstName: 'Tomas', lastName: 'Beta', birthDate: '2016-03-03' }],
      });

      // Drain submission jobs (e.g. přihláška PDFs) first so exact stored file byte sum is deterministic.
      await jobs().drain();

      const expectedBytesA = Number(
        (
          await query<{ total: string }>(
            `SELECT coalesce(sum(size), 0)::text AS total FROM files WHERE organisation_id = $1`,
            [orgA],
          )
        )[0]?.total ?? '0',
      );
      const expectedBytesB = Number(
        (
          await query<{ total: string }>(
            `SELECT coalesce(sum(size), 0)::text AS total FROM files WHERE organisation_id = $1`,
            [orgB],
          )
        )[0]?.total ?? '0',
      );
      expect(expectedBytesA).toBeGreaterThanOrEqual(SAMPLE_PNG.length + SAMPLE_PDF.length);
      expect(expectedBytesB).toBeGreaterThanOrEqual(SAMPLE_PDF.length);

      clock().set(new Date('2027-05-01T11:00:00.000Z'));
      await runHousekeeping();

      const response = await list(operator.headers);
      expect(response.status).toBe(200);

      // No personal data anywhere in the console response.
      const serialized = JSON.stringify(response.body);
      expect(serialized).not.toContain('Tajna');
      expect(serialized).not.toContain('Tajny');
      expect(serialized).not.toContain('Zrusena');
      expect(serialized).not.toContain('jana.testovaci@example.com');

      const byId = new Map((response.body as Array<{ id: string; usage: unknown }>).map((row) => [row.id, row.usage]));

      expect(byId.get(orgA)).toEqual({
        registeredParticipants: 2,
        cancelledParticipants: 1,
        activeModules: ['consents', 'healthRecord', 'campLetters'],
        storedFileBytes: expectedBytesA,
        updatedAt: '2027-05-01T11:00:00.000Z',
        turnusy: [
          {
            campId: campA1,
            campName: 'Letní tábor Alfa',
            campModules: ['consents', 'healthRecord'],
            turnusId: turnusA1.t2,
            turnusName: '2. turnus',
            turnusStartDate: '2027-07-18',
            turnusEndDate: '2027-07-31',
            registeredParticipants: 0,
            cancelledParticipants: 0,
          },
          {
            campId: campA1,
            campName: 'Letní tábor Alfa',
            campModules: ['consents', 'healthRecord'],
            turnusId: turnusA1.t1,
            turnusName: '1. turnus',
            turnusStartDate: '2027-07-04',
            turnusEndDate: '2027-07-17',
            registeredParticipants: 2,
            cancelledParticipants: 1,
          },
        ],
      });

      expect(byId.get(orgB)).toEqual({
        registeredParticipants: 1,
        cancelledParticipants: 0,
        activeModules: ['oddily', 'vedouci'],
        storedFileBytes: expectedBytesB,
        updatedAt: '2027-05-01T11:00:00.000Z',
        turnusy: [
          {
            campId: campB1,
            campName: 'Tábor Beta',
            campModules: ['oddily', 'vedouci'],
            turnusId: turnusB1,
            turnusName: 'Turnus Beta',
            turnusStartDate: '2027-08-01',
            turnusEndDate: '2027-08-14',
            registeredParticipants: 1,
            cancelledParticipants: 0,
          },
        ],
      });

      // Remove Turnus 2 (empty) and disable campLetters on Camp A2; next housekeeping removes stale row and updates modules.
      await app()
        .get(UnitOfWork)
        .run(orgA, async () => {
          await app().get(TurnusService).remove({ kind: 'system' }, turnusA1.t2);
          const currentA2 = await app().get(CampRepository).getByIdOrThrow(campA2);
          await app()
            .get(CampService)
            .update({ kind: 'system' }, campA2, {
              modules: { ...currentA2.toDto(false).modules, campLetters: false },
            });
        });

      clock().set(new Date('2027-05-01T12:00:00.000Z'));
      await runHousekeeping();

      const updated = await list(operator.headers);
      const updatedA = (updated.body as Array<{ id: string; usage: unknown }>).find((row) => row.id === orgA)?.usage;

      expect(updatedA).toEqual({
        registeredParticipants: 2,
        cancelledParticipants: 1,
        activeModules: ['consents', 'healthRecord'],
        storedFileBytes: expectedBytesA,
        updatedAt: '2027-05-01T12:00:00.000Z',
        turnusy: [
          {
            campId: campA1,
            campName: 'Letní tábor Alfa',
            campModules: ['consents', 'healthRecord'],
            turnusId: turnusA1.t1,
            turnusName: '1. turnus',
            turnusStartDate: '2027-07-04',
            turnusEndDate: '2027-07-17',
            registeredParticipants: 2,
            cancelledParticipants: 1,
          },
        ],
      });
    });

    it('deletes usage summary rows via cascade when rejecting a pending Organisation without touching others', async () => {
      const operator = await createOperator(testApp);
      const pending = await createOrganisation(app(), { subdomain: 'cekajici-org', status: 'pending' });
      const approved = await createOrganisation(app(), { subdomain: 'schvalena-org', status: 'approved' });

      const pendingCamp = await createCamp(app(), pending, 'Čekající tábor');
      const approvedCamp = await createCamp(app(), approved, 'Schválený tábor');
      await app()
        .get(UnitOfWork)
        .run(pending, () => app().get(TurnusService).create({ kind: 'system' }, pendingCamp, OPEN_TURNUS));
      await app()
        .get(UnitOfWork)
        .run(approved, () => app().get(TurnusService).create({ kind: 'system' }, approvedCamp, OPEN_TURNUS));

      await runHousekeeping();

      expect(
        await query<{ count: number }>(
          `SELECT count(*)::int AS count FROM organisation_usage_turnusy WHERE organisation_id = $1`,
          [pending],
        ),
      ).toEqual([{ count: 1 }]);
      expect(
        await query<{ count: number }>(
          `SELECT count(*)::int AS count FROM organisation_usage_totals WHERE organisation_id = $1`,
          [pending],
        ),
      ).toEqual([{ count: 1 }]);

      expect((await reject(operator.headers, pending)).status).toBe(204);

      expect(
        await query<{ count: number }>(
          `SELECT count(*)::int AS count FROM organisation_usage_turnusy WHERE organisation_id = $1`,
          [pending],
        ),
      ).toEqual([{ count: 0 }]);
      expect(
        await query<{ count: number }>(
          `SELECT count(*)::int AS count FROM organisation_usage_totals WHERE organisation_id = $1`,
          [pending],
        ),
      ).toEqual([{ count: 0 }]);
      expect(
        await query<{ count: number }>(
          `SELECT count(*)::int AS count FROM organisation_usage_turnusy WHERE organisation_id = $1`,
          [approved],
        ),
      ).toEqual([{ count: 1 }]);

      // Removing the last Turnus of an Organisation clears its turnus usage rows cleanly on next housekeeping.
      const [approvedTurnus] = await query<{ id: string }>(`SELECT id FROM turnusy WHERE organisation_id = $1`, [
        approved,
      ]);
      await app()
        .get(UnitOfWork)
        .run(approved, () =>
          app()
            .get(TurnusService)
            .remove({ kind: 'system' }, approvedTurnus?.id ?? ''),
        );

      await runHousekeeping();

      expect(
        await query<{ count: number }>(
          `SELECT count(*)::int AS count FROM organisation_usage_turnusy WHERE organisation_id = $1`,
          [approved],
        ),
      ).toEqual([{ count: 0 }]);
      expect(
        await query<{ count: number }>(
          `SELECT count(*)::int AS count FROM organisation_usage_totals WHERE organisation_id = $1`,
          [approved],
        ),
      ).toEqual([{ count: 1 }]);
    });

    it('skips cleanly without failing when a queued housekeeping job runs after a pending Organisation is rejected', async () => {
      const operator = await createOperator(testApp);
      const pending = await createOrganisation(app(), { subdomain: 'brzy-zamitnuta', status: 'pending' });

      // Simulate tidyPlatform having enqueued housekeeping.organisation before the operator rejects it.
      await jobs().add(organisationHousekeepingJob.name, { organisationId: pending, payload: {} });
      expect((await reject(operator.headers, pending)).status).toBe(204);

      const attempts = await jobs().drain();

      expect(attempts).toEqual([{ job: organisationHousekeepingJob.name, outcome: 'completed' }]);
      expect(await jobs().failed()).toEqual([]);
      expect(
        await query<{ count: number }>(
          `SELECT count(*)::int AS count FROM organisation_usage_totals WHERE organisation_id = $1`,
          [pending],
        ),
      ).toEqual([{ count: 0 }]);
    });

    it('refuses reading platform usage summaries from an Organisation unit of work', async () => {
      const orgId = await createOrganisation(app(), { subdomain: 'cteni-zakazano', status: 'approved' });

      await expect(
        app()
          .get(UnitOfWork)
          .run(orgId, () => app().get(OrganisationUsageRepository).listAll()),
      ).rejects.toThrow('Platform usage summaries cannot be read from an Organisation unit of work');

      await expect(
        app()
          .get(UnitOfWork)
          .run(orgId, () => app().get(OrganisationUsageRepository).getOf(orgId)),
      ).rejects.toThrow('Platform usage summaries cannot be read from an Organisation unit of work');
    });
  });
});
