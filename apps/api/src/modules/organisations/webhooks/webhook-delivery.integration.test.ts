import { beforeEach, describe, expect, it } from 'vitest';

import { ACCESS_HEADERS } from '@repo/schema/shared';
import { WEBHOOK_SECRET_ROTATION_WINDOW_MS } from '@repo/schema/webhooks';

import { UnitOfWork } from '../../../core/database/unit-of-work.ts';
import { JobQueue } from '../../../core/jobs/job-queue.ts';
import { WEBHOOK_RETRY_DELAYS_MS } from '../../../core/jobs/job.ts';
import { signStandardWebhook, WEBHOOK_USER_AGENT } from '../../../core/ports/webhook-sender/signing.ts';
import { WebhookDeliveryRepository } from '../../../repositories/organisations/webhook-delivery/webhook-delivery.repository.ts';
import {
  createAdmin,
  createCamp,
  createOrganisation,
  submitRegistration,
  type RequestHeaders,
} from '../../../testing/fixtures.ts';
import { createOperator } from '../../../testing/operator.ts';
import { withClient } from '../../../testing/services/postgres.ts';
import { useTestApp } from '../../../testing/test-app.ts';
import { housekeepingJob } from '../../housekeeping/housekeeping.jobs.ts';
import { deliverWebhookJob } from './webhook.jobs.ts';

const VALID_URL = 'https://hooks.example.cz/campie';

