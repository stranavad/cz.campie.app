import { beforeEach, describe, expect, it } from 'vitest';

import { ACCESS_HEADERS } from '@repo/schema/shared';
import { MAX_WEBHOOKS_PER_ORGANISATION, WEBHOOK_SECRET_ROTATION_WINDOW_MS } from '@repo/schema/webhooks';

import { createAdmin, createCamp, createOrganisation, signIn, type RequestHeaders } from '../../../testing/fixtures.ts';
import { createOperator } from '../../../testing/operator.ts';
import { withClient } from '../../../testing/services/postgres.ts';
import { useTestApp } from '../../../testing/test-app.ts';

const VALID_URL = 'https://hooks.example.cz/campie';

describe('webhooks management', () => {
  const testApp = useTestApp();
  const { app, http, clock, database, jobs, mail, expectIsolated, expectPermission } = testApp;

  let organisationId: string;
  let campId: string;
  let owner: RequestHeaders;
  let ownerId: string;
  let ownerEmail: string;

  const query = <T>(sql: string, values: unknown[] = []) =>
    withClient(database().ownerUrl, async (client) => (await client.query(sql, values)).rows as T[]);

  beforeEach(async () => {
    clock().set(new Date('2027-04-10T10:00:00.000Z'));
    organisationId = await createOrganisation(app());
    campId = await createCamp(app(), organisationId, 'Letní tábor', 'letni-tabor');
    const createdOwner = await createAdmin(app(), { memberOf: [organisationId], owner: true });
    owner = createdOwner.headers(organisationId);
    ownerId = createdOwner.id;
    ownerEmail = createdOwner.email;
  });

  it('supports full CRUD, one-time secret reveal, encryption at rest, 24h rotation, custom headers, and audit', async () => {
    const created = await http()
      .post('/api/organisation/webhooks')
      .set(owner)
      .send({
        name: 'n8n Registrace',
        url: 'https://Hooks.Example.CZ:443/campie/events',
        campIds: [campId],
        events: ['registration.created', 'payment.recorded'],
        payloadLevel: 'standard',
        includeDownloadUrls: false,
        customHeaders: [
          { name: 'Authorization', value: 'Bearer super-secret-n8n-token' },
          { name: 'X-Source', value: 'campie-prod' },
        ],
      })
      .expect(201);

    const secret: string = created.body.secret;
    const webhookId: string = created.body.webhook.id;

    expect(secret).toMatch(/^whsec_[A-Za-z0-9+/=]{40,}$/);
    expect(created.body.webhook).toMatchObject({
      name: 'n8n Registrace',
      url: 'https://hooks.example.cz/campie/events',
      enabled: true,
      campIds: [campId],
      events: ['registration.created', 'payment.recorded'],
      payloadLevel: 'standard',
      includeDownloadUrls: false,
      customHeaderNames: ['Authorization', 'X-Source'],
      secretPrefix: secret.slice(0, 12),
      previousSecretExpiresAt: null,
      consecutiveFailures: 0,
      autoPausedAt: null,
      lastDelivery: null,
    });

    // Secrets and custom header values are encrypted at rest and never stored in plaintext.
    const [dbRow] = await query<{
      secret_encrypted: Buffer;
      previous_secret_encrypted: Buffer | null;
      custom_headers_encrypted: Buffer | null;
      custom_header_names: string[];
    }>(
      'SELECT secret_encrypted, previous_secret_encrypted, custom_headers_encrypted, custom_header_names FROM webhooks WHERE id = $1',
      [webhookId],
    );
    expect(dbRow).toBeDefined();
    expect(dbRow?.secret_encrypted.toString('utf8')).not.toContain(secret);
    expect(dbRow?.custom_headers_encrypted?.toString('utf8')).not.toContain('super-secret-n8n-token');
    expect(dbRow?.custom_header_names).toEqual(['Authorization', 'X-Source']);

    // GET never returns plaintext secret or custom header values.
    const listed = await http().get('/api/organisation/webhooks').set(owner).expect(200);
    expect(listed.body).toHaveLength(1);
    expect(listed.body[0].secret).toBeUndefined();
    expect(JSON.stringify(listed.body)).not.toContain(secret);
    expect(JSON.stringify(listed.body)).not.toContain('super-secret-n8n-token');

    // Update omitting customHeaders preserves existing encrypted custom headers.
    const updated = await http()
      .patch(`/api/organisation/webhooks/${webhookId}`)
      .set(owner)
      .send({ name: 'n8n Hlavní', campIds: null })
      .expect(200);
    expect(updated.body.name).toBe('n8n Hlavní');
    expect(updated.body.campIds).toBeNull();
    expect(updated.body.customHeaderNames).toEqual(['Authorization', 'X-Source']);

    // Simulate auto-pause and verify re-enabling resets consecutiveFailures and autoPausedAt.
    await query('UPDATE webhooks SET enabled = false, consecutive_failures = 20, auto_paused_at = $1 WHERE id = $2', [
      clock().now(),
      webhookId,
    ]);
    const reenabled = await http()
      .patch(`/api/organisation/webhooks/${webhookId}`)
      .set(owner)
      .send({ enabled: true, customHeaders: [] })
      .expect(200);
    expect(reenabled.body.enabled).toBe(true);
    expect(reenabled.body.consecutiveFailures).toBe(0);
    expect(reenabled.body.autoPausedAt).toBeNull();
    expect(reenabled.body.customHeaderNames).toEqual([]);

    // Rotate secret: returns new secret once and opens a 24-hour dual-secret window.
    const rotated = await http().post(`/api/organisation/webhooks/${webhookId}/rotate-secret`).set(owner).expect(200);
    const rotatedSecret: string = rotated.body.secret;
    expect(rotatedSecret).toMatch(/^whsec_/);
    expect(rotatedSecret).not.toBe(secret);
    expect(rotated.body.webhook.secretPrefix).toBe(rotatedSecret.slice(0, 12));
    expect(rotated.body.webhook.previousSecretExpiresAt).toBe(
      new Date(clock().now().getTime() + WEBHOOK_SECRET_ROTATION_WINDOW_MS).toISOString(),
    );

    // Revoke previous secret immediately clears both encrypted previous secret and expiry.
    const revoked = await http()
      .post(`/api/organisation/webhooks/${webhookId}/revoke-previous-secret`)
      .set(owner)
      .expect(200);
    expect(revoked.body.previousSecretExpiresAt).toBeNull();

    // Calling revoke again when no previous secret exists returns 409 webhook_previous_secret_absent.
    const revokeAgain = await http()
      .post(`/api/organisation/webhooks/${webhookId}/revoke-previous-secret`)
      .set(owner)
      .expect(409);
    expect(revokeAgain.body.code).toBe('webhook_previous_secret_absent');

    const [afterRevoke] = await query<{
      previous_secret_encrypted: Buffer | null;
      previous_secret_expires_at: Date | null;
    }>('SELECT previous_secret_encrypted, previous_secret_expires_at FROM webhooks WHERE id = $1', [webhookId]);
    expect(afterRevoke?.previous_secret_encrypted).toBeNull();
    expect(afterRevoke?.previous_secret_expires_at).toBeNull();

    // Rotate again and verify previousSecretExpiresAt becomes null automatically once 24h elapses.
    await http().post(`/api/organisation/webhooks/${webhookId}/rotate-secret`).set(owner).expect(200);
    clock().advance(WEBHOOK_SECRET_ROTATION_WINDOW_MS + 1000);
    // Re-sign in because admin sessions expire after 12 hours.
    const refreshedOwner = { ...(await signIn(app(), ownerId)), [ACCESS_HEADERS.organisation]: organisationId };
    const afterExpiry = await http().get('/api/organisation/webhooks').set(refreshedOwner).expect(200);
    expect(afterExpiry.body[0].previousSecretExpiresAt).toBeNull();

    // Seed pending/retrying deliveries and verify deleting the Webhook removes everything cleanly.
    await query(
      `INSERT INTO webhook_deliveries (organisation_id, webhook_id, event_id, event_type, actor_kind, target_type, target_id, payload_level, included_download_urls, status, attempts, created_at)
       VALUES
         ($1, $2, uuidv7(), 'registration.created', 'guardian', 'registration', uuidv7(), 'standard', false, 'pending', 0, $3),
         ($1, $2, uuidv7(), 'payment.recorded', 'gateway', 'registration', uuidv7(), 'standard', false, 'retrying', 2, $3)`,
      [organisationId, webhookId, clock().now()],
    );

    // Delete Webhook cleanly.
    await http().delete(`/api/organisation/webhooks/${webhookId}`).set(refreshedOwner).expect(204);
    expect((await http().get('/api/organisation/webhooks').set(refreshedOwner).expect(200)).body).toEqual([]);
    expect(await query('SELECT id FROM webhook_deliveries WHERE webhook_id = $1', [webhookId])).toEqual([]);

    // Audit entries exist for every lifecycle action and never leak secrets or custom header values.
    const audits = await query<{ action: string; changes: unknown; encrypted_fields: string[] }>(
      `SELECT action, changes, encrypted_fields FROM audit_entries WHERE action LIKE 'webhook.%' ORDER BY occurred_at, id`,
    );
    expect(audits.map((entry) => entry.action)).toEqual([
      'webhook.create',
      'webhook.update',
      'webhook.update',
      'webhook.secret_rotate',
      'webhook.previous_secret_revoke',
      'webhook.secret_rotate',
      'webhook.delete',
    ]);
    const serializedAudits = JSON.stringify(audits);
    expect(serializedAudits).not.toContain(secret);
    expect(serializedAudits).not.toContain(rotatedSecret);
    expect(serializedAudits).not.toContain('super-secret-n8n-token');
  });

  it('enforces the 10-Webhook cap, URL/header validation, and Camp ownership', async () => {
    // Invalid URLs rejected.
    for (const badUrl of [
      'http://hooks.example.cz/hook',
      'http://localhost:3000/hook',
      'https://localhost/hook',
      'https://127.0.0.1/hook',
      'https://[::1]/hook',
      'https://hooks.example.cz:8443/hook',
      'https://user:pass@hooks.example.cz/hook',
    ]) {
      const res = await http()
        .post('/api/organisation/webhooks')
        .set(owner)
        .send({ name: 'Bad URL', url: badUrl, events: ['registration.created'] })
        .expect(400);
      expect(res.body.code).toBe('webhook_url_invalid');
    }

    // Reserved or CRLF custom headers rejected.
    const badHeader = await http()
      .post('/api/organisation/webhooks')
      .set(owner)
      .send({
        name: 'Bad header',
        url: VALID_URL,
        events: ['registration.created'],
        customHeaders: [{ name: 'webhook-signature', value: 'forged' }],
      })
      .expect(400);
    expect(badHeader.body.code).toBe('webhook_headers_invalid');

    // Camp from another Organisation is rejected cleanly.
    const otherOrgId = await createOrganisation(app());
    const otherCampId = await createCamp(app(), otherOrgId, 'Cizí tábor', 'cizi-tabor');
    const foreignCamp = await http()
      .post('/api/organisation/webhooks')
      .set(owner)
      .send({
        name: 'Foreign camp',
        url: VALID_URL,
        campIds: [otherCampId],
        events: ['registration.created'],
      })
      .expect(400);
    expect(foreignCamp.body.code).toBe('webhook_camp_not_found');

    // Cap of 10 Webhooks per Organisation.
    for (let i = 0; i < MAX_WEBHOOKS_PER_ORGANISATION; i++) {
      await http()
        .post('/api/organisation/webhooks')
        .set(owner)
        .send({ name: `Webhook ${i + 1}`, url: VALID_URL, events: ['registration.created'] })
        .expect(201);
    }

    const eleventh = await http()
      .post('/api/organisation/webhooks')
      .set(owner)
      .send({ name: 'Webhook 11', url: VALID_URL, events: ['registration.created'] })
      .expect(409);
    expect(eleventh.body.code).toBe('webhook_limit_reached');
  });

  it('requires external transfer acknowledgment and emails every Owner when full or download URLs are enabled', async () => {
    const secondOwner = await createAdmin(app(), { memberOf: [organisationId], owner: true });

    // Create with full without ack -> 400.
    const refusedFull = await http()
      .post('/api/organisation/webhooks')
      .set(owner)
      .send({
        name: 'Citlivý webhook',
        url: VALID_URL,
        events: ['health_record.completed'],
        payloadLevel: 'full',
      })
      .expect(400);
    expect(refusedFull.body.code).toBe('webhook_external_transfer_ack_required');

    // Create with includeDownloadUrls without ack (even on minimal) -> 400.
    const refusedUrls = await http()
      .post('/api/organisation/webhooks')
      .set(owner)
      .send({
        name: 'Soubory webhook',
        url: VALID_URL,
        events: ['document.uploaded'],
        payloadLevel: 'minimal',
        includeDownloadUrls: true,
      })
      .expect(400);
    expect(refusedUrls.body.code).toBe('webhook_external_transfer_ack_required');

    // Create with ack -> 201 and sends Czech alert email to EVERY Owner.
    const created = await http()
      .post('/api/organisation/webhooks')
      .set(owner)
      .send({
        name: 'Zdravotní export',
        url: VALID_URL,
        events: ['health_record.completed'],
        payloadLevel: 'full',
        includeDownloadUrls: true,
        acknowledgeExternalTransfer: true,
      })
      .expect(201);

    await jobs().drain();

    expect(mail().sent).toHaveLength(2);
    expect(
      mail()
        .sent.flatMap((message) => message.to)
        .sort(),
    ).toEqual([ownerEmail, secondOwner.email].sort());
    for (const message of mail().sent) {
      expect(message.text).toContain('Zdravotní export');
      expect(message.text).toContain('hooks.example.cz');
      expect(message.text).toContain('přestávají být pod ochranou Campie');
    }

    // Upgrading an existing standard Webhook to includeDownloadUrls also requires ack and emails Owners.
    const standardCreated = await http()
      .post('/api/organisation/webhooks')
      .set(owner)
      .send({
        name: 'Standardní webhook',
        url: VALID_URL,
        events: ['registration.created'],
        payloadLevel: 'standard',
      })
      .expect(201);

    await http()
      .patch(`/api/organisation/webhooks/${standardCreated.body.webhook.id}`)
      .set(owner)
      .send({ includeDownloadUrls: true })
      .expect(400);

    await http()
      .patch(`/api/organisation/webhooks/${standardCreated.body.webhook.id}`)
      .set(owner)
      .send({ includeDownloadUrls: true, acknowledgeExternalTransfer: true })
      .expect(200);

    await jobs().drain();
    expect(mail().sent).toHaveLength(4);

    // Editing a Webhook that already has full enabled (without newly enabling anything) does NOT re-require ack.
    await http()
      .patch(`/api/organisation/webhooks/${created.body.webhook.id}`)
      .set(owner)
      .send({ name: 'Zdravotní export v2' })
      .expect(200);
  });

  it('enforces Owner-only member access, scoped Support grants (read/write/health), and tenant isolation', async () => {
    const created = await http()
      .post('/api/organisation/webhooks')
      .set(owner)
      .send({
        name: 'Existující plný',
        url: VALID_URL,
        events: ['registration.created'],
        payloadLevel: 'full',
        acknowledgeExternalTransfer: true,
      })
      .expect(201);
    const fullWebhookId: string = created.body.webhook.id;

    const disposable = await http()
      .post('/api/organisation/webhooks')
      .set(owner)
      .send({ name: 'Na smazání', url: VALID_URL, events: ['registration.created'] })
      .expect(201);
    const disposableId: string = disposable.body.webhook.id;

    // Non-Owner Organisation members are always refused with 403 permission_denied.
    await expectPermission(['owner'], organisationId, (headers) =>
      http().get('/api/organisation/webhooks').set(headers),
    );
    await expectPermission(['owner'], organisationId, (headers) =>
      http().get(`/api/organisation/webhooks/${fullWebhookId}/deliveries`).set(headers),
    );
    await expectPermission(['owner'], organisationId, (headers) =>
      http()
        .post('/api/organisation/webhooks')
        .set(headers)
        .send({ name: 'Member attempt', url: VALID_URL, events: ['registration.created'] }),
    );
    await expectPermission(['owner'], organisationId, (headers) =>
      http().patch(`/api/organisation/webhooks/${fullWebhookId}`).set(headers).send({ name: 'Edited' }),
    );
    await expectPermission(['owner'], organisationId, (headers) =>
      http().post(`/api/organisation/webhooks/${fullWebhookId}/rotate-secret`).set(headers),
    );
    await expectPermission(['owner'], organisationId, (headers) =>
      http().delete(`/api/organisation/webhooks/${disposableId}`).set(headers),
    );

    // Platform operator under Support access.
    const operator = await createOperator(testApp);
    const asOperator = { ...operator.headers, [ACCESS_HEADERS.organisation]: organisationId };

    // 1. Grant with allowWebhooks: false -> 403 permission_denied.
    await http()
      .post('/api/support-access')
      .set(owner)
      .send({ hours: 2, allowWrites: true, allowWebhooks: false })
      .expect(201);
    await http().post('/api/support-access/enter').set(asOperator).expect(204);

    expect((await http().get('/api/organisation/webhooks').set(asOperator).expect(403)).body.code).toBe(
      'permission_denied',
    );
    expect(
      (await http().get(`/api/organisation/webhooks/${fullWebhookId}/deliveries`).set(asOperator).expect(403)).body
        .code,
    ).toBe('permission_denied');

    // 2. Webhooks-only read-only grant (areas: [], allowWebhooks: true, allowWrites: false).
    await http()
      .post('/api/support-access')
      .set(owner)
      .send({ hours: 2, allowWrites: false, allowWebhooks: true, areas: [] })
      .expect(201);
    await http().post('/api/support-access/enter').set(asOperator).expect(204);

    const readList = await http().get('/api/organisation/webhooks').set(asOperator).expect(200);
    expect(readList.body.some((hook: { id: string }) => hook.id === fullWebhookId)).toBe(true);
    await http().get(`/api/organisation/webhooks/${fullWebhookId}/deliveries`).set(asOperator).expect(200);

    // Mutations refused under read-only grant.
    await http()
      .post('/api/organisation/webhooks')
      .set(asOperator)
      .send({ name: 'Read only fail', url: VALID_URL, events: ['registration.created'] })
      .expect(403);
    await http()
      .patch(`/api/organisation/webhooks/${fullWebhookId}`)
      .set(asOperator)
      .send({ enabled: false })
      .expect(403);

    // 3. allowWebhooks: true + allowWrites: true WITHOUT health -> standard allowed, full refused.
    await http()
      .post('/api/support-access')
      .set(owner)
      .send({ hours: 2, allowWrites: true, allowWebhooks: true, areas: ['registrations'] })
      .expect(201);
    await http().post('/api/support-access/enter').set(asOperator).expect(204);

    const opStandard = await http()
      .post('/api/organisation/webhooks')
      .set(asOperator)
      .send({ name: 'Podpora standard', url: VALID_URL, events: ['registration.created'], payloadLevel: 'standard' })
      .expect(201);

    const opFullDenied = await http()
      .post('/api/organisation/webhooks')
      .set(asOperator)
      .send({
        name: 'Podpora full denied',
        url: VALID_URL,
        events: ['health_record.completed'],
        payloadLevel: 'full',
        acknowledgeExternalTransfer: true,
      })
      .expect(403);
    expect(opFullDenied.body.code).toBe('health_permission_required');

    // Upgrading a standard webhook to full or redirecting an existing full webhook's URL is refused without health.
    const upgradeDenied = await http()
      .patch(`/api/organisation/webhooks/${opStandard.body.webhook.id}`)
      .set(asOperator)
      .send({ payloadLevel: 'full', acknowledgeExternalTransfer: true })
      .expect(403);
    expect(upgradeDenied.body.code).toBe('health_permission_required');

    const redirectFullDenied = await http()
      .patch(`/api/organisation/webhooks/${fullWebhookId}`)
      .set(asOperator)
      .send({ url: 'https://other.example.cz/exfil' })
      .expect(403);
    expect(redirectFullDenied.body.code).toBe('health_permission_required');

    // Rotating or revoking secrets on an existing full webhook is also refused without health.
    const rotateFullDenied = await http()
      .post(`/api/organisation/webhooks/${fullWebhookId}/rotate-secret`)
      .set(asOperator)
      .expect(403);
    expect(rotateFullDenied.body.code).toBe('health_permission_required');

    const revokeFullDenied = await http()
      .post(`/api/organisation/webhooks/${fullWebhookId}/revoke-previous-secret`)
      .set(asOperator)
      .expect(403);
    expect(revokeFullDenied.body.code).toBe('health_permission_required');

    // Pausing an existing full webhook is allowed (reduces exposure).
    await http()
      .patch(`/api/organisation/webhooks/${fullWebhookId}`)
      .set(asOperator)
      .send({ enabled: false })
      .expect(200);

    // 4. allowWebhooks: true + allowWrites: true WITH health -> full allowed and audited as operator.
    await http()
      .post('/api/support-access')
      .set(owner)
      .send({ hours: 2, allowWrites: true, allowWebhooks: true, areas: ['registrations', 'health'] })
      .expect(201);
    await http().post('/api/support-access/enter').set(asOperator).expect(204);

    const opFullAllowed = await http()
      .post('/api/organisation/webhooks')
      .set(asOperator)
      .send({
        name: 'Podpora full ok',
        url: VALID_URL,
        events: ['health_record.completed'],
        payloadLevel: 'full',
        acknowledgeExternalTransfer: true,
      })
      .expect(201);

    const opAudit = await query<{ actor_kind: string; action: string }>(
      `SELECT actor_kind, action FROM audit_entries WHERE target_id = $1`,
      [opFullAllowed.body.webhook.id],
    );
    expect(opAudit).toEqual([{ actor_kind: 'operator', action: 'webhook.create' }]);

    // Tenant isolation: another Organisation cannot see or touch Organisation A's Webhooks or deliveries.
    const otherOrgId = await createOrganisation(app());
    const otherOwner = (await createAdmin(app(), { memberOf: [otherOrgId], owner: true })).headers(otherOrgId);

    expect((await http().get('/api/organisation/webhooks').set(otherOwner).expect(200)).body).toEqual([]);
    await expectIsolated(() =>
      http().patch(`/api/organisation/webhooks/${fullWebhookId}`).set(otherOwner).send({ name: 'Cizí' }),
    );
    await expectIsolated(() =>
      http().post(`/api/organisation/webhooks/${fullWebhookId}/rotate-secret`).set(otherOwner),
    );
    await expectIsolated(() =>
      http().post(`/api/organisation/webhooks/${fullWebhookId}/revoke-previous-secret`).set(otherOwner),
    );
    await expectIsolated(() => http().delete(`/api/organisation/webhooks/${fullWebhookId}`).set(otherOwner));
    await expectIsolated(() => http().get(`/api/organisation/webhooks/${fullWebhookId}/deliveries`).set(otherOwner));
  });

  it('paginates and filters the 14-day metadata-only Delivery log and stays accessible while pending or suspended', async () => {
    const pendingOrg = await createOrganisation(app(), { status: 'pending' });
    const pendingOwner = (await createAdmin(app(), { memberOf: [pendingOrg], owner: true })).headers(pendingOrg);

    const created = await http()
      .post('/api/organisation/webhooks')
      .set(pendingOwner)
      .send({ name: 'Pending org hook', url: VALID_URL, events: ['registration.created'] })
      .expect(201);
    const webhookId: string = created.body.webhook.id;

    // Seed three deliveries: one older than 14 days (excluded), one failed, one delivered.
    const now = clock().now();
    const oldDate = new Date(now.getTime() - 15 * 24 * 60 * 60 * 1000);
    const recent1 = new Date(now.getTime() - 2 * 60 * 60 * 1000);
    const recent2 = new Date(now.getTime() - 1 * 60 * 60 * 1000);

    await query(
      `INSERT INTO webhook_deliveries (organisation_id, webhook_id, event_id, event_type, actor_kind, target_type, target_id, payload_level, included_download_urls, status, attempts, http_status, latency_ms, created_at)
       VALUES
         ($1, $2, uuidv7(), 'registration.created', 'guardian', 'registration', uuidv7(), 'standard', false, 'delivered', 1, 200, 120, $3),
         ($1, $2, uuidv7(), 'registration.created', 'guardian', 'registration', uuidv7(), 'standard', false, 'failed', 8, 500, 340, $4),
         ($1, $2, uuidv7(), 'payment.recorded', 'gateway', 'registration', uuidv7(), 'standard', false, 'delivered', 1, 200, 95, $5)`,
      [pendingOrg, webhookId, oldDate, recent1, recent2],
    );

    const page1 = await http()
      .get(`/api/organisation/webhooks/${webhookId}/deliveries?limit=1`)
      .set(pendingOwner)
      .expect(200);
    expect(page1.body.deliveries).toHaveLength(1);
    expect(page1.body.deliveries[0].eventType).toBe('payment.recorded');
    expect(page1.body.nextCursor).not.toBeNull();

    const page2 = await http()
      .get(`/api/organisation/webhooks/${webhookId}/deliveries?limit=5&cursor=${page1.body.nextCursor}`)
      .set(pendingOwner)
      .expect(200);
    expect(page2.body.deliveries).toHaveLength(1);
    expect(page2.body.deliveries[0].status).toBe('failed');
    expect(page2.body.nextCursor).toBeNull();

    // Filter by status.
    const failedOnly = await http()
      .get(`/api/organisation/webhooks/${webhookId}/deliveries?status=failed`)
      .set(pendingOwner)
      .expect(200);
    expect(failedOnly.body.deliveries).toHaveLength(1);
    expect(failedOnly.body.deliveries[0].httpStatus).toBe(500);

    // Webhook list includes latest delivery summary.
    const list = await http().get('/api/organisation/webhooks').set(pendingOwner).expect(200);
    expect(list.body[0].lastDelivery).toMatchObject({
      eventType: 'payment.recorded',
      status: 'delivered',
      httpStatus: 200,
    });

    // Suspended Organisations can also manage Webhooks cleanly.
    const suspendedOrg = await createOrganisation(app(), { status: 'suspended' });
    const suspendedOwner = (await createAdmin(app(), { memberOf: [suspendedOrg], owner: true })).headers(suspendedOrg);
    const suspendedCreated = await http()
      .post('/api/organisation/webhooks')
      .set(suspendedOwner)
      .send({ name: 'Suspended org hook', url: VALID_URL, events: ['registration.created'] })
      .expect(201);
    expect(
      (await http().get('/api/organisation/webhooks').set(suspendedOwner).expect(200)).body.map(
        (hook: { id: string }) => hook.id,
      ),
    ).toEqual([suspendedCreated.body.webhook.id]);
  });
});
