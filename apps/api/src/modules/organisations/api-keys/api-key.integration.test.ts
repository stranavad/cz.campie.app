import { Controller, Get, Post } from '@nestjs/common';
import { beforeEach, describe, expect, it } from 'vitest';

import { Access } from '../../../core/access/access.decorator.ts';
import { RequestApiKey } from '../../../core/access/request-actor.decorator.ts';
import type { ApiKeyScope } from '../../../core/access/request-scope.ts';
import { CampRepository } from '../../../repositories/camps/camp/camp.repository.ts';
import { createAdmin, createCamp, createOrganisation, type RequestHeaders } from '../../../testing/fixtures.ts';
import { withClient } from '../../../testing/services/postgres.ts';
import { useTestApp } from '../../../testing/test-app.ts';

@Access('api-key')
@Controller('v1-probe')
class ApiKeyProbeController {
  constructor(private readonly camps: CampRepository) {}

  @Get()
  public async read(@RequestApiKey() apiKey: ApiKeyScope) {
    const camps = await this.camps.list();

    return {
      apiKey,
      campIds: camps.map((camp) => camp.id),
    };
  }

  @Post()
  public async mutate(@RequestApiKey() apiKey: ApiKeyScope) {
    return { ok: true, clientIp: apiKey.clientIp };
  }
}

describe('api keys management', () => {
  const { app, http, database, expectIsolated, expectPermission } = useTestApp();

  let organisationId: string;
  let owner: RequestHeaders;

  const query = <T>(sql: string, values: unknown[] = []) =>
    withClient(database().ownerUrl, async (client) => (await client.query(sql, values)).rows as T[]);

  beforeEach(async () => {
    organisationId = await createOrganisation(app());
    owner = (await createAdmin(app(), { memberOf: [organisationId], owner: true })).headers(organisationId);
  });

  it('creates, lists, updates and revokes keys while exposing the secret once and auditing every action', async () => {
    const created = await http()
      .post('/api/organisation/api-keys')
      .set(owner)
      .send({
        name: 'Web tábora',
        allowedReturnOrigins: ['https://Tabor.example.cz:443', 'http://localhost:4321'],
      })
      .expect(201);

    expect(created.body.name).toBe('Web tábora');
    expect(created.body.secret).toMatch(/^cmp_[A-Za-z0-9_-]{32,}$/);
    expect(created.body.keyPrefix).toBe(created.body.secret.slice(0, 12));
    expect(created.body.allowedReturnOrigins).toEqual(['https://tabor.example.cz', 'http://localhost:4321']);
    expect(created.body.lastUsedAt).toBeNull();
    expect(created.body.revokedAt).toBeNull();

    const secret: string = created.body.secret;
    const keyId: string = created.body.id;

    // Plaintext secret is never persisted in DB or returned by GET.
    const [dbRow] = await query<{ key_hash: string; key_prefix: string }>(
      'SELECT key_hash, key_prefix FROM api_keys WHERE id = $1',
      [keyId],
    );
    expect(dbRow?.key_hash).toHaveLength(64);
    expect(dbRow?.key_hash).not.toContain(secret);
    expect(dbRow?.key_prefix).toBe(secret.slice(0, 12));

    const listed = await http().get('/api/organisation/api-keys').set(owner).expect(200);
    expect(listed.body).toHaveLength(1);
    expect(listed.body[0].secret).toBeUndefined();
    expect(listed.body[0].keyHash).toBeUndefined();

    const updated = await http()
      .patch(`/api/organisation/api-keys/${keyId}`)
      .set(owner)
      .send({ name: 'Web tábora produkce', allowedReturnOrigins: ['https://tabor.example.cz'] })
      .expect(200);
    expect(updated.body.name).toBe('Web tábora produkce');
    expect(updated.body.allowedReturnOrigins).toEqual(['https://tabor.example.cz']);

    const revoked = await http().delete(`/api/organisation/api-keys/${keyId}`).set(owner).expect(200);
    expect(revoked.body.revokedAt).not.toBeNull();

    // Revoked keys cannot be edited or revoked again.
    const editRevoked = await http()
      .patch(`/api/organisation/api-keys/${keyId}`)
      .set(owner)
      .send({ name: 'Nelze' })
      .expect(409);
    expect(editRevoked.body.code).toBe('api_key_revoked');

    const revokeAgain = await http().delete(`/api/organisation/api-keys/${keyId}`).set(owner).expect(409);
    expect(revokeAgain.body.code).toBe('api_key_revoked');

    const audits = await query<{ action: string; changes: unknown }>(
      'SELECT action, changes FROM audit_entries ORDER BY occurred_at, id',
    );
    expect(audits.map((entry) => entry.action)).toEqual(['api_key.create', 'api_key.update', 'api_key.revoke']);
    expect(JSON.stringify(audits)).not.toContain(secret);
    expect(JSON.stringify(audits)).not.toContain(dbRow?.key_hash ?? '');
  });

  it('rejects malformed, wildcard, path, javascript and plain http origins', async () => {
    for (const bad of [
      'https://tabor.example.cz/platba',
      'https://tabor.example.cz/',
      'https://*.example.cz',
      'javascript:alert(1)',
      'http://tabor.example.cz',
    ]) {
      const response = await http()
        .post('/api/organisation/api-keys')
        .set(owner)
        .send({ name: 'Bad origin', allowedReturnOrigins: [bad] })
        .expect(400);
      expect(response.body.code).toBe('api_key_origin_invalid');
    }
  });

  it('restricts management to Owners and isolates Organisations', async () => {
    const created = await http()
      .post('/api/organisation/api-keys')
      .set(owner)
      .send({ name: 'Klíč A', allowedReturnOrigins: [] })
      .expect(201);
    const keyId: string = created.body.id;

    await expectPermission(['owner'], organisationId, (headers) =>
      http().get('/api/organisation/api-keys').set(headers),
    );
    await expectPermission(['owner'], organisationId, (headers) =>
      http().post('/api/organisation/api-keys').set(headers).send({ name: 'Nový', allowedReturnOrigins: [] }),
    );
    await expectPermission(['owner'], organisationId, (headers) =>
      http().patch(`/api/organisation/api-keys/${keyId}`).set(headers).send({ name: 'Upravený' }),
    );
    await expectPermission(['owner'], organisationId, (headers) =>
      http().delete(`/api/organisation/api-keys/${keyId}`).set(headers),
    );

    const otherId = await createOrganisation(app());
    const otherOwner = (await createAdmin(app(), { memberOf: [otherId], owner: true })).headers(otherId);

    // Other Organisation's Owner cannot see, edit or revoke Organisation A's key.
    const otherList = await http().get('/api/organisation/api-keys').set(otherOwner).expect(200);
    expect(otherList.body).toEqual([]);

    await expectIsolated(() =>
      http().patch(`/api/organisation/api-keys/${keyId}`).set(otherOwner).send({ name: 'Cizí' }),
    );
    await expectIsolated(() => http().delete(`/api/organisation/api-keys/${keyId}`).set(otherOwner));
  });
});

