import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';

import { auditChangesOf, type AuditEntry, type AuditTexts } from '@repo/schema/audit';
import { DEFAULT_HEALTH_FORM_DEFINITION } from '@repo/schema/health';
import { ACCESS_HEADERS } from '@repo/schema/shared';
import { WEBHOOK_OPERATIONAL_EVENT_TYPES, type WebhookOperationalEventType } from '@repo/schema/webhooks';

import { UnitOfWork } from '../../../core/database/unit-of-work.ts';
import { RegistrationRepository } from '../../../repositories/registrations/registration/registration.repository.ts';
import {
  createAdmin,
  createCamp,
  createGuardianSession,
  createOrganisation,
  FAKE_INVOICE_REQUEST,
  OPEN_TURNUS,
  organisationHost,
  submitRegistration,
  type RequestHeaders,
} from '../../../testing/fixtures.ts';
import { RGBA_PNG } from '../../../testing/images.ts';
import { withClient } from '../../../testing/services/postgres.ts';
import { useTestApp } from '../../../testing/test-app.ts';
import { CampService } from '../../camps/camp/services/camp.service.ts';
import { RegistrationFormService } from '../../camps/registration-form/services/registration-form.service.ts';
import { TurnusService } from '../../camps/turnus/services/turnus.service.ts';
import { HealthFormService } from '../../health/health-form/services/health-form.service.ts';

const HOOK_MINIMAL_URL = 'https://hooks.example.cz/minimal';
const HOOK_STANDARD_URL = 'https://hooks.example.cz/standard';
const HOOK_STANDARD_URLS_URL = 'https://hooks.example.cz/standard-urls';
const HOOK_FULL_URLS_URL = 'https://hooks.example.cz/full-urls';

const MINIMAL_PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');
const TSHIRT_FIELD_ID = '0195a000-0000-7000-8000-000000000333';
const BOARDING_FIELD_ID = '0195a000-0000-7000-8000-000000000334';
const FAKE_BIRTH_NUMBER = '160504/0019';
const FAKE_HEALTH_NOTE = 'Ukázková alergie na včelí bodnutí';
const FAKE_LETTER_BODY = 'Ahoj z domova, držíme palce na táborové hře!';
const FAKE_MEDICATION_NAME = 'Ukázkový antihistaminik 5 mg';

function must<T>(value: T | null | undefined, label: string): T {
  if (value === null || value === undefined) {
    throw new Error(`Expected ${label} to be defined`);
  }

  return value;
}

function downloadTokenOf(url: string): string {
  return must(url.split('/downloads/')[1], `download token in ${url}`);
}

interface ReceivedEnvelope {
  readonly apiVersion: string;
  readonly eventId: string;
  readonly eventType: string;
  readonly occurredAt: string;
  readonly payloadLevel: 'minimal' | 'standard' | 'full';
  readonly organisation: { readonly id: string; readonly name: string; readonly subdomain: string };
  readonly camp: { readonly id: string; readonly name: string; readonly slug: string } | null;
  readonly actor: { readonly kind: string; readonly source?: string };
  readonly data: Record<string, unknown>;
}