describe('webhook delivery pipeline, test endpoint, redeliver and housekeeping', () => {
  const testApp = useTestApp();
  const { app, http, clock, database, jobs, mail, webhooks } = testApp;

  let organisationId: string;
  let campId: string;
  let registrationId: string;
  let owner: RequestHeaders;
  let ownerEmail: string;

  const query = <T>(sql: string, values: unknown[] = []) =>
    withClient(database().ownerUrl, async (client) => (await client.query(sql, values)).rows as T[]);

  const enqueueDelivery = async (
    orgId: string,
    webhookId: string,
    eventType: 'registration.created' | 'payment.recorded' | 'webhook.test' = 'registration.created',
    target: { type: string; id: string } = { type: 'registration', id: registrationId },
  ) => {
    const uow = app().get(UnitOfWork);
    const deliveryRepo = app().get(WebhookDeliveryRepository);
    const jobQueue = app().get(JobQueue);

    return uow.run(orgId, async () => {
      const eventId = '0195a000-0000-7000-8000-000000000777';
      const delivery = await deliveryRepo.create({
        webhookId,
        eventId,
        eventType,
        actorKind: 'guardian',
        actorSource: 'public',
        campId,
        registrationId: target.type === 'registration' ? target.id : null,
        targetType: target.type,
        targetId: target.id,
        eventMetadata: null,
        payloadLevel: 'standard',
        includedDownloadUrls: false,
        status: 'pending',
        attempts: 0,
        httpStatus: null,
        latencyMs: null,
        errorCode: null,
        responseSnippet: null,
        nextRetryAt: null,
        completedAt: null,
        createdAt: clock().now(),
      });

      jobQueue.enqueue(deliverWebhookJob, { deliveryId: delivery.id });

      return delivery;
    });
  };

  beforeEach(async () => {
    clock().set(new Date('2027-04-10T10:00:00.000Z'));
    organisationId = await createOrganisation(app());
    const createdOwner = await createAdmin(app(), { memberOf: [organisationId], owner: true });
    owner = createdOwner.headers(organisationId);
    ownerEmail = createdOwner.email;
    campId = await createCamp(app(), organisationId, 'Webhook Test Camp');
    registrationId = (await submitRegistration(app(), organisationId, campId)).id;
    await jobs().drain();
    mail().sent.length = 0;
    webhooks().reset();
  });

  it('delivers signed Standard Webhooks headers + custom headers, supports 24h dual signing, keeps Redis IDs-only, and audits metadata', async () => {
    const created = await http()
      .post('/api/organisation/webhooks')
      .set(owner)
      .send({
        name: 'n8n Pipeline',
        url: VALID_URL,
        events: ['registration.created'],
        payloadLevel: 'standard',
        customHeaders: [{ name: 'Authorization', value: 'Bearer secret-n8n-value' }],
      })
      .expect(201);
    const webhookId: string = created.body.webhook.id;
    const firstSecret: string = created.body.secret;

    const delivery = await enqueueDelivery(organisationId, webhookId);

    // Redis job payload carries strictly { deliveryId } - zero PII or secrets.
    const queued = await jobs().queued();
    expect(queued).toHaveLength(1);
    expect(queued[0]?.name).toBe(deliverWebhookJob.name);
    expect(queued[0]?.data).toEqual({
      organisationId,
      payload: { deliveryId: delivery.id },
    });

    webhooks().enqueueResponse({ ok: true, httpStatus: 202, latencyMs: 42, responseSnippet: 'ACCEPTED-BODY-SECRET' });
    const drained = await jobs().drain();
    expect(drained).toEqual([{ job: deliverWebhookJob.name, outcome: 'completed' }]);

    expect(webhooks().sent).toHaveLength(1);
    const sent = webhooks().sent[0];
    if (sent === undefined) {
      throw new Error('Expected one sent webhook');
    }
    const expectedTimestamp = Math.floor(clock().now().getTime() / 1000);
    const expectedSig = signStandardWebhook({
      webhookId: delivery.eventId,
      timestampSeconds: expectedTimestamp,
      rawBody: sent.body,
      secret: firstSecret,
    });

    expect(sent.url).toBe(VALID_URL);
    expect(sent.headers['Content-Type']).toBe('application/json; charset=utf-8');
    expect(sent.headers['User-Agent']).toBe(WEBHOOK_USER_AGENT);
    expect(sent.headers['X-Campie-Event']).toBe('registration.created');
    expect(sent.headers['webhook-id']).toBe(delivery.eventId);
    expect(sent.headers['webhook-timestamp']).toBe(String(expectedTimestamp));
    expect(sent.headers['webhook-signature']).toBe(expectedSig);
    expect(sent.headers.Authorization).toBe('Bearer secret-n8n-value');

    // Rotate secret: during 24h window both signatures appear in webhook-signature.
    const rotated = await http().post(`/api/organisation/webhooks/${webhookId}/rotate-secret`).set(owner).expect(200);
    const secondSecret: string = rotated.body.secret;

    const dualDelivery = await enqueueDelivery(organisationId, webhookId);
    await jobs().drain();

    const dualSent = webhooks().sent[1];
    if (dualSent === undefined) {
      throw new Error('Expected second sent webhook');
    }
    const expectedDualSig = signStandardWebhook({
      webhookId: dualDelivery.eventId,
      timestampSeconds: expectedTimestamp,
      rawBody: dualSent.body,
      secret: secondSecret,
      previousSecret: firstSecret,
    });
    expect(dualSent.headers['webhook-signature']).toBe(expectedDualSig);
    expect(dualSent.headers['webhook-signature']?.split(' ')).toHaveLength(2);

    // Revoke previous secret: drops back to single signature immediately.
    await http().post(`/api/organisation/webhooks/${webhookId}/revoke-previous-secret`).set(owner).expect(200);
    await enqueueDelivery(organisationId, webhookId);
    await jobs().drain();
    expect(webhooks().sent[2]?.headers['webhook-signature']?.split(' ')).toHaveLength(1);

    // Rotate secret again and verify dual signature drops to single automatically once 24 hours elapse.
    await http().post(`/api/organisation/webhooks/${webhookId}/rotate-secret`).set(owner).expect(200);
    clock().advance(WEBHOOK_SECRET_ROTATION_WINDOW_MS + 1000);
    await enqueueDelivery(organisationId, webhookId);
    await jobs().drain();
    expect(webhooks().sent[3]?.headers['webhook-signature']?.split(' ')).toHaveLength(1);

    // Permanent webhook.deliver audit entry carries HTTP status, payloadLevel, includedDownloadUrls, and NO secrets or response body.
    const deliverAudits = await query<{ action: string; changes: Record<string, unknown> }>(
      `SELECT action, changes FROM audit_entries WHERE action = 'webhook.deliver' ORDER BY occurred_at, id`,
    );
    expect(deliverAudits).toHaveLength(4);
    expect(deliverAudits[0]?.changes).toMatchObject({
      httpStatus: { old: null, new: 202 },
      status: { old: null, new: 'delivered' },
      payloadLevel: { old: null, new: 'standard' },
      includedDownloadUrls: { old: null, new: false },
    });
    const auditJson = JSON.stringify(deliverAudits);
    expect(auditJson).not.toContain('ACCEPTED-BODY-SECRET');
    expect(auditJson).not.toContain(firstSecret);
    expect(auditJson).not.toContain(secondSecret);
    expect(auditJson).not.toContain('secret-n8n-value');
  });

  it('cancels deliveries when Organisation is pending/suspended or Webhook is disabled', async () => {
    const pendingOrg = await createOrganisation(app(), { status: 'pending' });
    const pendingOwner = (await createAdmin(app(), { memberOf: [pendingOrg], owner: true })).headers(pendingOrg);
    const pendingHook = (
      await http()
        .post('/api/organisation/webhooks')
        .set(pendingOwner)
        .send({ name: 'Pending', url: VALID_URL, events: ['registration.created'] })
        .expect(201)
    ).body.webhook.id as string;

    const pendingDelivery = await enqueueDelivery(pendingOrg, pendingHook);

    const suspendedOrg = await createOrganisation(app(), { status: 'suspended' });
    const suspendedOwner = (await createAdmin(app(), { memberOf: [suspendedOrg], owner: true })).headers(suspendedOrg);
    const suspendedHook = (
      await http()
        .post('/api/organisation/webhooks')
        .set(suspendedOwner)
        .send({ name: 'Suspended', url: VALID_URL, events: ['registration.created'] })
        .expect(201)
    ).body.webhook.id as string;
    const suspendedDelivery = await enqueueDelivery(suspendedOrg, suspendedHook);

    const disabledHook = (
      await http()
        .post('/api/organisation/webhooks')
        .set(owner)
        .send({ name: 'Disabled', url: VALID_URL, enabled: false, events: ['registration.created'] })
        .expect(201)
    ).body.webhook.id as string;
    const disabledDelivery = await enqueueDelivery(organisationId, disabledHook);

    await jobs().drain();

    expect(webhooks().sent).toHaveLength(0);
    const rows = await query<{ id: string; status: string }>(
      'SELECT id, status FROM webhook_deliveries WHERE id = ANY($1::uuid[])',
      [[pendingDelivery.id, suspendedDelivery.id, disabledDelivery.id]],
    );
    expect(rows).toHaveLength(3);
    expect(rows.every((row) => row.status === 'cancelled')).toBe(true);

    // Redeliver is refused with 409 organisation_not_approved on pending/suspended Organisations.
    const suspendedRedeliver = await http()
      .post(`/api/organisation/webhooks/${suspendedHook}/deliveries/${suspendedDelivery.id}/redeliver`)
      .set(suspendedOwner)
      .expect(409);
    expect(suspendedRedeliver.body.code).toBe('organisation_not_approved');
  });

  it('retries 8 times with webhook backoff on 500, fails immediately without retry on ssrf_blocked, and auto-pauses after 20 consecutive failures', async () => {
    const secondOwner = await createAdmin(app(), { memberOf: [organisationId], owner: true });
    const webhookId = (
      await http()
        .post('/api/organisation/webhooks')
        .set(owner)
        .send({ name: 'Flaky Hook', url: VALID_URL, events: ['registration.created'] })
        .expect(201)
    ).body.webhook.id as string;

    // 1. Retryable 500 error runs 1 initial attempt + all 8 webhook backoff retries (9 attempts total).
    webhooks().setDefaultResponse({ ok: false, httpStatus: 500, errorCode: 'http_error', responseSnippet: 'Down' });
    const flakyDelivery = await enqueueDelivery(organisationId, webhookId);
    const retryAttempts = await jobs().drain();

    const deliveryRuns = retryAttempts.filter((attempt) => attempt.job === deliverWebhookJob.name);
    expect(deliveryRuns).toHaveLength(9);
    expect(deliveryRuns.slice(0, 8).map((item) => (item.outcome === 'retried' ? item.delay : -1))).toEqual(
      WEBHOOK_RETRY_DELAYS_MS,
    );
    expect(deliveryRuns[8]?.outcome).toBe('failed');

    const [afterFlaky] = await query<{ status: string; attempts: number }>(
      'SELECT status, attempts FROM webhook_deliveries WHERE id = $1',
      [flakyDelivery.id],
    );
    expect(afterFlaky).toEqual({ status: 'failed', attempts: 9 });

    // 2. Non-retryable ssrf_blocked and redirect_blocked fail immediately on attempt 1 (zero retries).
    webhooks().setDefaultResponse({ ok: false, httpStatus: null, errorCode: 'ssrf_blocked', responseSnippet: null });
    const ssrfDelivery = await enqueueDelivery(organisationId, webhookId);
    const ssrfRuns = (await jobs().drain()).filter((attempt) => attempt.job === deliverWebhookJob.name);
    expect(ssrfRuns).toHaveLength(1);
    expect(ssrfRuns[0]?.outcome).toBe('failed');

    const [afterSsrf] = await query<{ status: string; attempts: number; error_code: string }>(
      'SELECT status, attempts, error_code FROM webhook_deliveries WHERE id = $1',
      [ssrfDelivery.id],
    );
    expect(afterSsrf).toEqual({ status: 'failed', attempts: 1, error_code: 'ssrf_blocked' });

    webhooks().setDefaultResponse({ ok: false, httpStatus: 302, errorCode: 'redirect_blocked', responseSnippet: null });
    const redirectDelivery = await enqueueDelivery(organisationId, webhookId);
    const redirectRuns = (await jobs().drain()).filter((attempt) => attempt.job === deliverWebhookJob.name);
    expect(redirectRuns).toHaveLength(1);
    expect(redirectRuns[0]?.outcome).toBe('failed');

    const [afterRedirect] = await query<{ status: string; attempts: number; error_code: string }>(
      'SELECT status, attempts, error_code FROM webhook_deliveries WHERE id = $1',
      [redirectDelivery.id],
    );
    expect(afterRedirect).toEqual({ status: 'failed', attempts: 1, error_code: 'redirect_blocked' });

    // 3. Auto-pause after 20 consecutive failures: we are at 2 now; set to 19 and fail once more.
    await query('UPDATE webhooks SET consecutive_failures = 19 WHERE id = $1', [webhookId]);
    await enqueueDelivery(organisationId, webhookId);
    await jobs().drain();

    const list = await http().get('/api/organisation/webhooks').set(owner).expect(200);
    expect(list.body[0]).toMatchObject({
      id: webhookId,
      enabled: false,
      consecutiveFailures: 20,
      autoPausedAt: clock().now().toISOString(),
    });

    const autoPauseAudits = await query<{ action: string }>(
      `SELECT action FROM audit_entries WHERE action = 'webhook.auto_pause' AND target_id = $1`,
      [webhookId],
    );
    expect(autoPauseAudits).toHaveLength(1);

    // Both Owners receive the Czech auto-pause alert email.
    expect(mail().sent).toHaveLength(2);
    expect(
      mail()
        .sent.flatMap((msg) => msg.to)
        .sort(),
    ).toEqual([ownerEmail, secondOwner.email].sort());
    expect(mail().sent[0]?.text).toContain('Flaky Hook');
    expect(mail().sent[0]?.text).toContain('automaticky pozastaveno');

    // 4. 72-hour zero-success circuit breaker:
    // Re-enabling resets consecutiveFailures to 0, so a single new failure must NOT immediately re-pause
    // due to historical failures; only an unbroken failure streak spanning >= 72h auto-pauses.
    await http().patch(`/api/organisation/webhooks/${webhookId}`).set(owner).send({ enabled: true }).expect(200);
    await enqueueDelivery(organisationId, webhookId);
    await jobs().drain();
    const afterFirstPostReenable = await http().get('/api/organisation/webhooks').set(owner).expect(200);
    expect(afterFirstPostReenable.body[0].enabled).toBe(true);
    expect(afterFirstPostReenable.body[0].consecutiveFailures).toBe(1);

    // Advance 72 hours with zero successes and fail again -> auto-pauses cleanly via the 72h branch.
    clock().advance(72 * 60 * 60 * 1000);
    await enqueueDelivery(organisationId, webhookId);
    await jobs().drain();
    const [after72h] = await query<{ enabled: boolean; auto_paused_at: Date | null }>(
      'SELECT enabled, auto_paused_at FROM webhooks WHERE id = $1',
      [webhookId],
    );
    expect(after72h?.enabled).toBe(false);
    expect(after72h?.auto_paused_at).not.toBeNull();
  });

  it('refuses redelivery for Erased targets and enforces Support grant access on test and redeliver', async () => {
    const fullHookId = (
      await http()
        .post('/api/organisation/webhooks')
        .set(owner)
        .send({
          name: 'Full Support Hook',
          url: VALID_URL,
          events: ['registration.created'],
          payloadLevel: 'full',
          acknowledgeExternalTransfer: true,
        })
        .expect(201)
    ).body.webhook.id as string;

    // Delivery targeting a missing/erased Registration cannot be redelivered (409 target_erased).
    const missingRegId = '0195a000-0000-7000-8000-000000000999';
    const erasedDelivery = await enqueueDelivery(organisationId, fullHookId, 'registration.created', {
      type: 'registration',
      id: missingRegId,
    });
    await jobs().drain();

    const erasedRefused = await http()
      .post(`/api/organisation/webhooks/${fullHookId}/deliveries/${erasedDelivery.id}/redeliver`)
      .set(owner)
      .expect(409);
    expect(erasedRefused.body.code).toBe('target_erased');

    // Support operator with allowWebhooks + allowWrites WITHOUT health can run fake /test,
    // but cannot redeliver a real full-payload Webhook.
    const operator = await createOperator(testApp);
    const asOperator = { ...operator.headers, [ACCESS_HEADERS.organisation]: organisationId };
    await http()
      .post('/api/support-access')
      .set(owner)
      .send({ hours: 2, allowWrites: true, allowWebhooks: true, areas: ['registrations'] })
      .expect(201);
    await http().post('/api/support-access/enter').set(asOperator).expect(204);

    const opTest = await http()
      .post(`/api/organisation/webhooks/${fullHookId}/test`)
      .set(asOperator)
      .send({})
      .expect(200);
    expect(opTest.body.ok).toBe(true);

    const opRedeliverDenied = await http()
      .post(`/api/organisation/webhooks/${fullHookId}/deliveries/${opTest.body.deliveryId}/redeliver`)
      .set(asOperator)
      .expect(403);
    expect(opRedeliverDenied.body.code).toBe('health_permission_required');
  });

  it('supports interactive Test webhook, Manual redeliver, and 14-day housekeeping sweep while keeping audit_entries intact', async () => {
    const webhookId = (
      await http()
        .post('/api/organisation/webhooks')
        .set(owner)
        .send({
          name: 'Interactive Hook',
          url: VALID_URL,
          events: ['registration.created', 'payment.recorded'],
          payloadLevel: 'standard',
        })
        .expect(201)
    ).body.webhook.id as string;

    // Interactive Test webhook with default 'webhook.test' and an operational event.
    webhooks().enqueueResponse(
      { ok: true, httpStatus: 200, latencyMs: 31, responseSnippet: '{"pong":true}' },
      { ok: false, httpStatus: 502, latencyMs: 112, errorCode: 'http_error', responseSnippet: 'Bad Gateway' },
    );

    const testPing = await http().post(`/api/organisation/webhooks/${webhookId}/test`).set(owner).send({}).expect(200);
    expect(testPing.body).toMatchObject({
      ok: true,
      eventType: 'webhook.test',
      httpStatus: 200,
      latencyMs: 31,
      errorCode: null,
      responseSnippet: '{"pong":true}',
    });

    const testOp = await http()
      .post(`/api/organisation/webhooks/${webhookId}/test`)
      .set(owner)
      .send({ eventType: 'payment.recorded' })
      .expect(200);
    expect(testOp.body).toMatchObject({
      ok: false,
      eventType: 'payment.recorded',
      httpStatus: 502,
      errorCode: 'http_error',
      responseSnippet: 'Bad Gateway',
    });

    // webhook.test Audit entries record HTTP status codes without response snippets.
    const testAudits = await query<{ changes: Record<string, unknown> }>(
      `SELECT changes FROM audit_entries WHERE action = 'webhook.test' ORDER BY occurred_at, id`,
    );
    expect(testAudits).toHaveLength(2);
    expect(JSON.stringify(testAudits)).not.toContain('Bad Gateway');
    expect(testAudits[1]?.changes).toMatchObject({ httpStatus: { old: null, new: 502 } });

    // Manual redeliver enqueues a fresh delivery rebuilding the payload.
    webhooks().setDefaultResponse({ ok: true, httpStatus: 200, latencyMs: 15, responseSnippet: 'OK' });
    const redelivered = await http()
      .post(`/api/organisation/webhooks/${webhookId}/deliveries/${testOp.body.deliveryId}/redeliver`)
      .set(owner)
      .expect(202);
    expect(redelivered.body.status).toBe('pending');
    expect(redelivered.body.eventId).toBe(testOp.body.eventId);

    await jobs().drain();
    const afterRedeliver = await http()
      .get(`/api/organisation/webhooks/${webhookId}/deliveries`)
      .set(owner)
      .expect(200);
    expect(afterRedeliver.body.deliveries[0].status).toBe('delivered');

    // Manual redeliver refuses when Webhook is disabled.
    await http().patch(`/api/organisation/webhooks/${webhookId}`).set(owner).send({ enabled: false }).expect(200);
    const disabledRedeliver = await http()
      .post(`/api/organisation/webhooks/${webhookId}/deliveries/${testOp.body.deliveryId}/redeliver`)
      .set(owner)
      .expect(409);
    expect(disabledRedeliver.body.code).toBe('webhook_disabled');

    // 14-day housekeeping sweep removes expired webhook_deliveries rows while leaving audit_entries intact.
    clock().advance(15 * 24 * 60 * 60 * 1000);
    const auditsBeforeSweep = await query<{ id: string }>(
      `SELECT id FROM audit_entries WHERE action IN ('webhook.test', 'webhook.deliver')`,
    );
    expect(auditsBeforeSweep.length).toBeGreaterThan(0);

    await jobs().due(housekeepingJob);
    await jobs().drain();

    expect(await query('SELECT id FROM webhook_deliveries WHERE webhook_id = $1', [webhookId])).toEqual([]);
    const auditsAfterSweep = await query<{ id: string }>(
      `SELECT id FROM audit_entries WHERE action IN ('webhook.test', 'webhook.deliver')`,
    );
    expect(auditsAfterSweep).toHaveLength(auditsBeforeSweep.length);
  });
});