describe('api-key bearer access, X-Client-Ip, lastUsedAt and rate limits', () => {
  const { app, http, clock } = useTestApp({
    controllers: [ApiKeyProbeController],
    env: { API_KEY_LIMIT_PER_KEY: '3' },
  });

  it('resolves the key Organisation into RLS, skips CSRF, emits no CORS, and isolates tenants', async () => {
    const orgA = await createOrganisation(app());
    const orgB = await createOrganisation(app());
    const campA = await createCamp(app(), orgA, 'Tábor A');
    await createCamp(app(), orgB, 'Tábor B');

    const ownerA = (await createAdmin(app(), { memberOf: [orgA], owner: true })).headers(orgA);
    const created = await http()
      .post('/api/organisation/api-keys')
      .set(ownerA)
      .send({ name: 'Klíč A', allowedReturnOrigins: ['https://tabor-a.example.cz'] })
      .expect(201);
    const secret: string = created.body.secret;

    const read = await http()
      .get('/api/v1-probe')
      .set('Authorization', `Bearer ${secret}`)
      .set('Origin', 'https://tabor-a.example.cz')
      .expect(200);

    expect(read.headers['access-control-allow-origin']).toBeUndefined();
    expect(read.body.campIds).toEqual([campA]);
    expect(read.body.apiKey).toMatchObject({
      id: created.body.id,
      name: 'Klíč A',
      allowedReturnOrigins: ['https://tabor-a.example.cz'],
    });

    // POST succeeds without any CSRF header or cookie and parses X-Client-Ip.
    const mutated = await http()
      .post('/api/v1-probe')
      .set('Authorization', `Bearer ${secret}`)
      .set('X-Client-Ip', '198.51.100.42')
      .expect(201);
    expect(mutated.body).toEqual({ ok: true, clientIp: '198.51.100.42' });

    // Invalid X-Client-Ip is rejected cleanly with 400.
    const invalidIp = await http()
      .get('/api/v1-probe')
      .set('Authorization', `Bearer ${secret}`)
      .set('X-Client-Ip', '198.51.100.42, 203.0.113.1')
      .expect(400);
    expect(invalidIp.body.code).toBe('client_ip_invalid');
  });

  it('rejects missing, unknown, revoked keys and pending or suspended Organisations', async () => {
    const pendingOrg = await createOrganisation(app(), { status: 'pending' });
    const suspendedOrg = await createOrganisation(app(), { status: 'suspended' });
    const approvedOrg = await createOrganisation(app(), { status: 'approved' });

    const pendingOwner = (await createAdmin(app(), { memberOf: [pendingOrg], owner: true })).headers(pendingOrg);
    const suspendedOwner = (await createAdmin(app(), { memberOf: [suspendedOrg], owner: true })).headers(suspendedOrg);
    const approvedOwner = (await createAdmin(app(), { memberOf: [approvedOrg], owner: true })).headers(approvedOrg);

    const pendingKey = (
      await http().post('/api/organisation/api-keys').set(pendingOwner).send({ name: 'Pending' }).expect(201)
    ).body.secret as string;
    const suspendedKey = (
      await http().post('/api/organisation/api-keys').set(suspendedOwner).send({ name: 'Suspended' }).expect(201)
    ).body.secret as string;
    const approvedCreated = (
      await http().post('/api/organisation/api-keys').set(approvedOwner).send({ name: 'Approved' }).expect(201)
    ).body;

    expect((await http().get('/api/v1-probe').expect(401)).body.code).toBe('api_key_invalid');
    expect(
      (await http().get('/api/v1-probe').set('Authorization', 'Bearer cmp_does_not_exist').expect(401)).body.code,
    ).toBe('api_key_invalid');

    expect((await http().get('/api/v1-probe').set('Authorization', `Bearer ${pendingKey}`).expect(403)).body.code).toBe(
      'organisation_not_approved',
    );
    expect(
      (await http().get('/api/v1-probe').set('Authorization', `Bearer ${suspendedKey}`).expect(403)).body.code,
    ).toBe('organisation_suspended');

    await http().delete(`/api/organisation/api-keys/${approvedCreated.id}`).set(approvedOwner).expect(200);
    expect(
      (await http().get('/api/v1-probe').set('Authorization', `Bearer ${approvedCreated.secret}`).expect(401)).body
        .code,
    ).toBe('api_key_invalid');
  });

  it('throttles lastUsedAt updates and enforces per-key rate limits even when X-Client-Ip rotates', async () => {
    const orgId = await createOrganisation(app());
    const owner = (await createAdmin(app(), { memberOf: [orgId], owner: true })).headers(orgId);
    const created = (
      await http().post('/api/organisation/api-keys').set(owner).send({ name: 'Rate limited' }).expect(201)
    ).body;
    const secret: string = created.secret;

    const firstTime = clock().now().toISOString();
    await http()
      .get('/api/v1-probe')
      .set('Authorization', `Bearer ${secret}`)
      .set('X-Client-Ip', '198.51.100.1')
      .expect(200);

    const afterFirst = (await http().get('/api/organisation/api-keys').set(owner).expect(200)).body[0];
    expect(afterFirst.lastUsedAt).toBe(firstTime);

    // Within 5 minutes, lastUsedAt is not rewritten.
    clock().advance(2 * 60 * 1000);
    await http()
      .get('/api/v1-probe')
      .set('Authorization', `Bearer ${secret}`)
      .set('X-Client-Ip', '198.51.100.2')
      .expect(200);
    const afterSecond = (await http().get('/api/organisation/api-keys').set(owner).expect(200)).body[0];
    expect(afterSecond.lastUsedAt).toBe(firstTime);

    // After >= 5 minutes, lastUsedAt updates.
    clock().advance(4 * 60 * 1000);
    const thirdTime = clock().now().toISOString();
    await http()
      .get('/api/v1-probe')
      .set('Authorization', `Bearer ${secret}`)
      .set('X-Client-Ip', '198.51.100.3')
      .expect(200);
    const afterThird = (await http().get('/api/organisation/api-keys').set(owner).expect(200)).body[0];
    expect(afterThird.lastUsedAt).toBe(thirdTime);

    // 4th request exceeds API_KEY_LIMIT_PER_KEY=3 even with a brand new X-Client-Ip.
    const throttled = await http()
      .get('/api/v1-probe')
      .set('Authorization', `Bearer ${secret}`)
      .set('X-Client-Ip', '198.51.100.4')
      .expect(429);
    expect(throttled.body.code).toBe('requests_throttled');
  });
});