describe('webhooks: all 15 domain events, privacy levels, download URLs, camp scoping, erasure and audit log', () => {
  const testApp = useTestApp();
  const { app, http, clock, database, jobs, payments, webhooks } = testApp;

  let organisationId: string;
  let owner: RequestHeaders;
  let campId: string;
  let campSlug: string;
  let turnus1Id: string;
  let turnus2Id: string;

  const query = <T>(sql: string, values: unknown[] = []) =>
    withClient(database().ownerUrl, async (client) => (await client.query(sql, values)).rows as T[]);

  const receivedFor = (url: string, eventType: WebhookOperationalEventType): ReceivedEnvelope[] =>
    webhooks()
      .sent.filter((entry) => entry.url === url && (entry.json as ReceivedEnvelope).eventType === eventType)
      .map((entry) => entry.json as ReceivedEnvelope);

  const createAllFourHooks = async (
    events: readonly WebhookOperationalEventType[] = WEBHOOK_OPERATIONAL_EVENT_TYPES,
  ) => {
    await http()
      .post('/api/organisation/webhooks')
      .set(owner)
      .send({
        name: 'Minimal Hook',
        url: HOOK_MINIMAL_URL,
        events: [...events],
        payloadLevel: 'minimal',
        includeDownloadUrls: true, // Must never emit download URLs on minimal.
        acknowledgeExternalTransfer: true,
      })
      .expect(201);
    await http()
      .post('/api/organisation/webhooks')
      .set(owner)
      .send({
        name: 'Standard No URLs',
        url: HOOK_STANDARD_URL,
        events: [...events],
        payloadLevel: 'standard',
        includeDownloadUrls: false,
      })
      .expect(201);
    await http()
      .post('/api/organisation/webhooks')
      .set(owner)
      .send({
        name: 'Standard With URLs',
        url: HOOK_STANDARD_URLS_URL,
        events: [...events],
        payloadLevel: 'standard',
        includeDownloadUrls: true,
        acknowledgeExternalTransfer: true,
      })
      .expect(201);
    await http()
      .post('/api/organisation/webhooks')
      .set(owner)
      .send({
        name: 'Full With URLs',
        url: HOOK_FULL_URLS_URL,
        events: [...events],
        payloadLevel: 'full',
        includeDownloadUrls: true,
        acknowledgeExternalTransfer: true,
      })
      .expect(201);
  };

  beforeEach(async () => {
    // Set clock inside the 14-day pre-camp Camp letter writing window for OPEN_TURNUS (2027-07-04..2027-07-17).
    clock().set(new Date('2027-06-25T10:00:00.000Z'));
    organisationId = await createOrganisation(app());
    const createdOwner = await createAdmin(app(), { memberOf: [organisationId], owner: true });
    owner = createdOwner.headers(organisationId);

    campSlug = 'lesni-udoli';
    campId = await createCamp(app(), organisationId, 'Letní tábor Lesní údolí', campSlug);

    // Enable all camp modules (consents, documents, invoiceRequests, healthRecord, campLetters + shareLinks)
    // and publish a registration form asking for rodné číslo, healthNote, and a plain custom field + Health form.
    await app()
      .get(UnitOfWork)
      .run(organisationId, async () => {
        const system = { kind: 'system' } as const;
        const camps = app().get(CampService);
        const turnusy = app().get(TurnusService);
        const regForms = app().get(RegistrationFormService);
        const healthForms = app().get(HealthFormService);

        await camps.update(system, campId, {
          modules: {
            consents: true,
            documents: true,
            generatedDocuments: false,
            invoiceRequests: true,
            healthRecord: true,
            campHealthLog: false,
            oddily: false,
            campLetters: true,
            vedouci: false,
          },
          campLettersShareLinksEnabled: true,
        });

        turnus1Id = (await turnusy.create(system, campId, { ...OPEN_TURNUS, name: '1. turnus 2027', deposit: 2000 }))
          .id;
        turnus2Id = (
          await turnusy.create(system, campId, {
            ...OPEN_TURNUS,
            name: '2. turnus 2027',
            startDate: '2027-07-18',
            endDate: '2027-07-31',
            deposit: 2000,
          })
        ).id;

        await regForms.saveDraft(system, campId, {
          definition: {
            standard: [
              { key: 'birthNumber', state: 'optional' },
              { key: 'healthNote', state: 'optional' },
            ],
            custom: [
              {
                id: BOARDING_FIELD_ID,
                scope: 'registration',
                type: 'short_text',
                label: 'Nástupní místo',
                hint: null,
                required: false,
                health: false,
              },
              {
                id: TSHIRT_FIELD_ID,
                scope: 'participant',
                type: 'short_text',
                label: 'Velikost trička',
                hint: null,
                required: false,
                health: false,
              },
            ],
          },
          maxParticipants: 4,
          declarations: [],
        });
        await regForms.publish(system, campId);

        await healthForms.saveDraft(system, campId, {
          definition: DEFAULT_HEALTH_FORM_DEFINITION,
          completeByDaysBeforeStart: 3,
        });
        await healthForms.publish(system, campId);
      });
  });

  it('triggers all 15 operational events end-to-end with strict privacy isolation and 15-minute signed download URLs', async () => {
    await createAllFourHooks();
    const pubHeaders = { Host: await organisationHost(app(), organisationId), [ACCESS_HEADERS.csrf]: '1' };

    // --- 1. registration.created (public) + 6. invoice_request.created (on submission) ---
    const publicSubmitted = await http()
      .post(`/api/public-camps/${campSlug}/registrations`)
      .set(pubHeaders)
      .send({
        turnusId: turnus1Id,
        idempotencyKey: randomUUID(),
        paymentChoice: 'deposit',
        discountCode: null,
        declarations: [],
        invoiceRequest: FAKE_INVOICE_REQUEST,
        submission: {
          registration: {
            guardianFirstName: 'Jana',
            guardianLastName: 'Ukázková',
            guardianEmail: 'jana.ukazkova@example.test',
            guardianPhone: '+420 600 000 001',
            [BOARDING_FIELD_ID]: 'Praha - hlavní nádraží',
          },
          participants: [
            {
              firstName: 'Petr',
              lastName: 'Ukázkový',
              birthDate: '2016-05-04',
              birthNumber: FAKE_BIRTH_NUMBER,
              healthNote: FAKE_HEALTH_NOTE,
              [TSHIRT_FIELD_ID]: 'M',
            },
            {
              firstName: 'Lucie',
              lastName: 'Ukázková',
              birthDate: '2017-03-12',
              [TSHIRT_FIELD_ID]: 'S',
            },
          ],
        },
      })
      .expect(201);
    const registrationId: string = publicSubmitted.body.id;

    // Drain jobs (generates Přihlášky + delivers webhooks).
    await jobs().drain();

    const participants = await app()
      .get(UnitOfWork)
      .run(organisationId, () => app().get(RegistrationRepository).listParticipants(registrationId));
    const participant1Id = must(participants[0], 'participant 1').id;
    const participant2Id = must(participants[1], 'participant 2').id;

    // Verify registration.created across minimal, standard, standard+urls, full+urls.
    const regMin = must(receivedFor(HOOK_MINIMAL_URL, 'registration.created')[0], 'regMin');
    const regStd = must(receivedFor(HOOK_STANDARD_URL, 'registration.created')[0], 'regStd');
    const regStdUrls = must(receivedFor(HOOK_STANDARD_URLS_URL, 'registration.created')[0], 'regStdUrls');
    const regFullUrls = must(receivedFor(HOOK_FULL_URLS_URL, 'registration.created')[0], 'regFullUrls');

    expect(regMin.actor).toEqual({ kind: 'guardian', source: 'public' });
    expect(regMin.data.registrationId).toBe(registrationId);
    expect(regMin.data.participantCount).toBe(2);
    expect(regMin.data.adminUrl).toBe(`https://app.campie.test/prihlasky/${registrationId}`);
    // Minimal contains ZERO names, emails, phones, rodné číslo, health note, or download URLs.
    const regMinJson = JSON.stringify(regMin);
    expect(regMinJson).not.toContain('Jana');
    expect(regMinJson).not.toContain('Ukázková');
    expect(regMinJson).not.toContain('jana.ukazkova@example.test');
    expect(regMinJson).not.toContain('+420 600');
    expect(regMinJson).not.toContain(FAKE_BIRTH_NUMBER);
    expect(regMinJson).not.toContain(FAKE_HEALTH_NOTE);
    expect(regMinJson).not.toContain('/downloads/');

    // Standard contains operational summary + plain custom answers, strictly excludes birthNumber & healthNote.
    const regStdJson = JSON.stringify(regStd);
    expect(regStdJson).toContain('jana.ukazkova@example.test');
    expect(regStdJson).toContain('Petr');
    expect(regStdJson).toContain(`"${TSHIRT_FIELD_ID}":"M"`);
    expect(regStd.data.answers).toEqual({ [BOARDING_FIELD_ID]: 'Praha - hlavní nádraží' });
    expect(regStdJson).not.toContain(FAKE_BIRTH_NUMBER);
    expect(regStdJson).not.toContain(FAKE_HEALTH_NOTE);
    expect(regStdJson).not.toContain('/downloads/');

    // Full contains decrypted birthNumber & healthNote.
    const regFullParticipants = regFullUrls.data.participants as Record<string, unknown>[];
    expect(regFullParticipants[0]?.birthNumber).toBe(FAKE_BIRTH_NUMBER);
    expect(regFullParticipants[0]?.healthNote).toBe(FAKE_HEALTH_NOTE);
    // Standard+URLs & Full+URLs: Přihláška is either null (still generating) or carries a 15-min api.localhost URL.
    const stdPrihlaska =
      (regStdUrls.data.participants as { prihlaskaFile: { downloadUrl?: string } | null }[])[0]?.prihlaskaFile ?? null;
    expect(
      stdPrihlaska === null || (stdPrihlaska.downloadUrl ?? '').startsWith('https://api.campie.test/downloads/'),
    ).toBe(true);

    // Verify invoice_request.created fired on submission.
    const invCreatedStd = receivedFor(HOOK_STANDARD_URL, 'invoice_request.created')[0];
    expect(invCreatedStd?.actor).toEqual({ kind: 'guardian', source: 'public' });
    expect(invCreatedStd?.data.companyName).toBe(FAKE_INVOICE_REQUEST.companyName);
    expect(invCreatedStd?.data.amount).toBe(FAKE_INVOICE_REQUEST.amount);

    // --- registration.created via External /v1 API (actor.kind = 'api', source = 'api') ---
    const createdKey = await http()
      .post('/api/organisation/api-keys')
      .set(owner)
      .send({ name: 'Web API Key', allowedReturnOrigins: [] })
      .expect(201);
    await http()
      .post(`/api/v1/camps/${campSlug}/registrations`)
      .set('Authorization', `Bearer ${createdKey.body.secret as string}`)
      .set('X-Client-Ip', '198.51.100.22')
      .send({
        turnusId: turnus1Id,
        idempotencyKey: randomUUID(),
        paymentChoice: 'full',
        discountCode: null,
        declarations: [],
        invoiceRequest: null,
        submission: {
          registration: {
            guardianFirstName: 'Karel',
            guardianLastName: 'Apiový',
            guardianEmail: 'karel.api@example.test',
            guardianPhone: '+420 600 000 002',
          },
          participants: [{ firstName: 'Tomáš', lastName: 'Apiový', birthDate: '2016-01-10' }],
        },
      })
      .expect(201);

    // --- registration.created via Admin manual create (actor.kind = 'admin', source = 'admin') ---
    await http()
      .post(`/api/camps/${campId}/registrations`)
      .set(owner)
      .send({
        turnusId: turnus1Id,
        idempotencyKey: randomUUID(),
        paymentChoice: 'full',
        discountCode: null,
        declarations: [],
        sendConfirmation: false,
        cashDeposit: false,
        submission: {
          registration: {
            guardianFirstName: 'Eva',
            guardianLastName: 'Správcová',
            guardianEmail: 'eva.spravcova@example.test',
            guardianPhone: '+420 600 000 003',
          },
          participants: [{ firstName: 'Adam', lastName: 'Správcový', birthDate: '2016-02-15' }],
        },
      })
      .expect(201);
    await jobs().drain();

    const regCreatedActors = receivedFor(HOOK_MINIMAL_URL, 'registration.created').map((entry) => entry.actor);
    expect(regCreatedActors).toEqual([
      { kind: 'guardian', source: 'public' },
      { kind: 'api', source: 'api' },
      { kind: 'admin', source: 'admin' },
    ]);

    // --- 2. registration.moved ---
    webhooks().reset();
    await http().post(`/api/registrations/${registrationId}/move`).set(owner).send({ turnusId: turnus2Id }).expect(201);
    await jobs().drain();

    const movedMin = receivedFor(HOOK_MINIMAL_URL, 'registration.moved')[0];
    const movedStd = receivedFor(HOOK_STANDARD_URL, 'registration.moved')[0];
    const movedFull = receivedFor(HOOK_FULL_URLS_URL, 'registration.moved')[0];
    expect(movedMin?.actor).toEqual({ kind: 'admin' });
    expect(movedMin?.data).toMatchObject({
      registrationId,
      fromTurnusId: turnus1Id,
      fromTurnusName: '1. turnus 2027',
      toTurnusId: turnus2Id,
      toTurnusName: '2. turnus 2027',
    });
    expect(JSON.stringify(movedStd)).not.toContain(FAKE_BIRTH_NUMBER);
    expect(JSON.stringify(movedFull)).toContain(FAKE_BIRTH_NUMBER);

    // Move back to turnus1 so Camp letter writing window is open for our clock (2027-06-25).
    await http().post(`/api/registrations/${registrationId}/move`).set(owner).send({ turnusId: turnus1Id }).expect(201);
    await jobs().drain();

    // --- 5. payment.recorded (manual, correcting, and Comgate gateway) ---
    webhooks().reset();
    await http()
      .post(`/api/registrations/${registrationId}/payments`)
      .set(owner)
      .send({
        kind: 'payment',
        amount: 2000,
        paidOn: '2027-06-25',
        note: 'Bankovní převod záloha',
        payer: 'guardian',
      })
      .expect(201);
    await http()
      .post(`/api/registrations/${registrationId}/payments`)
      .set(owner)
      .send({
        kind: 'correction',
        amount: 500,
        paidOn: '2027-06-25',
        note: 'Oprava překlepu',
        payer: 'guardian',
      })
      .expect(201);

    // Configure fake Comgate gateway and trigger gateway payment callback.
    await http()
      .put('/api/organisation-settings/payment-gateway')
      .set(owner)
      .send({ merchantId: '111111', secret: 'test-comgate-secret' })
      .expect(200);
    const { headers: guardianHeaders } = await createGuardianSession(
      app(),
      organisationId,
      'jana.ukazkova@example.test',
    );
    await http()
      .post(`/api/portal/registrations/${registrationId}/card-payment`)
      .set(guardianHeaders)
      .send({ amount: 'due_now' })
      .expect(201);
    const transId = must(payments().created.at(-1), 'created gateway payment').transactionId;
    payments().settle(transId, 'paid');
    await http()
      .post(`/api/webhooks/comgate/${organisationId}`)
      .type('form')
      .send({ transId, status: 'PAID' })
      .expect(200);
    await jobs().drain();

    const paymentEvents = receivedFor(HOOK_STANDARD_URL, 'payment.recorded');
    expect(paymentEvents).toHaveLength(3);
    expect(paymentEvents[0]).toMatchObject({
      actor: { kind: 'admin' },
      data: { amount: 2000, isCorrecting: false, source: 'manual', payer: 'guardian' },
    });
    expect(paymentEvents[1]).toMatchObject({
      actor: { kind: 'admin' },
      data: { amount: -500, isCorrecting: true, source: 'manual', payer: 'guardian' },
    });
    expect(paymentEvents[2]).toMatchObject({
      actor: { kind: 'gateway' },
      data: { isCorrecting: false, source: 'comgate', payer: 'guardian' },
    });

    // --- 7. invoice_request.updated (guardian + admin) & 8. invoice_request.invoiced (PDF upload flips state) ---
    webhooks().reset();
    await http()
      .put(`/api/portal/registrations/${registrationId}/invoice-request`)
      .set(guardianHeaders)
      .send({ ...FAKE_INVOICE_REQUEST, amount: 4000 })
      .expect(200);
    await http()
      .post(`/api/registrations/${registrationId}/invoice-request/files`)
      .set(owner)
      .attach('file', MINIMAL_PDF, { filename: 'faktura-2027.pdf', contentType: 'application/pdf' })
      .expect(201);
    await jobs().drain();

    const invUpdated = receivedFor(HOOK_STANDARD_URL, 'invoice_request.updated');
    expect(invUpdated).toHaveLength(1);
    expect(invUpdated[0]?.actor).toEqual({ kind: 'guardian' });
    expect(invUpdated[0]?.data.amount).toBe(4000);

    const invInvoicedNoUrl = must(receivedFor(HOOK_STANDARD_URL, 'invoice_request.invoiced')[0], 'invInvoicedNoUrl');
    const invInvoicedWithUrl = must(
      receivedFor(HOOK_STANDARD_URLS_URL, 'invoice_request.invoiced')[0],
      'invInvoicedWithUrl',
    );
    expect(invInvoicedNoUrl.actor).toEqual({ kind: 'admin' });
    expect(invInvoicedNoUrl.data.invoiceFileCount).toBe(1);
    const noUrlFile = must(
      (invInvoicedNoUrl.data.invoiceFiles as { downloadUrl?: string; fileName: string }[])[0],
      'noUrlFile',
    );
    expect(noUrlFile.fileName).toBe('faktura-2027.pdf');
    expect(noUrlFile.downloadUrl).toBeUndefined();

    const withUrlFile = must((invInvoicedWithUrl.data.invoiceFiles as { downloadUrl?: string }[])[0], 'withUrlFile');
    const invoiceUrl = must(withUrlFile.downloadUrl, 'invoice downloadUrl');
    expect(invoiceUrl).toMatch(/^https:\/\/api\.campie\.test\/downloads\//);
    await http()
      .get(`/api/downloads/${downloadTokenOf(invoiceUrl)}`)
      .expect(200);

    // --- 9. consent.signed (with declinedItems) & 10. consent.withdrawn ---
    webhooks().reset();
    const yesNoItemId = randomUUID();
    const ackItemId = randomUUID();
    const consentCreated = await http()
      .post(`/api/camps/${campId}/consents`)
      .set(owner)
      .send({
        title: 'Souhlas s fotografováním',
        introduction: 'Prosíme o vyjádření.',
        withdrawable: true,
        items: [
          { id: yesNoItemId, kind: 'yes_no', text: 'Souhlasím s fotkami na webu' },
          { id: ackItemId, kind: 'must_agree', text: 'Beru na vědomí táborový řád' },
        ],
        fileId: null,
      })
      .expect(201);
    const consentId: string = consentCreated.body.id;
    const consentVersionId: string = consentCreated.body.versions[0].id;

    await http()
      .post(
        `/api/portal/registrations/${registrationId}/participants/${participant1Id}/consents/${consentId}/signatures`,
      )
      .set(guardianHeaders)
      .send({
        consentVersionId,
        answers: { [yesNoItemId]: false, [ackItemId]: true },
        signerName: 'Jana Ukázková',
        signerPlace: 'Praha',
      })
      .expect(201);
    await jobs().drain();

    const consentSignedStd = receivedFor(HOOK_STANDARD_URL, 'consent.signed')[0];
    expect(consentSignedStd?.actor).toEqual({ kind: 'guardian' });
    expect(consentSignedStd?.data.declinedItemCount).toBe(1);
    expect(consentSignedStd?.data.declinedItems).toEqual([{ key: yesNoItemId, label: 'Souhlasím s fotkami na webu' }]);

    await http()
      .post(
        `/api/portal/registrations/${registrationId}/participants/${participant1Id}/consents/${consentId}/withdrawal`,
      )
      .set(guardianHeaders)
      .expect(201);
    await jobs().drain();

    const consentWithdrawnStd = receivedFor(HOOK_STANDARD_URL, 'consent.withdrawn')[0];
    expect(consentWithdrawnStd?.actor).toEqual({ kind: 'guardian' });
    expect(consentWithdrawnStd?.data.withdrawnByEmail).toBe('jana.ukazkova@example.test');

    // --- 11. document.uploaded & 12. document.reviewed (both non-health & health-flagged) ---
    webhooks().reset();
    const regularDocType = await http()
      .post(`/api/camps/${campId}/document-types`)
      .set(owner)
      .send({
        kind: 'requirement',
        name: 'Kartička pojištěnce',
        description: 'Kopie kartičky',
        dueDate: null,
        health: false,
        generatedTemplate: null,
        submissionMode: 'anytime',
        openDaysBeforeStart: null,
        turnusIds: [],
      })
      .expect(201);
    const healthDocType = await http()
      .post(`/api/camps/${campId}/document-types`)
      .set(owner)
      .send({
        kind: 'requirement',
        name: 'Posudek o zdravotní způsobilosti',
        description: 'Od lékaře',
        dueDate: null,
        health: true,
        generatedTemplate: null,
        submissionMode: 'anytime',
        openDaysBeforeStart: null,
        turnusIds: [],
      })
      .expect(201);

    // Guardian uploads regular doc -> admin returns -> guardian re-uploads -> admin approves.
    const regularUploaded = await http()
      .post(
        `/api/portal/registrations/${registrationId}/participants/${participant1Id}/documents/${regularDocType.body.id as string}`,
      )
      .set(guardianHeaders)
      .attach('file', MINIMAL_PDF, { filename: 'karticka.pdf', contentType: 'application/pdf' })
      .expect(201);
    const regularUploadId: string =
      regularUploaded.body.participants[0].uploads[regularDocType.body.id as string][0].id;

    // Admin uploads health-flagged doc on Guardian's behalf (approved at once).
    await http()
      .post(
        `/api/registrations/${registrationId}/participants/${participant1Id}/documents/${healthDocType.body.id as string}`,
      )
      .set(owner)
      .attach('file', MINIMAL_PDF, { filename: 'posudek-lekar.pdf', contentType: 'application/pdf' })
      .expect(201);

    await http()
      .post(`/api/document-uploads/${regularUploadId}/return`)
      .set(owner)
      .send({ note: 'Nečitelný sken, nahrajte prosím znovu' })
      .expect(201);
    await jobs().drain();

    // Check document.uploaded download URL gating: regular doc gets URL on standard+urls, health doc does NOT!
    const uploadedStdUrls = receivedFor(HOOK_STANDARD_URLS_URL, 'document.uploaded');
    const uploadedFullUrls = receivedFor(HOOK_FULL_URLS_URL, 'document.uploaded');
    expect(uploadedStdUrls).toHaveLength(2);
    const regularStdDoc = must(
      uploadedStdUrls.find((entry) => entry.data.isHealth === false),
      'regularStdDoc',
    );
    const healthStdDoc = must(
      uploadedStdUrls.find((entry) => entry.data.isHealth === true),
      'healthStdDoc',
    );
    const healthFullDoc = must(
      uploadedFullUrls.find((entry) => entry.data.isHealth === true),
      'healthFullDoc',
    );

    expect((regularStdDoc.data.file as { downloadUrl?: string }).downloadUrl).toMatch(
      /^https:\/\/api\.campie\.test\/downloads\//,
    );
    expect((healthStdDoc.data.file as { downloadUrl?: string; fileName: string }).fileName).toBe('posudek-lekar.pdf');
    expect((healthStdDoc.data.file as { downloadUrl?: string }).downloadUrl).toBeUndefined();
    const healthDocUrl = must((healthFullDoc.data.file as { downloadUrl?: string }).downloadUrl, 'healthDocUrl');
    expect(healthDocUrl).toMatch(/^https:\/\/api\.campie\.test\/downloads\//);
    await http()
      .get(`/api/downloads/${downloadTokenOf(healthDocUrl)}`)
      .expect(200);

    // Check document.reviewed (Returned) and also trigger Approved on a new upload.
    const returnedEvent = receivedFor(HOOK_STANDARD_URL, 'document.reviewed')[0];
    expect(returnedEvent?.data.status).toBe('returned');
    expect(returnedEvent?.data.reviewNote).toBe('Nečitelný sken, nahrajte prosím znovu');

    const reuploaded = await http()
      .post(
        `/api/portal/registrations/${registrationId}/participants/${participant1Id}/documents/${regularDocType.body.id as string}`,
      )
      .set(guardianHeaders)
      .attach('file', MINIMAL_PDF, { filename: 'karticka-nova.pdf', contentType: 'application/pdf' })
      .expect(201);
    const secondUploadId: string = reuploaded.body.participants[0].uploads[regularDocType.body.id as string][0].id;
    await http().post(`/api/document-uploads/${secondUploadId}/approve`).set(owner).expect(201);
    await jobs().drain();

    const reviewedEvents = receivedFor(HOOK_STANDARD_URL, 'document.reviewed');
    expect(reviewedEvents.map((entry) => entry.data.status)).toEqual(['returned', 'approved']);

    // --- 13. health_record.completed (guardian + attachment) & 14. health_record.reopened ---
    webhooks().reset();
    await http()
      .post(`/api/portal/registrations/${registrationId}/participants/${participant1Id}/health-record/attachments`)
      .set(guardianHeaders)
      .field('label', 'Lékařská zpráva')
      .attach('file', MINIMAL_PDF, { filename: 'zprava-alergologie.pdf', contentType: 'application/pdf' })
      .expect(201);
    await http()
      .post(`/api/portal/registrations/${registrationId}/participants/${participant1Id}/health-record/complete`)
      .set(guardianHeaders)
      .send({
        version: 1,
        answers: { allergiesOther: 'Pyl břízy' },
        medications: [
          {
            name: FAKE_MEDICATION_NAME,
            dosage: '1 tableta ráno',
            purpose: 'Alergie',
            selfAdminister: false,
          },
        ],
      })
      .expect(200);
    await jobs().drain();

    const hrMin = must(receivedFor(HOOK_MINIMAL_URL, 'health_record.completed')[0], 'hrMin');
    const hrStdUrls = must(receivedFor(HOOK_STANDARD_URLS_URL, 'health_record.completed')[0], 'hrStdUrls');
    const hrFullUrls = must(receivedFor(HOOK_FULL_URLS_URL, 'health_record.completed')[0], 'hrFullUrls');

    expect(hrMin.actor).toEqual({ kind: 'guardian' });
    expect(hrMin.data.medicationCount).toBe(1);
    expect(hrMin.data.attachmentCount).toBe(1);
    expect(JSON.stringify(hrMin)).not.toContain('Pyl břízy');
    expect(JSON.stringify(hrMin)).not.toContain(FAKE_MEDICATION_NAME);

    // Standard+URLs carries attachment metadata ONLY - zero answers, zero medications, zero download URLs.
    const hrStdJson = JSON.stringify(hrStdUrls);
    expect(hrStdJson).not.toContain('Pyl břízy');
    expect(hrStdJson).not.toContain(FAKE_MEDICATION_NAME);
    expect(hrStdJson).not.toContain('/downloads/');
    expect((hrStdUrls.data.attachments as { fileName: string }[])[0]?.fileName).toBe('zprava-alergologie.pdf');

    // Full+URLs carries decrypted answers, medications, and working 15-min attachment download URL.
    expect(hrFullUrls.data.answers).toEqual({ allergiesOther: 'Pyl břízy' });
    expect(hrFullUrls.data.medications).toEqual([
      {
        name: FAKE_MEDICATION_NAME,
        dosage: '1 tableta ráno',
        purpose: 'Alergie',
        selfAdminister: false,
      },
    ]);
    const hrAttachmentUrl = must(
      (hrFullUrls.data.attachments as { downloadUrl?: string }[])[0]?.downloadUrl,
      'hrAttachmentUrl',
    );
    expect(hrAttachmentUrl).toMatch(/^https:\/\/api\.campie\.test\/downloads\//);
    await http()
      .get(`/api/downloads/${downloadTokenOf(hrAttachmentUrl)}`)
      .expect(200);

    // Admin reopens health record -> health_record.reopened.
    await http()
      .post(`/api/participants/${participant1Id}/health-record/reopen`)
      .set(owner)
      .send({ note: 'Doplňte prosím pojišťovnu' })
      .expect(200);
    await jobs().drain();

    const hrReopenStd = receivedFor(HOOK_STANDARD_URL, 'health_record.reopened')[0];
    const hrReopenFull = receivedFor(HOOK_FULL_URLS_URL, 'health_record.reopened')[0];
    expect(hrReopenStd?.actor).toEqual({ kind: 'admin' });
    expect(hrReopenStd?.data.status).toBe('in_progress');
    expect(JSON.stringify(hrReopenStd)).not.toContain(FAKE_MEDICATION_NAME);
    expect(JSON.stringify(hrReopenFull)).toContain(FAKE_MEDICATION_NAME);

    // --- 15. camp_letter.submitted (Guardian portal + photo, and Share link) ---
    webhooks().reset();
    const letterCreated = await http()
      .post(`/api/portal/participants/${participant1Id}/camp-letters`)
      .set(guardianHeaders)
      .send({
        targetDeliveryDate: '2027-07-06',
        recipientTitle: 'Milý Petře',
        body: FAKE_LETTER_BODY,
        senderName: 'Máma a Táta',
      })
      .expect(201);
    const letterId: string = letterCreated.body.id;
    // Upload back-side photo before draining jobs so fresh-from-DB assembly includes photo metadata / full URL.
    await http()
      .post(`/api/portal/camp-letters/${letterId}/photo`)
      .set(guardianHeaders)
      .attach('file', RGBA_PNG, { filename: 'pohlednice.png', contentType: 'image/png' })
      .expect(200);

    // Also create a relative share link and submit a Camp letter through it.
    const shareLink = await http()
      .post(`/api/portal/participants/${participant1Id}/letter-share-links`)
      .set(guardianHeaders)
      .expect(201);
    await http()
      .post(`/api/public-camp-letters/${shareLink.body.token as string}/letters`)
      .set(pubHeaders)
      .send({
        targetDeliveryDate: '2027-07-07',
        recipientTitle: 'Ahoj Petříku',
        body: 'Pozdrav od babičky!',
        senderName: 'Babička Jana',
        writerEmail: 'babicka@example.test',
      })
      .expect(201);
    await jobs().drain();

    const letterMin = receivedFor(HOOK_MINIMAL_URL, 'camp_letter.submitted');
    const letterStdUrls = receivedFor(HOOK_STANDARD_URLS_URL, 'camp_letter.submitted');
    const letterFullUrls = receivedFor(HOOK_FULL_URLS_URL, 'camp_letter.submitted');
    expect(letterMin).toHaveLength(2);
    expect(letterMin[0]?.data.writerKind).toBe('guardian');
    expect(letterMin[1]?.data.writerKind).toBe('share_link');

    // Standard+URLs carries photo metadata ONLY - strictly excludes body, recipientTitle, senderDisplayName, photo URL.
    const letterStdFirst = must(letterStdUrls[0], 'letterStdFirst');
    const letterFullFirst = must(letterFullUrls[0], 'letterFullFirst');
    const letterStdJson = JSON.stringify(letterStdFirst);
    expect(letterStdJson).not.toContain(FAKE_LETTER_BODY);
    expect(letterStdJson).not.toContain('Milý Petře');
    expect(letterStdJson).not.toContain('Máma a Táta');
    expect(letterStdJson).not.toContain('/downloads/');
    expect((letterStdFirst.data.photo as { fileName: string }).fileName).toBe('pohlednice.png');

    // Full+URLs carries decrypted text + working 15-min signed photo URL.
    expect(letterFullFirst.data.recipientTitle).toBe('Milý Petře');
    expect(letterFullFirst.data.body).toBe(FAKE_LETTER_BODY);
    expect(letterFullFirst.data.senderDisplayName).toBe('Máma a Táta');
    const photoUrl = must((letterFullFirst.data.photo as { downloadUrl?: string }).downloadUrl, 'photoUrl');
    expect(photoUrl).toMatch(/^https:\/\/api\.campie\.test\/downloads\//);
    await http()
      .get(`/api/downloads/${downloadTokenOf(photoUrl)}`)
      .expect(200);

    // --- 3. participant.cancelled (individual + cancel all) ---
    webhooks().reset();
    await http()
      .post(`/api/registrations/${registrationId}/participants/${participant1Id}/cancel`)
      .set(owner)
      .expect(200);
    await http().post(`/api/registrations/${registrationId}/cancel`).set(owner).expect(200);
    await jobs().drain();

    const cancelledMin = receivedFor(HOOK_MINIMAL_URL, 'participant.cancelled');
    const cancelledFull = receivedFor(HOOK_FULL_URLS_URL, 'participant.cancelled');
    expect(cancelledMin.map((entry) => entry.data.participantId)).toEqual([participant1Id, participant2Id]);
    expect(cancelledMin[0]?.data.remainingActiveParticipants).toBe(0); // Fresh-from-DB read after both cancelled.
    expect(
      (must(cancelledFull[0], 'cancelledFull[0]').data.participant as { birthNumber: string | null }).birthNumber,
    ).toBe(FAKE_BIRTH_NUMBER);

    // --- 4. registration.erased (cancels pending deliveries, tombstone-only zero PII, invalidates URLs, scrubs audit) ---
    webhooks().reset();
    clock().advance(1000);
    // Trigger a payment event whose delivery is still pending when Erasure runs!
    await http()
      .post(`/api/registrations/${registrationId}/payments`)
      .set(owner)
      .send({
        kind: 'payment',
        amount: 100,
        paidOn: '2027-06-25',
        note: 'Pending před výmazem',
        payer: 'guardian',
      })
      .expect(201);

    // Erase the Registration BEFORE draining the pending payment webhook!
    await http().post(`/api/registrations/${registrationId}/erase`).set(owner).expect(204);
    await jobs().drain();

    // Pending payment.recorded deliveries MUST have been cancelled (never delivered!).
    expect(receivedFor(HOOK_FULL_URLS_URL, 'payment.recorded')).toHaveLength(0);
    const cancelledDeliveries = await query<{ status: string }>(
      `SELECT status FROM webhook_deliveries WHERE registration_id = $1 AND event_type = 'payment.recorded' ORDER BY created_at DESC, id DESC LIMIT 4`,
      [registrationId],
    );
    expect(cancelledDeliveries).toHaveLength(4);
    expect(cancelledDeliveries.every((row) => row.status === 'cancelled')).toBe(true);

    // Tombstone-only registration.erased fired across all 4 hooks with ZERO PII!
    const erasedFull = receivedFor(HOOK_FULL_URLS_URL, 'registration.erased')[0];
    expect(erasedFull?.actor).toEqual({ kind: 'admin' });
    expect(erasedFull?.data).toMatchObject({
      registrationId,
      campId,
      turnusId: turnus1Id,
    });
    const erasedJson = JSON.stringify(erasedFull);
    expect(erasedJson).not.toContain('Jana');
    expect(erasedJson).not.toContain('Petr');
    expect(erasedJson).not.toContain(FAKE_BIRTH_NUMBER);
    expect(erasedJson).not.toContain(FAKE_HEALTH_NOTE);

    // Previously minted signed download URLs for erased files now return 404!
    await http()
      .get(`/api/downloads/${downloadTokenOf(healthDocUrl)}`)
      .expect(404);
    await http()
      .get(`/api/downloads/${downloadTokenOf(hrAttachmentUrl)}`)
      .expect(404);
    await http()
      .get(`/api/downloads/${downloadTokenOf(photoUrl)}`)
      .expect(404);

    // Prior webhook.deliver audit entries targeting this Registration/Participants were scrubbed by erasure
    // while keeping the anonymous audit entries intact!
    const scrubbedAudits = await query<{ changes: unknown; action: string }>(
      `SELECT action, changes FROM audit_entries WHERE action = 'webhook.deliver' AND target_id IN ($1, $2, $3)`,
      [registrationId, participant1Id, participant2Id],
    );
    expect(scrubbedAudits.length).toBeGreaterThan(4);
    // All pre-erasure rows were scrubbed (`changes IS NULL`); only post-erasure `registration.erased` rows carry non-PII changes.
    const nullChangesCount = scrubbedAudits.filter((row) => row.changes === null).length;
    expect(nullChangesCount).toBeGreaterThan(0);
    const nonNullEvents = scrubbedAudits
      .filter((row) => row.changes !== null)
      .map((row) => (row.changes as { eventType?: { new?: string } }).eventType?.new);
    expect(nonNullEvents.every((eventType) => eventType === 'registration.erased')).toBe(true);
  }, 15_000);

  it('enforces Camp filtering, Organisation approval status, tenant isolation, and readable Audit log formatting', async () => {
    const campBId = await createCamp(app(), organisationId, 'Zimní tábor Horská chata', 'horska-chata');

    const hookAOnly = await http()
      .post('/api/organisation/webhooks')
      .set(owner)
      .send({
        name: 'Camp A Only',
        url: 'https://hooks.example.cz/camp-a',
        campIds: [campId],
        events: ['registration.created'],
        payloadLevel: 'minimal',
      })
      .expect(201);
    const hookAllCamps = await http()
      .post('/api/organisation/webhooks')
      .set(owner)
      .send({
        name: 'All Camps',
        url: 'https://hooks.example.cz/all-camps',
        campIds: null,
        events: ['registration.created'],
        payloadLevel: 'minimal',
      })
      .expect(201);

    // Second Organisation (tenant isolation check).
    const orgBId = await createOrganisation(app(), { subdomain: 'tabor-beta' });
    const ownerB = (await createAdmin(app(), { memberOf: [orgBId], owner: true })).headers(orgBId);
    const hookOrgB = await http()
      .post('/api/organisation/webhooks')
      .set(ownerB)
      .send({
        name: 'Org B Hook',
        url: 'https://hooks.example.cz/org-b',
        events: ['registration.created'],
        payloadLevel: 'standard',
      })
      .expect(201);

    // Submit one Registration in Camp A and one in Camp B (both in Organisation A).
    await submitRegistration(app(), organisationId, campId, { turnusId: turnus1Id });
    await submitRegistration(app(), organisationId, campBId);
    await jobs().drain();

    expect(receivedFor('https://hooks.example.cz/camp-a', 'registration.created')).toHaveLength(1);
    expect(receivedFor('https://hooks.example.cz/all-camps', 'registration.created')).toHaveLength(2);
    // Tenant B received ZERO deliveries and sees ZERO deliveries in its Delivery log.
    expect(receivedFor('https://hooks.example.cz/org-b', 'registration.created')).toHaveLength(0);
    const orgBDeliveries = await http()
      .get(`/api/organisation/webhooks/${hookOrgB.body.webhook.id as string}/deliveries`)
      .set(ownerB)
      .expect(200);
    expect(orgBDeliveries.body.deliveries).toEqual([]);

    // Trigger an interactive Test webhook and verify readable Audit log formatting in Czech via auditChangesOf.
    await http()
      .post(`/api/organisation/webhooks/${hookAllCamps.body.webhook.id as string}/test`)
      .set(owner)
      .send({})
      .expect(200);

    const auditLog = await http().get('/api/audit-log?area=webhooks').set(owner).expect(200);
    const entries = auditLog.body.entries as AuditEntry[];
    expect(entries.length).toBeGreaterThan(0);
    expect(entries.every((entry) => entry.action.startsWith('webhook.'))).toBe(true);
    const deliverEntry = must(
      entries.find((entry) => entry.action === 'webhook.deliver'),
      'deliverEntry',
    );
    const testEntry = entries.find((entry) => entry.action === 'webhook.test');
    expect(testEntry).toBeDefined();

    const texts: AuditTexts = {
      field: (label) => `F:${label}`,
      value: (set, value) => `V:${set}:${value}`,
      yesNo: (value) => (value ? 'Ano' : 'Ne'),
    };
    const formattedDeliver = auditChangesOf('webhook.deliver', deliverEntry.changes, texts);
    expect(formattedDeliver.rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: 'webhookName', new: 'All Camps' }),
        expect.objectContaining({ field: 'eventType', new: 'V:webhookEventType:registration.created' }),
        expect.objectContaining({ field: 'httpStatus', new: '200' }),
        expect.objectContaining({ field: 'payloadLevel', new: 'V:webhookPayloadLevel:minimal' }),
        expect.objectContaining({ field: 'includedDownloadUrls', new: 'Ne' }),
      ]),
    );
    expect(JSON.stringify(auditLog.body.entries)).not.toContain(hookAOnly.body.secret as string);
    expect(JSON.stringify(auditLog.body.entries)).not.toContain(hookAllCamps.body.secret as string);

    // Suspended / pending Organisation never dispatches operational Webhooks.
    webhooks().reset();
    await query(`UPDATE organisations SET status = 'suspended' WHERE id = $1`, [organisationId]);
    await submitRegistration(app(), organisationId, campId, { turnusId: turnus1Id });
    await jobs().drain();
    expect(webhooks().sent).toHaveLength(0);
  });
});
