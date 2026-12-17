import { beforeEach, describe, expect, it } from 'vitest';

import { createAdmin, createOrganisation, organisationHost, type RequestHeaders } from '../../../testing/fixtures.ts';
import { withClient } from '../../../testing/services/postgres.ts';
import { useTestApp } from '../../../testing/test-app.ts';

const SECRET = 'comgate-test-secret-1';

describe('payment gateway keys', () => {
  const { app, http, database, payments, expectIsolated, expectPermission } = useTestApp();

  let organisationId: string;
  let host: string;
  let owner: RequestHeaders;

  const query = <T>(sql: string, values: unknown[] = []) =>
    withClient(database().ownerUrl, async (client) => (await client.query(sql, values)).rows as T[]);
  const setKeys = (headers: RequestHeaders, body: object = { merchantId: '123456', secret: SECRET }) =>
    http().put('/api/organisation-settings/payment-gateway').set(headers).send(body);
  const testConnection = (headers: RequestHeaders) =>
    http().post('/api/organisation-settings/payment-gateway/test-connection').set(headers);
  const createTestPayment = (headers: RequestHeaders) =>
    http().post('/api/organisation-settings/payment-gateway/test-payment').set(headers);

  beforeEach(async () => {
    organisationId = await createOrganisation(app());
    host = await organisationHost(app(), organisationId);
    owner = (await createAdmin(app(), { memberOf: [organisationId], owner: true })).headers(organisationId);
  });

  it('stores the keys encrypted, returns the Comgate setup URLs, and never shows or audits the secret', async () => {
    const saved = await setKeys(owner);
    const shown = await http().get('/api/organisation-settings/payment-gateway').set(owner);
    const expectedUrls = {
      returnUrl: `https://${host}/platba?id=\${id}`,
      webhookUrl: `https://app.campie.test/api/webhooks/comgate/${organisationId}`,
    };

    expect(saved.body).toEqual({ merchantId: '123456', ...expectedUrls });
    expect(shown.body).toEqual({ merchantId: '123456', ...expectedUrls });
    const [row] = await query<{ secret: Buffer }>('SELECT secret FROM payment_gateway_accounts');
    expect(row?.secret.toString('latin1')).not.toContain(SECRET);
    const audit = await query<{ action: string; changes: unknown }>('SELECT action, changes FROM audit_entries');
    expect(audit.map(({ action }) => action)).toEqual(['payment_gateway.update']);
    expect(JSON.stringify(audit)).not.toContain(SECRET);
  });

  it('removes the keys, which leaves bank transfer only', async () => {
    await setKeys(owner);

    const removed = await http().delete('/api/organisation-settings/payment-gateway').set(owner);

    expect(removed.body).toEqual({
      merchantId: null,
      returnUrl: `https://${host}/platba?id=\${id}`,
      webhookUrl: `https://app.campie.test/api/webhooks/comgate/${organisationId}`,
    });
    expect(await query('SELECT FROM payment_gateway_accounts')).toEqual([]);
    expect(await query(`SELECT FROM audit_entries WHERE action = 'payment_gateway.remove'`)).toHaveLength(1);
  });

  it('refuses a merchant id Comgate never issues', async () => {
    expect((await setKeys(owner, { merchantId: 'abc', secret: SECRET })).status).toBe(400);
  });

  it('verifies the saved credentials against Comgate and reports rejection cleanly', async () => {
    expect((await testConnection(owner)).status).toBe(409);

    await setKeys(owner);
    const ok = await testConnection(owner);
    expect(ok.status).toBe(200);
    expect(ok.body).toEqual({ ok: true, methodCount: 2 });

    payments().invalidCredentials = true;
    const rejected = await testConnection(owner);
    expect(rejected.status).toBe(200);
    expect(rejected.body).toEqual({ ok: false, reason: 'invalid_credentials' });
  });

  it('creates a 1 CZK sandbox test payment without touching any Registration ledger', async () => {
    expect((await createTestPayment(owner)).status).toBe(409);

    await setKeys(owner);
    const created = await createTestPayment(owner);
    expect(created.status).toBe(201);
    expect(created.body.redirectUrl).toMatch(/^https:/);
    expect(payments().testPaymentsCreated).toHaveLength(1);
    expect(payments().testPaymentsCreated[0]?.input).toMatchObject({
      credentials: { merchantId: '123456', secret: SECRET },
      amountCzk: 1,
      returnUrl: 'https://app.campie.test/nastaveni',
    });
    expect(await query('SELECT FROM card_payments')).toEqual([]);
    expect(await query('SELECT FROM payments')).toEqual([]);

    payments().failing = true;
    const failed = await createTestPayment(owner);
    expect(failed.status).toBe(503);
    expect(failed.body.code).toBe('payment_gateway_test_failed');
  });

  it('is for Owners only, and keeps another Organisation away', async () => {
    const otherId = await createOrganisation(app());
    const otherOwner = await createAdmin(app(), { memberOf: [otherId], owner: true });

    await expectPermission(['owner'], organisationId, (headers) => setKeys(headers));
    await expectIsolated(() => setKeys(otherOwner.headers(organisationId)));

    await setKeys(owner);
    await expectPermission(['owner'], organisationId, (headers) => testConnection(headers));
    await expectIsolated(() => testConnection(otherOwner.headers(organisationId)));
    await expectPermission(['owner'], organisationId, (headers) => createTestPayment(headers));
    await expectIsolated(() => createTestPayment(otherOwner.headers(organisationId)));
  });
});