describe('webhook test and redeliver rate limits', () => {
  const { app, http } = useTestApp({
    env: {
      WEBHOOK_TEST_LIMIT_PER_ORGANISATION: '2',
      WEBHOOK_TEST_LIMIT_PER_WEBHOOK: '2',
      WEBHOOK_REDELIVER_LIMIT_PER_ORGANISATION: '1',
    },
  });

  it('throttles Test webhook and Manual redeliver past their per-minute ceilings', async () => {
    const orgId = await createOrganisation(app());
    const owner = (await createAdmin(app(), { memberOf: [orgId], owner: true })).headers(orgId);
    const webhookId = (
      await http()
        .post('/api/organisation/webhooks')
        .set(owner)
        .send({ name: 'Rate limited hook', url: VALID_URL, events: ['registration.created'] })
        .expect(201)
    ).body.webhook.id as string;

    const first = await http().post(`/api/organisation/webhooks/${webhookId}/test`).set(owner).send({}).expect(200);
    await http().post(`/api/organisation/webhooks/${webhookId}/test`).set(owner).send({}).expect(200);
    const thirdTest = await http().post(`/api/organisation/webhooks/${webhookId}/test`).set(owner).send({}).expect(429);
    expect(thirdTest.body.code).toBe('requests_throttled');

    await http()
      .post(`/api/organisation/webhooks/${webhookId}/deliveries/${first.body.deliveryId}/redeliver`)
      .set(owner)
      .expect(202);
    const secondRedeliver = await http()
      .post(`/api/organisation/webhooks/${webhookId}/deliveries/${first.body.deliveryId}/redeliver`)
      .set(owner)
      .expect(429);
    expect(secondRedeliver.body.code).toBe('requests_throttled');
  });
});
