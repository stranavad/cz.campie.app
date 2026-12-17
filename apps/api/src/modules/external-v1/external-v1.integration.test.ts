import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import { brandOrganisation, createAdmin, createCamp, createOrganisation, OPEN_TURNUS } from '../../testing/fixtures.ts';
import { withClient } from '../../testing/services/postgres.ts';
import { useTestApp } from '../../testing/test-app.ts';

const SAMPLE_PDF = Buffer.from('%PDF-1.4\n1 0 obj <<>> endobj\ntrailer <<>>\n%%EOF\n');

describe('external registration API v1', () => {
  const { app, http, database, jobs, mail, pdfs, payments } = useTestApp();

  const query = <T>(sql: string, values: unknown[] = []) =>
    withClient(database().ownerUrl, async (client) => (await client.query(sql, values)).rows as T[]);

  async function setupCampWithApiKey(
    options: {
      campName?: string;
      campSlug?: string;
      capacity?: number;
      deposit?: number | null;
      allowedReturnOrigins?: string[];
      withCardPayments?: boolean;
    } = {},
  ) {
    const organisationId = await createOrganisation(app());
    await brandOrganisation(app(), organisationId, { bankAccount: '123456789/0100' });

    const owner = (await createAdmin(app(), { memberOf: [organisationId], owner: true })).headers(organisationId);

    if (options.withCardPayments ?? true) {
      await http()
        .put('/api/organisation-settings/payment-gateway')
        .set(owner)
        .send({ merchantId: '123456', secret: 'comgate-secret-1' })
        .expect(200);
    }

    const campId = await createCamp(
      app(),
      organisationId,
      options.campName ?? 'Letní tábor',
      options.campSlug ?? 'letni-tabor',
    );

    await http()
      .patch(`/api/camps/${campId}`)
      .set(owner)
      .send({
        description: 'Skvělý letní tábor v lese',
        websiteUrl: 'https://tabor.example.cz',
        notificationEmails: ['tym@example.com'],
        siblingDiscountAmount: 500,
        siblingDiscountAppliesTo: 'every_child',
        modules: { invoiceRequests: true },
      })
      .expect(200);

    const turnus = (
      await http()
        .post(`/api/camps/${campId}/turnusy`)
        .set(owner)
        .send({
          ...OPEN_TURNUS,
          name: '1. turnus',
          capacity: options.capacity ?? 10,
          basePrice: 6500,
          deposit: options.deposit === undefined ? 2000 : options.deposit,
          balanceDueDate: '2027-06-15',
        })
        .expect(201)
    ).body;

    // Upload declaration PDF and publish form with transport boarding places and a custom paid extra.
    const uploaded = (
      await http()
        .post(`/api/camps/${campId}/registration-form/files`)
        .set(owner)
        .attach('file', SAMPLE_PDF, { filename: 'podminky.pdf', contentType: 'application/pdf' })
        .expect(201)
    ).body;

    const declarationWithFileId = randomUUID();
    const declarationPlainId = randomUUID();
    const customExtraId = randomUUID();

    await http()
      .put(`/api/camps/${campId}/registration-form/draft`)
      .set(owner)
      .send({
        maxParticipants: 4,
        definition: {
          standard: [
            { key: 'gender', state: 'required' },
            { key: 'birthNumber', state: 'optional' },
            {
              key: 'transport',
              state: 'required',
              options: [
                { id: 'praha', label: 'Autobus Praha' },
                { id: 'brno', label: 'Autobus Brno' },
              ],
            },
            { key: 'tshirtSize', state: 'off' },
          ],
          custom: [
            {
              id: customExtraId,
              type: 'yes_no',
              label: 'Tričko tábora',
              hint: 'Bavlněné tričko',
              required: false,
              scope: 'participant',
              health: false,
              surcharge: 250,
              needsVerification: false,
            },
          ],
        },
        declarations: [
          {
            id: declarationWithFileId,
            text: 'Souhlasím s podmínkami účasti.',
            mandatory: true,
            url: null,
            fileId: uploaded.fileId,
          },
          {
            id: declarationPlainId,
            text: 'Přihláška je závazná.',
            mandatory: true,
            url: 'https://tabor.example.cz/podminky',
            fileId: null,
          },
        ],
      })
      .expect(200);

    await http().post(`/api/camps/${campId}/registration-form/versions`).set(owner).expect(201);

    await http()
      .post(`/api/camps/${campId}/discount-codes`)
      .set(owner)
      .send({
        code: 'LETO2027',
        kind: 'fixed',
        value: 400,
        usageLimit: 5,
        expiresOn: null,
        active: true,
      })
      .expect(201);

    const apiKey = (
      await http()
        .post('/api/organisation/api-keys')
        .set(owner)
        .send({
          name: 'Web tábora',
          allowedReturnOrigins: options.allowedReturnOrigins ?? ['https://tabor.example.cz'],
        })
        .expect(201)
    ).body;

    return {
      organisationId,
      owner,
      campId,
      turnusId: turnus.id as string,
      declarationWithFileId,
      declarationPlainId,
      customExtraId,
      apiKeyId: apiKey.id as string,
      apiKeyName: apiKey.name as string,
      secret: apiKey.secret as string,
      auth: { Authorization: `Bearer ${apiKey.secret}` },
    };
  }

  it('serves camps, former-slug fallback, turnusy, resolved form schema and declaration PDF streams', async () => {
    const setup = await setupCampWithApiKey();

    // Also create a second camp without a published form to verify hasPublishedForm.
    await createCamp(app(), setup.organisationId, 'Zimní tábor', 'zimni-tabor');

    const campsRes = await http().get('/api/v1/camps').set(setup.auth).expect(200);
    expect(campsRes.body).toEqual([
      {
        id: setup.campId,
        name: 'Letní tábor',
        slug: 'letni-tabor',
        websiteUrl: 'https://tabor.example.cz',
        description: 'Skvělý letní tábor v lese',
        cardPayments: true,
        invoiceRequests: true,
        hasPublishedForm: true,
      },
      expect.objectContaining({
        name: 'Zimní tábor',
        slug: 'zimni-tabor',
        hasPublishedForm: false,
      }),
    ]);

    // Rename slug and confirm former-slug fallback works across v1 endpoints.
    await http().patch(`/api/camps/${setup.campId}`).set(setup.owner).send({ slug: 'leto-2027' }).expect(200);

    const campByOldSlug = await http().get('/api/v1/camps/letni-tabor').set(setup.auth).expect(200);
    expect(campByOldSlug.body).toMatchObject({
      id: setup.campId,
      slug: 'leto-2027',
      cardPayments: true,
      invoiceRequests: true,
      siblingDiscount: { amount: 500, appliesTo: 'every_child' },
    });
    expect(campByOldSlug.body.logoUrl).toBeUndefined();
    expect(campByOldSlug.body.photoUrl).toBeUndefined();

    const turnusyRes = await http().get('/api/v1/camps/letni-tabor/turnusy').set(setup.auth).expect(200);
    expect(turnusyRes.body).toEqual([
      expect.objectContaining({
        id: setup.turnusId,
        name: '1. turnus',
        basePrice: 6500,
        priceNow: 6500,
        deposit: 2000,
        availability: 'open',
        remainingPlaces: 10,
      }),
    ]);

    const formRes = await http().get('/api/v1/camps/letni-tabor/registration-form').set(setup.auth).expect(200);
    expect(formRes.body.version).toBe(1);
    expect(formRes.body.maxParticipants).toBe(4);
    expect(formRes.body.declarations).toEqual([
      {
        id: setup.declarationWithFileId,
        text: 'Souhlasím s podmínkami účasti.',
        mandatory: true,
        url: null,
        hasFile: true,
      },
      {
        id: setup.declarationPlainId,
        text: 'Přihláška je závazná.',
        mandatory: true,
        url: 'https://tabor.example.cz/podminky',
        hasFile: false,
      },
    ]);

    const fields = formRes.body.fields as Array<{
      key: string;
      kind: string;
      label: string;
      options: Array<{ value: string; label: string }> | null;
      surcharge: number | null;
    }>;
    expect(fields.find((f) => f.key === 'firstName')).toMatchObject({ kind: 'core', label: 'Jméno dítěte' });
    expect(fields.find((f) => f.key === 'tshirtSize')).toBeUndefined();
    expect(fields.find((f) => f.key === 'transport')?.options).toEqual([
      { value: 'own', label: 'Vlastní doprava', surcharge: null, needsVerification: false },
      { value: 'praha', label: 'Autobus Praha', surcharge: null, needsVerification: false },
      { value: 'brno', label: 'Autobus Brno', surcharge: null, needsVerification: false },
    ]);
    expect(fields.find((f) => f.key === setup.customExtraId)).toMatchObject({
      kind: 'custom',
      label: 'Tričko tábora',
      surcharge: 250,
    });

    // Stream declaration PDF directly.
    const pdfRes = await http()
      .get(`/api/v1/camps/letni-tabor/declarations/${setup.declarationWithFileId}/file`)
      .set(setup.auth)
      .expect(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
    expect(Buffer.from(pdfRes.body)).toEqual(SAMPLE_PDF);

    // Declaration without file returns 404.
    await http()
      .get(`/api/v1/camps/letni-tabor/declarations/${setup.declarationPlainId}/file`)
      .set(setup.auth)
      .expect(404);
  });

  it('previews prices, submits registrations with source api, X-Client-Ip, audit metadata, idempotency, and absolute Prihlasky URLs', async () => {
    const setup = await setupCampWithApiKey();

    const preview = await http()
      .post('/api/v1/camps/letni-tabor/price-preview')
      .set(setup.auth)
      .send({
        turnusId: setup.turnusId,
        submission: {
          registration: { transport: 'praha' },
          participants: [{ [setup.customExtraId]: true }],
        },
        paymentChoice: 'deposit',
        discountCode: 'LETO2027',
      })
      .expect(200);

    expect(preview.body).toMatchObject({
      total: 6350, // 6500 + 250 - 400
      depositAvailable: true,
      depositTotal: 2000,
      discountCode: 'applied',
    });

    const idempotencyKey = randomUUID();
    const submissionBody = {
      idempotencyKey,
      turnusId: setup.turnusId,
      submission: {
        registration: {
          guardianFirstName: 'Jana',
          guardianLastName: 'Testovací',
          guardianEmail: 'jana.testovaci@example.com',
          guardianPhone: '+420 123 456 789',
          transport: 'praha',
        },
        participants: [
          {
            firstName: 'Ema',
            lastName: 'Testovací',
            birthDate: '2016-05-01',
            gender: 'girl',
            [setup.customExtraId]: true,
          },
        ],
      },
      paymentChoice: 'deposit',
      discountCode: 'LETO2027',
      declarations: [
        { id: setup.declarationWithFileId, accepted: true },
        { id: setup.declarationPlainId, accepted: true },
      ],
      invoiceRequest: null,
    };

    const submitted = await http()
      .post('/api/v1/camps/letni-tabor/registrations')
      .set(setup.auth)
      .set('X-Client-Ip', '198.51.100.77')
      .send(submissionBody)
      .expect(201);

    expect(submitted.body).toMatchObject({
      total: 6350,
      depositTotal: 2000,
    });
    expect(submitted.body.variableSymbol).toMatch(/^\d{8}$/);

    // Idempotency replay returns the exact same Registration without creating a second one.
    const replayed = await http()
      .post('/api/v1/camps/letni-tabor/registrations')
      .set(setup.auth)
      .set('X-Client-Ip', '198.51.100.77')
      .send(submissionBody)
      .expect(201);
    expect(replayed.body.id).toBe(submitted.body.id);
    expect(replayed.body.variableSymbol).toBe(submitted.body.variableSymbol);

    // Check DB: source='api', declarationAnswers.ipAddress='198.51.100.77', audit entry actor='guardian' + apiKey metadata.
    const [regRow] = await query<{ source: string }>('SELECT source FROM registrations WHERE id = $1', [
      submitted.body.id,
    ]);
    expect(regRow?.source).toBe('api');

    const declRows = await query<{ ip_address: string }>(
      'SELECT ip_address FROM declaration_answers WHERE registration_id = $1',
      [submitted.body.id],
    );
    expect(declRows).toHaveLength(2);
    expect(declRows.every((r) => r.ip_address === '198.51.100.77')).toBe(true);

    const [auditRow] = await query<{
      actor_kind: string;
      actor_identity: string;
      ip_address: string;
      changes: { source?: { new: string }; apiKey?: { new: { id: string; name: string } } };
    }>(
      `SELECT actor_kind, actor_identity, ip_address, changes FROM audit_entries WHERE action = 'registration.submit'`,
    );
    expect(auditRow).toMatchObject({
      actor_kind: 'guardian',
      actor_identity: 'jana.testovaci@example.com',
      ip_address: '198.51.100.77',
    });
    expect(auditRow?.changes.source?.new).toBe('api');
    expect(auditRow?.changes.apiKey?.new).toEqual({ id: setup.apiKeyId, name: setup.apiKeyName });

    // Drain jobs: Přihláška PDF generated + confirmation & team notification emails sent.
    await jobs().drain();
    expect(pdfs().rendered.length).toBeGreaterThanOrEqual(1);
    expect(mail().sent.some((m) => m.to.includes('jana.testovaci@example.com'))).toBe(true);
    expect(mail().sent.some((m) => m.to.includes('tym@example.com'))).toBe(true);

    // Fetch Přihlášky returns absolute signed URL on api.<PLATFORM_DOMAIN>/downloads/{token}.
    const prihlaskyRes = await http()
      .post('/api/v1/camps/letni-tabor/registrations/prihlasky')
      .set(setup.auth)
      .send({ idempotencyKey })
      .expect(200);

    expect(prihlaskyRes.body.participants).toHaveLength(1);
    const absoluteUrl: string = prihlaskyRes.body.participants[0].prihlaska.url;
    expect(absoluteUrl).toMatch(/^https:\/\/api\.campie\.test\/downloads\/.+$/);

    const token = absoluteUrl.split('/downloads/')[1];
    const downloadedPdf = await http().get(`/api/downloads/${token}`).expect(200);
    expect(downloadedPdf.headers['content-type']).toContain('application/pdf');
  });

  it('enforces concurrency for the last place on v1 submission', async () => {
    const setup = await setupCampWithApiKey({ capacity: 1 });

    const makeBody = (email: string) => ({
      idempotencyKey: randomUUID(),
      turnusId: setup.turnusId,
      submission: {
        registration: {
          guardianFirstName: 'Jana',
          guardianLastName: 'Testovací',
          guardianEmail: email,
          guardianPhone: '+420 123 456 789',
          transport: 'own',
        },
        participants: [{ firstName: 'Petr', lastName: 'Testovací', birthDate: '2016-05-01', gender: 'boy' }],
      },
      paymentChoice: 'full',
      discountCode: null,
      declarations: [
        { id: setup.declarationWithFileId, accepted: true },
        { id: setup.declarationPlainId, accepted: true },
      ],
      invoiceRequest: null,
    });

    const [first, second] = await Promise.all([
      http().post('/api/v1/camps/letni-tabor/registrations').set(setup.auth).send(makeBody('prvni@example.com')),
      http().post('/api/v1/camps/letni-tabor/registrations').set(setup.auth).send(makeBody('druhy@example.com')),
    ]);

    const statuses = [first.status, second.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);
    const refused = first.status === 409 ? first : second;
    expect(refused.body.code).toBe('turnus_full');
  });

  it('validates card-payment returnUrl against allowedReturnOrigins, settles payment, and keeps registration intact on gateway failure', async () => {
    const setup = await setupCampWithApiKey({
      allowedReturnOrigins: ['https://tabor.example.cz'],
    });
    const idempotencyKey = randomUUID();

    const submitted = await http()
      .post('/api/v1/camps/letni-tabor/registrations')
      .set(setup.auth)
      .send({
        idempotencyKey,
        turnusId: setup.turnusId,
        submission: {
          registration: {
            guardianFirstName: 'Jana',
            guardianLastName: 'Testovací',
            guardianEmail: 'jana.platba@example.com',
            guardianPhone: '+420 123 456 789',
            transport: 'own',
          },
          participants: [{ firstName: 'Klara', lastName: 'Testovací', birthDate: '2016-05-01', gender: 'girl' }],
        },
        paymentChoice: 'deposit',
        discountCode: null,
        declarations: [
          { id: setup.declarationWithFileId, accepted: true },
          { id: setup.declarationPlainId, accepted: true },
        ],
        invoiceRequest: null,
      })
      .expect(201);

    // Reject disallowed origin with 400 return_url_not_allowed.
    const disallowed = await http()
      .post('/api/v1/card-payments')
      .set(setup.auth)
      .send({ idempotencyKey, returnUrl: 'https://evil.example.net/platba' })
      .expect(400);
    expect(disallowed.body.code).toBe('return_url_not_allowed');
    expect(payments().created).toHaveLength(0);

    // Comgate outage fails card payment kickoff with 503 while leaving Registration intact.
    payments().failing = true;
    const failedGateway = await http()
      .post('/api/v1/card-payments')
      .set(setup.auth)
      .send({ idempotencyKey, returnUrl: 'https://tabor.example.cz/dekujeme' })
      .expect(503);
    expect(failedGateway.body.code).toBe('card_payment_unavailable');
    payments().failing = false;

    const regsInDb = await query('SELECT id FROM registrations WHERE id = $1', [submitted.body.id]);
    expect(regsInDb).toHaveLength(1);

    // Allowlisted returnUrl succeeds and passes custom returnUrl with id=${id} to Comgate.
    const started = await http()
      .post('/api/v1/card-payments')
      .set(setup.auth)
      .send({ idempotencyKey, returnUrl: 'https://tabor.example.cz/dekujeme?turnus=1' })
      .expect(201);

    expect(started.body.transactionId).toBeTruthy();
    expect(started.body.redirectUrl).toContain(started.body.transactionId);
    expect(payments().created[0]?.input.returnUrl).toBe('https://tabor.example.cz/dekujeme?turnus=1&id=${id}');

    // Pending result returns fallback payment instructions.
    const pendingRes = await http()
      .get(`/api/v1/card-payments/${started.body.transactionId}`)
      .set(setup.auth)
      .expect(200);
    expect(pendingRes.body).toMatchObject({
      state: 'pending',
      amount: 2000,
      registrationId: submitted.body.id,
      variableSymbol: submitted.body.variableSymbol,
      firstNames: ['Klara'],
    });
    expect(pendingRes.body.payment).not.toBeNull();

    // Settling at Comgate transitions to paid and records the ledger payment.
    payments().settle(started.body.transactionId, 'paid');
    const paidRes = await http().get(`/api/v1/card-payments/${started.body.transactionId}`).set(setup.auth).expect(200);
    expect(paidRes.body).toMatchObject({
      state: 'paid',
      amount: 2000,
      registrationId: submitted.body.id,
      payment: null,
    });

    const ledgerPayments = await query<{ amount: number; source: string }>(
      'SELECT amount, source FROM payments WHERE registration_id = $1',
      [submitted.body.id],
    );
    expect(ledgerPayments).toEqual([{ amount: 2000, source: 'gateway' }]);
  });

  it('isolates Organisations strictly across every v1 endpoint and rejects revoked keys', async () => {
    const orgA = await setupCampWithApiKey({ campName: 'Tábor A', campSlug: 'tabor-a' });
    const orgB = await setupCampWithApiKey({ campName: 'Tábor B', campSlug: 'tabor-b' });

    const idempotencyKeyB = randomUUID();
    await http()
      .post('/api/v1/camps/tabor-b/registrations')
      .set(orgB.auth)
      .send({
        idempotencyKey: idempotencyKeyB,
        turnusId: orgB.turnusId,
        submission: {
          registration: {
            guardianFirstName: 'Jan',
            guardianLastName: 'Druhý',
            guardianEmail: 'jan.druhy@example.com',
            guardianPhone: '+420 987 654 321',
            transport: 'own',
          },
          participants: [{ firstName: 'Tomas', lastName: 'Druhý', birthDate: '2016-05-01', gender: 'boy' }],
        },
        paymentChoice: 'full',
        discountCode: null,
        declarations: [
          { id: orgB.declarationWithFileId, accepted: true },
          { id: orgB.declarationPlainId, accepted: true },
        ],
        invoiceRequest: null,
      })
      .expect(201);

    const cardB = (
      await http().post('/api/v1/card-payments').set(orgB.auth).send({ idempotencyKey: idempotencyKeyB }).expect(201)
    ).body;

    // Org A's key cannot reach any of Org B's resources, even by guessed slug, UUID or transactionId.
    const listA = await http().get('/api/v1/camps').set(orgA.auth).expect(200);
    expect(listA.body.map((c: { id: string }) => c.id)).toEqual([orgA.campId]);

    await http().get('/api/v1/camps/tabor-b').set(orgA.auth).expect(404);
    await http().get('/api/v1/camps/tabor-b/turnusy').set(orgA.auth).expect(404);
    await http().get('/api/v1/camps/tabor-b/registration-form').set(orgA.auth).expect(404);
    await http()
      .get(`/api/v1/camps/tabor-b/declarations/${orgB.declarationWithFileId}/file`)
      .set(orgA.auth)
      .expect(404);
    await http()
      .post('/api/v1/camps/tabor-b/registrations/prihlasky')
      .set(orgA.auth)
      .send({ idempotencyKey: idempotencyKeyB })
      .expect(404);
    await http().post('/api/v1/card-payments').set(orgA.auth).send({ idempotencyKey: idempotencyKeyB }).expect(404);
    await http().get(`/api/v1/card-payments/${cardB.transactionId}`).set(orgA.auth).expect(404);

    // Revoking Org A's key immediately blocks /v1.
    await http().delete(`/api/organisation/api-keys/${orgA.apiKeyId}`).set(orgA.owner).expect(200);
    const afterRevoke = await http().get('/api/v1/camps').set(orgA.auth).expect(401);
    expect(afterRevoke.body.code).toBe('api_key_invalid');
  });
});
