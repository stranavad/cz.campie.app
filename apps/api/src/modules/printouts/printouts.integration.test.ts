import { beforeEach, describe, expect, it } from 'vitest';

import type { Permissions } from '@repo/schema/admins';
import type { GeneratedPdfJob } from '@repo/schema/documents';
import type { TurnusPrintouts } from '@repo/schema/printouts';

import {
  createAdmin,
  createCamp,
  createGuardianSession,
  createOrganisation,
  OPEN_TURNUS,
  submitRegistration,
  type RequestHeaders,
} from '../../testing/fixtures.ts';
import { withClient } from '../../testing/services/postgres.ts';
import { useTestApp } from '../../testing/test-app.ts';
import { housekeepingJob } from '../housekeeping/housekeeping.jobs.ts';

const HOUR_MS = 60 * 60 * 1000;
const PHOTO_ITEM = '0190a2b4-0000-7000-8000-000000000101';
const TRIP_ITEM = '0190a2b4-0000-7000-8000-000000000102';
const RULES_ITEM = '0190a2b4-0000-7000-8000-000000000103';

const PRAHA_PLACE = 'praha-florenc';
const BRNO_PLACE = 'brno-zvonarka';

const ODDILY_READ_ONLY: Permissions = {
  registrations: 'none',
  campSettings: 'none',
  health: 'none',
  oddily: 'read',
  vedouci: 'none',
};

const REGISTRATIONS_READ_ONLY: Permissions = {
  registrations: 'read',
  campSettings: 'none',
  health: 'none',
  oddily: 'none',
  vedouci: 'none',
};

const ODDILY_AND_REGISTRATIONS_READ: Permissions = {
  registrations: 'read',
  campSettings: 'none',
  health: 'none',
  oddily: 'read',
  vedouci: 'none',
};

const NO_PRINTOUT_PERMISSIONS: Permissions = {
  registrations: 'none',
  campSettings: 'write',
  health: 'write',
  oddily: 'none',
  vedouci: 'write',
};

describe('operational printouts (Nástupní listina, Nesouhlasy, Oddíly overview, Karta oddílu)', () => {
  const { app, http, clock, database, files, jobs, pdfs, expectIsolated, expectPermission } = useTestApp();

  let organisationId: string;
  let campId: string;
  let turnusId: string;
  let owner: RequestHeaders;
  let oddilyReader: RequestHeaders;
  let registrationsReader: RequestHeaders;
  let oddilyAndRegReader: RequestHeaders;
  let noAccessAdmin: RequestHeaders;

  let regPrahaId: string;
  let regBrnoId: string;
  let regOwnId: string;
  let regCancelledId: string;
  let participantPraha: string;
  let participantBrno: string;
  let participantOwn: string;
  let participantCancelled: string;

  let oddilLiskyId: string;
  let oddilVlciId: string;

  const query = <T>(sql: string, values: unknown[] = []) =>
    withClient(database().ownerUrl, async (client) => (await client.query(sql, values)).rows as T[]);

  const setCampModules = async (overrides: Record<string, boolean>) => {
    const camp = (await http().get(`/api/camps/${campId}`).set(owner)).body as { modules: Record<string, boolean> };

    await http()
      .patch(`/api/camps/${campId}`)
      .set(owner)
      .send({ modules: { ...camp.modules, ...overrides } })
      .expect(200);
  };

  const firstParticipantOf = async (registrationId: string): Promise<string> => {
    const rows = await query<{ id: string }>(
      'SELECT id FROM participants WHERE registration_id = $1 ORDER BY position',
      [registrationId],
    );

    return rows[0]?.id ?? '';
  };

  beforeEach(async () => {
    clock().set(new Date('2027-06-15T10:00:00Z'));
    organisationId = await createOrganisation(app());
    campId = await createCamp(app(), organisationId, 'Lesní tábor', 'lesni-tabor');
    owner = (await createAdmin(app(), { memberOf: [organisationId], owner: true })).headers(organisationId);
    oddilyReader = (await createAdmin(app(), { memberOf: [organisationId], permissions: ODDILY_READ_ONLY })).headers(
      organisationId,
    );
    registrationsReader = (
      await createAdmin(app(), { memberOf: [organisationId], permissions: REGISTRATIONS_READ_ONLY })
    ).headers(organisationId);
    oddilyAndRegReader = (
      await createAdmin(app(), { memberOf: [organisationId], permissions: ODDILY_AND_REGISTRATIONS_READ })
    ).headers(organisationId);
    noAccessAdmin = (
      await createAdmin(app(), { memberOf: [organisationId], permissions: NO_PRINTOUT_PERMISSIONS })
    ).headers(organisationId);

    await setCampModules({
      consents: true,
      documents: true,
      healthRecord: true,
      oddily: true,
      vedouci: true,
    });

    // Publish registration form with transport boarding places, gender and healthNote.
    const form = (await http().get(`/api/camps/${campId}/registration-form`).set(owner)).body as {
      draft: { standard: { key: string; state: string; options?: unknown[] }[]; custom: unknown[] };
      maxParticipants: number;
    };
    await http()
      .put(`/api/camps/${campId}/registration-form/draft`)
      .set(owner)
      .send({
        definition: {
          ...form.draft,
          standard: form.draft.standard.map((field) => {
            if (field.key === 'transport') {
              return {
                key: 'transport',
                state: 'optional',
                options: [
                  { id: PRAHA_PLACE, label: 'Praha, Florenc' },
                  { id: BRNO_PLACE, label: 'Brno, ÚAN Zvonařka' },
                ],
              };
            }

            if (field.key === 'gender' || field.key === 'healthNote') {
              return { key: field.key, state: 'optional' };
            }

            return field;
          }),
        },
        maxParticipants: form.maxParticipants,
        declarations: [],
      })
      .expect(200);
    await http().post(`/api/camps/${campId}/registration-form/versions`).set(owner).expect(201);

    // Publish a Health record form version so Zdravotní list appears in checklists.
    await http().post(`/api/camps/${campId}/health-form/publish`).set(owner).expect(201);

    const turnusResponse = await http()
      .post(`/api/camps/${campId}/turnusy`)
      .set(owner)
      .send({ ...OPEN_TURNUS, name: 'Červencový turnus', startDate: '2027-07-04', endDate: '2027-07-10' })
      .expect(201);
    turnusId = (turnusResponse.body as { id: string }).id;

    // Submit 4 Registrations: Praha, Brno, Own transport, and one that gets Cancelled.
    ({ id: regPrahaId } = await submitRegistration(app(), organisationId, campId, {
      turnusId,
      answers: {
        guardianFirstName: 'Jana',
        guardianLastName: 'Nováková',
        guardianEmail: 'jana.novakova@example.com',
        guardianPhone: '+420 602 111 222',
        transport: PRAHA_PLACE,
      },
      children: [
        {
          firstName: 'Adam',
          lastName: 'Novák',
          birthDate: '2017-07-04',
          gender: 'boy',
          healthNote: 'TAJNA_ALERGIJE_ARASIDY_999',
        },
      ],
    }));
    ({ id: regBrnoId } = await submitRegistration(app(), organisationId, campId, {
      turnusId,
      answers: {
        guardianFirstName: 'Petr',
        guardianLastName: 'Svoboda',
        guardianEmail: 'petr.svoboda@example.com',
        guardianPhone: '+420 603 333 444',
        transport: BRNO_PLACE,
      },
      children: [
        {
          firstName: 'Bára',
          lastName: 'Svobodová',
          birthDate: '2015-07-04',
          gender: 'girl',
        },
      ],
    }));
    ({ id: regOwnId } = await submitRegistration(app(), organisationId, campId, {
      turnusId,
      answers: {
        guardianFirstName: 'Eva',
        guardianLastName: 'Malá',
        guardianEmail: 'eva.mala@example.com',
        guardianPhone: '+420 604 555 666',
        transport: 'own',
      },
      children: [
        {
          firstName: 'Cyril',
          lastName: 'Malý',
          birthDate: '2016-07-04',
          gender: 'boy',
        },
      ],
    }));
    ({ id: regCancelledId } = await submitRegistration(app(), organisationId, campId, {
      turnusId,
      answers: {
        guardianFirstName: 'Karel',
        guardianLastName: 'Zrušený',
        guardianEmail: 'karel.zruseny@example.com',
        guardianPhone: '+420 605 777 888',
        transport: PRAHA_PLACE,
      },
      children: [
        {
          firstName: 'Zdeněk',
          lastName: 'Zrušený',
          birthDate: '2016-07-04',
          gender: 'boy',
        },
      ],
    }));

    participantPraha = await firstParticipantOf(regPrahaId);
    participantBrno = await firstParticipantOf(regBrnoId);
    participantOwn = await firstParticipantOf(regOwnId);
    participantCancelled = await firstParticipantOf(regCancelledId);

    // Cancel the fourth Participant so every printout must exclude them.
    await http()
      .post(`/api/registrations/${regCancelledId}/participants/${participantCancelled}/cancel`)
      .set(owner)
      .expect(200);

    // Create two Oddíly, assign active Participants and assign a Vedoucí.
    oddilLiskyId = (await http().post(`/api/turnusy/${turnusId}/oddily`).set(owner).send({ name: 'Lišky' }).expect(201))
      .body.id as string;
    oddilVlciId = (await http().post(`/api/turnusy/${turnusId}/oddily`).set(owner).send({ name: 'Vlci' }).expect(201))
      .body.id as string;

    await http()
      .put(`/api/turnusy/${turnusId}/oddily/participants/${participantPraha}/assignment`)
      .set(owner)
      .send({ oddilId: oddilLiskyId, includeFriends: false })
      .expect(200);
    await http()
      .put(`/api/turnusy/${turnusId}/oddily/participants/${participantBrno}/assignment`)
      .set(owner)
      .send({ oddilId: oddilLiskyId, includeFriends: false })
      .expect(200);
    await http()
      .put(`/api/turnusy/${turnusId}/oddily/participants/${participantOwn}/assignment`)
      .set(owner)
      .send({ oddilId: oddilVlciId, includeFriends: false })
      .expect(200);

    const vedouciCreated = (
      await http()
        .post(`/api/camps/${campId}/vedouci`)
        .set(owner)
        .send({
          firstName: 'Marek',
          lastName: 'Vedoucí',
          role: 'Oddílový vedoucí',
          birthDate: '1998-05-10',
          email: 'marek.vedouci@example.com',
          phone: '+420 777 000 111',
          address: null,
          bankAccount: null,
          birthNumber: null,
        })
        .expect(201)
    ).body as { id: string };
    await http()
      .put(`/api/vedouci/${vedouciCreated.id}/turnusy`)
      .set(owner)
      .send({ turnusIds: [turnusId] })
      .expect(200);
    await http()
      .put(`/api/turnusy/${turnusId}/oddily/vedouci/${vedouciCreated.id}/assignment`)
      .set(owner)
      .send({ oddilId: oddilLiskyId })
      .expect(200);

    await jobs().drain();
    pdfs().rendered.length = 0;
  });

  it('reuses generated_pdf_jobs async pipeline with encryption, 1h expiry cutoff, actor isolation and housekeeping sweep', async () => {
    const requested = await http()
      .post(`/api/turnusy/${turnusId}/printouts/nastupni-listina`)
      .set(registrationsReader)
      .send({});

    expect(requested.status).toBe(201);
    const createdJob = requested.body as GeneratedPdfJob;
    expect(createdJob).toMatchObject({
      kind: 'nastupni_listina',
      status: 'pending',
      file: null,
      expiresAt: new Date(clock().now().getTime() + HOUR_MS).toISOString(),
    });
    // Must NEVER render on the HTTP request.
    expect(pdfs().rendered).toHaveLength(0);

    await jobs().drain();
    expect(pdfs().rendered).toHaveLength(1);

    // Another admin in the same Organisation cannot poll the first admin's job.
    expect((await http().get(`/api/pdf-jobs/${createdJob.id}`).set(owner)).status).toBe(404);

    const readyPoll = await http().get(`/api/pdf-jobs/${createdJob.id}`).set(registrationsReader);
    expect(readyPoll.status).toBe(200);
    const readyJob = readyPoll.body as GeneratedPdfJob;
    expect(readyJob).toMatchObject({
      id: createdJob.id,
      kind: 'nastupni_listina',
      status: 'ready',
      file: { url: expect.stringContaining('/api/downloads/') },
    });

    // Stored PDF is encrypted ciphertext (zero plaintext child/guardian data in storage).
    const [jobRow] = await query<{ file_id: string }>('SELECT file_id FROM generated_pdf_jobs WHERE id = $1', [
      createdJob.id,
    ]);
    const storedKey = `${organisationId}/${jobRow?.file_id ?? ''}`;
    const storedObject = files().objects.get(storedKey);
    expect(storedObject).toBeDefined();
    expect(storedObject?.toString('utf8')).not.toContain('Novák');
    expect(storedObject?.toString('utf8')).not.toContain('Nástupní listina');

    // Download works before expiry; strictly refused after 1 hour even before housekeeping runs.
    const downloadUrl = readyJob.file?.url ?? '';
    expect((await http().get(downloadUrl)).status).toBe(200);

    clock().advance(HOUR_MS + 1000);
    expect((await http().get(downloadUrl)).status).toBe(404);

    const expiredPoll = await http().get(`/api/pdf-jobs/${createdJob.id}`).set(registrationsReader);
    expect(expiredPoll.status).toBe(200);
    expect(expiredPoll.body).toMatchObject({ id: createdJob.id, status: 'expired', file: null });

    // Hourly housekeeping sweeps expired PDF job and deletes encrypted object via FileService.
    await jobs().due(housekeepingJob);
    await jobs().drain();

    expect(
      await query<{ status: string; file_id: string | null }>(
        'SELECT status, file_id FROM generated_pdf_jobs WHERE id = $1',
        [createdJob.id],
      ),
    ).toEqual([{ status: 'expired', file_id: null }]);
    expect(files().objects.has(storedKey)).toBe(false);
    expect(await query('SELECT id FROM files WHERE id = $1', [jobRow?.file_id])).toEqual([]);
  });

  it('renders Nástupní listina grouped by boarding place with page breaks, single-place filter, dynamic <=5 vs >5 compact Chybí mode, Oddíl, phones, check-in boxes and zero clinical text', async () => {
    // Add 1 Consent + 1 required Document -> total checklist items = 4 (Payment + Consent + Health record + Document) <= 5.
    await http()
      .post(`/api/camps/${campId}/consents`)
      .set(owner)
      .send({
        title: 'GDPR souhlas',
        introduction: 'Úvod',
        withdrawable: true,
        fileId: null,
        items: [{ id: PHOTO_ITEM, kind: 'yes_no', text: 'Focení na web' }],
      })
      .expect(201);
    await http()
      .post(`/api/camps/${campId}/document-types`)
      .set(owner)
      .send({
        kind: 'requirement',
        name: 'Posudek lékaře',
        description: '',
        dueDate: null,
        health: true,
        generatedTemplate: 'posudek',
        submissionMode: 'anytime',
        openDaysBeforeStart: null,
        turnusIds: [],
      })
      .expect(201);

    // Put sensitive clinical text into Adam's Health record to prove Nástupní listina NEVER leaks it.
    const guardianPraha = (await createGuardianSession(app(), organisationId, 'jana.novakova@example.com')).headers;
    await http()
      .post(`/api/portal/registrations/${regPrahaId}/participants/${participantPraha}/health-record/complete`)
      .set(guardianPraha)
      .send({
        version: 0,
        answers: {
          insurer: '111',
          cave: 'KLASIFIKOVANE_KLINICKE_TAJEMSTVI_777',
          allergiesFood: 'Arašídy a ořechy',
          swimmer: 'yes',
        },
        medications: [],
      })
      .expect(200);

    // 1. All boarding places (<= 5 checklist columns -> individual columns mode).
    await http().post(`/api/turnusy/${turnusId}/printouts/nastupni-listina`).set(owner).send({}).expect(201);
    await jobs().drain();

    const allPlacesHtml = pdfs().rendered[0] ?? '';
    expect(allPlacesHtml).toContain('data-checklist-mode="columns"');
    expect(allPlacesHtml).toContain(`data-boarding-group="${PRAHA_PLACE}"`);
    expect(allPlacesHtml).toContain(`data-boarding-group="${BRNO_PLACE}"`);
    expect(allPlacesHtml).toContain('data-boarding-group="own"');
    expect(allPlacesHtml).toContain('class="sheet page-break"');
    expect(allPlacesHtml).toContain('Praha, Florenc');
    expect(allPlacesHtml).toContain('Brno, ÚAN Zvonařka');
    expect(allPlacesHtml).toContain('Vlastní doprava');
    expect(allPlacesHtml).toContain('Lišky');
    expect(allPlacesHtml).toContain('Vlci');
    expect(allPlacesHtml).toContain('+420 602 111 222');
    expect(allPlacesHtml).toContain('data-checkin-box="nastup"');
    expect(allPlacesHtml).toContain('data-checkin-box="bezinfekcnost"');
    expect(allPlacesHtml).toContain('Zdravotní list');
    // Cancelled Participant MUST be excluded.
    expect(allPlacesHtml).not.toContain('Zrušený');
    // Clinical text from Health record and registration healthNote MUST NEVER leak!
    expect(allPlacesHtml).not.toContain('KLASIFIKOVANE_KLINICKE_TAJEMSTVI_777');
    expect(allPlacesHtml).not.toContain('TAJNA_ALERGIJE_ARASIDY_999');
    expect(allPlacesHtml).not.toContain('Arašídy a ořechy');

    // 2. Filter to a single boarding place (Praha only).
    pdfs().rendered.length = 0;
    await http()
      .post(`/api/turnusy/${turnusId}/printouts/nastupni-listina`)
      .set(owner)
      .send({ boardingPlaceId: PRAHA_PLACE })
      .expect(201);
    await jobs().drain();

    const prahaOnlyHtml = pdfs().rendered[0] ?? '';
    expect(prahaOnlyHtml).toContain(`data-boarding-group="${PRAHA_PLACE}"`);
    expect(prahaOnlyHtml).toContain('Novák');
    expect(prahaOnlyHtml).not.toContain(`data-boarding-group="${BRNO_PLACE}"`);
    expect(prahaOnlyHtml).not.toContain('Svobodová');

    // Unknown boarding place -> 400 printout_boarding_place_invalid.
    const badPlace = await http()
      .post(`/api/turnusy/${turnusId}/printouts/nastupni-listina`)
      .set(owner)
      .send({ boardingPlaceId: 'neexistujici-misto' });
    expect(badPlace.status).toBe(400);
    expect(badPlace.body.code).toBe('printout_boarding_place_invalid');

    // 3. Add 2 more required Documents so checklist items become 6 (> 5) -> switches to compact "Chybí" mode.
    for (const name of ['Bezinfekčnost', 'Kopie kartičky pojišťovny']) {
      await http()
        .post(`/api/camps/${campId}/document-types`)
        .set(owner)
        .send({
          kind: 'requirement',
          name,
          description: '',
          dueDate: null,
          health: false,
          generatedTemplate: null,
          submissionMode: 'anytime',
          openDaysBeforeStart: null,
          turnusIds: [],
        })
        .expect(201);
    }

    pdfs().rendered.length = 0;
    await http().post(`/api/turnusy/${turnusId}/printouts/nastupni-listina`).set(owner).send({}).expect(201);
    await jobs().drain();

    const compactHtml = pdfs().rendered[0] ?? '';
    expect(compactHtml).toContain('data-checklist-mode="compact"');
    expect(compactHtml).toContain('Chybí');
    expect(compactHtml).toContain('Kopie kartičky pojišťovny');
  });

  it('renders Přehled nesouhlasů for oddily: read (with registrations: none) with Withdrawn, Unsigned and declined yes_no blocks plus Oddíl names', async () => {
    const consentRes = await http()
      .post(`/api/camps/${campId}/consents`)
      .set(owner)
      .send({
        title: 'GDPR a aktivity',
        introduction: 'Úvod',
        withdrawable: true,
        fileId: null,
        items: [
          { id: PHOTO_ITEM, kind: 'yes_no', text: 'Použití fotografií na webu\nPodrobnosti' },
          { id: TRIP_ITEM, kind: 'yes_no', text: 'Samostatný pohyb na výletech' },
          { id: RULES_ITEM, kind: 'must_agree', text: 'Souhlasím s táborem' },
        ],
      })
      .expect(201);
    const consent = consentRes.body as { id: string; versions: { id: string }[] };
    const versionId = consent.versions[0]?.id ?? '';

    // Participant Praha (Lišky): signs then withdraws -> appears in Block 1 "Odvolané souhlasy".
    const guardianPraha = (await createGuardianSession(app(), organisationId, 'jana.novakova@example.com')).headers;
    await http()
      .post(
        `/api/portal/registrations/${regPrahaId}/participants/${participantPraha}/consents/${consent.id}/signatures`,
      )
      .set(guardianPraha)
      .send({
        consentVersionId: versionId,
        answers: { [PHOTO_ITEM]: true, [TRIP_ITEM]: true, [RULES_ITEM]: true },
        signerName: 'Jana Nováková',
        signerPlace: 'Praha',
      })
      .expect(201);
    await http()
      .post(
        `/api/portal/registrations/${regPrahaId}/participants/${participantPraha}/consents/${consent.id}/withdrawal`,
      )
      .set(guardianPraha)
      .expect(201);

    // Participant Brno (Lišky): leaves unsigned -> appears in Block 2 "Nepodepsané souhlasy".

    // Participant Own (Vlci): signs declining PHOTO_ITEM -> appears in Block 3 declined yes_no.
    const guardianOwn = (await createGuardianSession(app(), organisationId, 'eva.mala@example.com')).headers;
    await http()
      .post(`/api/portal/registrations/${regOwnId}/participants/${participantOwn}/consents/${consent.id}/signatures`)
      .set(guardianOwn)
      .send({
        consentVersionId: versionId,
        answers: { [PHOTO_ITEM]: false, [TRIP_ITEM]: true, [RULES_ITEM]: true },
        signerName: 'Eva Malá',
        signerPlace: 'Brno',
      })
      .expect(201);

    await jobs().drain();
    pdfs().rendered.length = 0;

    // Oddíly-only admin (registrations: none!) MUST be allowed to request and poll Přehled nesouhlasů.
    const created = await http().post(`/api/turnusy/${turnusId}/printouts/nesouhlasy`).set(oddilyReader).expect(201);
    await jobs().drain();

    const poll = await http()
      .get(`/api/pdf-jobs/${(created.body as GeneratedPdfJob).id}`)
      .set(oddilyReader)
      .expect(200);
    expect((poll.body as GeneratedPdfJob).status).toBe('ready');

    const html = pdfs().rendered[0] ?? '';
    expect(html).toContain('data-block="withdrawn"');
    expect(html).toContain('Odvolané souhlasy');
    expect(html).toContain('odvoláno 15. 6. 2027');
    expect(html).toContain('data-block="unsigned"');
    expect(html).toContain('Nepodepsané souhlasy');
    expect(html).toContain('data-block="declined"');
    expect(html).toContain('Použití fotografií na webu');
    expect(html).toContain('Novák');
    expect(html).toContain('Svobodová');
    expect(html).toContain('Malý');
    expect(html).toContain('Lišky');
    expect(html).toContain('Vlci');
    // Cancelled Participant excluded and no Guardian phones leaked.
    expect(html).not.toContain('Zrušený');
    expect(html).not.toContain('+420 602 111 222');

    // When consents module is switched off -> 403 printout_module_disabled.
    await setCampModules({ consents: false });
    const disabled = await http().post(`/api/turnusy/${turnusId}/printouts/nesouhlasy`).set(oddilyReader);
    expect(disabled.status).toBe(403);
    expect(disabled.body.code).toBe('printout_module_disabled');
  });

  it('renders Přehled oddílů with assigned Vedoucí and >6 Oddíly page wrap, and Karta oddílu with Nefotit, Turnus grid, and strict Guardian phone permission boundary', async () => {
    // Publish a Consent and leave everyone unsigned except Own (declines photo) so Adam/Bára/Cyril have Nefotit flag.
    const consentRes = await http()
      .post(`/api/camps/${campId}/consents`)
      .set(owner)
      .send({
        title: 'GDPR',
        introduction: 'Úvod',
        withdrawable: true,
        fileId: null,
        items: [{ id: PHOTO_ITEM, kind: 'yes_no', text: 'Focení' }],
      })
      .expect(201);
    const consent = consentRes.body as { id: string; versions: { id: string }[] };
    const versionId = consent.versions[0]?.id ?? '';

    // Bára signs with all YES -> should NOT be flagged Nefotit.
    const guardianBrno = (await createGuardianSession(app(), organisationId, 'petr.svoboda@example.com')).headers;
    await http()
      .post(`/api/portal/registrations/${regBrnoId}/participants/${participantBrno}/consents/${consent.id}/signatures`)
      .set(guardianBrno)
      .send({
        consentVersionId: versionId,
        answers: { [PHOTO_ITEM]: true },
        signerName: 'Petr Svoboda',
        signerPlace: 'Brno',
      })
      .expect(201);

    // Create 5 more Oddíly (total = 7 > 6) to verify multi-page wrapping on Přehled oddílů.
    for (const name of ['Medvědi', 'Sovy', 'Jeleni', 'Rysi', 'Bobři']) {
      await http().post(`/api/turnusy/${turnusId}/oddily`).set(owner).send({ name }).expect(201);
    }

    await jobs().drain();
    pdfs().rendered.length = 0;

    // 1. Přehled oddílů requested by oddilyReader (vedouci: none, registrations: none) -> still shows assigned Vedoucí!
    await http().post(`/api/turnusy/${turnusId}/printouts/oddily-overview`).set(oddilyReader).expect(201);
    await jobs().drain();

    const overviewHtml = pdfs().rendered[0] ?? '';
    expect(overviewHtml).toContain('data-oddily-page="1"');
    expect(overviewHtml).toContain('data-oddily-page="2"');
    expect(overviewHtml).toContain('Marek Vedoucí');
    expect(overviewHtml).toContain('Lišky');
    expect(overviewHtml).toContain('Bobři');
    expect(overviewHtml).toContain('1♂');
    expect(overviewHtml).toContain('1♀');
    expect(overviewHtml).toContain('10-12 let');
    expect(overviewHtml).not.toContain('Zrušený');

    // 2. Karta oddílu requested by oddilyReader (registrations: none) -> MUST omit Guardian phone column & numbers!
    pdfs().rendered.length = 0;
    await http().post(`/api/turnusy/${turnusId}/printouts/karta-oddilu`).set(oddilyReader).expect(201);
    await jobs().drain();

    const kartaNoPhonesHtml = pdfs().rendered[0] ?? '';
    expect(kartaNoPhonesHtml).toContain(`data-oddil-sheet="${oddilLiskyId}"`);
    expect(kartaNoPhonesHtml).toContain(`data-oddil-sheet="${oddilVlciId}"`);
    expect(kartaNoPhonesHtml).toContain('data-guardian-phones="omitted"');
    expect(kartaNoPhonesHtml).toContain('data-nefotit="true"');
    expect(kartaNoPhonesHtml).toContain('data-turnus-day="2027-07-04"');
    expect(kartaNoPhonesHtml).toContain('data-turnus-day="2027-07-10"');
    expect(kartaNoPhonesHtml).toContain('Marek Vedoucí');
    expect(kartaNoPhonesHtml).not.toContain('data-col="guardian-phone"');
    expect(kartaNoPhonesHtml).not.toContain('+420 602 111 222');
    expect(kartaNoPhonesHtml).not.toContain('+420 603 333 444');
    expect(kartaNoPhonesHtml).not.toContain('+420 604 555 666');

    // 3. Karta oddílu requested by oddilyAndRegReader (oddily: read + registrations: read) -> includes Guardian phones!
    pdfs().rendered.length = 0;
    await http().post(`/api/turnusy/${turnusId}/printouts/karta-oddilu`).set(oddilyAndRegReader).expect(201);
    await jobs().drain();

    const kartaWithPhonesHtml = pdfs().rendered[0] ?? '';
    expect(kartaWithPhonesHtml).toContain('data-guardian-phones="included"');
    expect(kartaWithPhonesHtml).toContain('data-col="guardian-phone"');
    expect(kartaWithPhonesHtml).toContain('+420 602 111 222');
    expect(kartaWithPhonesHtml).toContain('+420 603 333 444');
    expect(kartaWithPhonesHtml).toContain('+420 604 555 666');

    // 4. When oddily module is switched off -> both oddily printouts return 403 printout_module_disabled.
    await setCampModules({ oddily: false });
    expect((await http().post(`/api/turnusy/${turnusId}/printouts/oddily-overview`).set(owner)).body.code).toBe(
      'printout_module_disabled',
    );
    expect((await http().post(`/api/turnusy/${turnusId}/printouts/karta-oddilu`).set(owner)).body.code).toBe(
      'printout_module_disabled',
    );
  });

  it('enforces per-printout permissions, scopes metadata, enforces tenant isolation and records per-kind audit entries', async () => {
    // Metadata visibility per role.
    const metaForOddily = (await http().get(`/api/turnusy/${turnusId}/printouts`).set(oddilyReader).expect(200))
      .body as TurnusPrintouts;
    expect(metaForOddily.availableKinds).toEqual(['nesouhlasy', 'oddily_overview', 'karta_oddilu']);
    expect(metaForOddily.transportEnabled).toBe(false);
    expect(metaForOddily.boardingPlaces).toEqual([]);
    expect(metaForOddily.kartaOddiluIncludesGuardianPhones).toBe(false);

    const metaForReg = (await http().get(`/api/turnusy/${turnusId}/printouts`).set(registrationsReader).expect(200))
      .body as TurnusPrintouts;
    expect(metaForReg.availableKinds).toEqual(['nastupni_listina', 'nesouhlasy']);
    expect(metaForReg.transportEnabled).toBe(true);
    expect(metaForReg.boardingPlaces.map(({ id }) => id)).toEqual([PRAHA_PLACE, BRNO_PLACE, 'own']);
    expect(metaForReg.kartaOddiluIncludesGuardianPhones).toBe(false);

    const metaForBoth = (await http().get(`/api/turnusy/${turnusId}/printouts`).set(oddilyAndRegReader).expect(200))
      .body as TurnusPrintouts;
    expect(metaForBoth.availableKinds).toEqual(['nastupni_listina', 'nesouhlasy', 'oddily_overview', 'karta_oddilu']);
    expect(metaForBoth.kartaOddiluIncludesGuardianPhones).toBe(true);

    // No access -> 403 permission_denied on metadata and every printout.
    expect((await http().get(`/api/turnusy/${turnusId}/printouts`).set(noAccessAdmin)).body.code).toBe(
      'permission_denied',
    );
    expect((await http().post(`/api/turnusy/${turnusId}/printouts/nesouhlasy`).set(noAccessAdmin)).body.code).toBe(
      'permission_denied',
    );

    // Cross-area permission boundaries: registrations:read gets nesouhlasy (201) but 403 on oddily printouts;
    // oddily:read gets 403 on nastupni-listina.
    expect((await http().post(`/api/turnusy/${turnusId}/printouts/nesouhlasy`).set(registrationsReader)).status).toBe(
      201,
    );
    expect(
      (await http().post(`/api/turnusy/${turnusId}/printouts/oddily-overview`).set(registrationsReader)).body.code,
    ).toBe('permission_denied');
    expect(
      (await http().post(`/api/turnusy/${turnusId}/printouts/karta-oddilu`).set(registrationsReader)).body.code,
    ).toBe('permission_denied');
    expect(
      (await http().post(`/api/turnusy/${turnusId}/printouts/nastupni-listina`).set(oddilyReader).send({})).body.code,
    ).toBe('permission_denied');

    // Area-level permission matrix checks.
    await expectPermission(['registrations', 'read'], organisationId, (headers) =>
      http().post(`/api/turnusy/${turnusId}/printouts/nastupni-listina`).set(headers).send({}),
    );
    await expectPermission(['oddily', 'read'], organisationId, (headers) =>
      http().post(`/api/turnusy/${turnusId}/printouts/oddily-overview`).set(headers),
    );
    await expectPermission(['oddily', 'read'], organisationId, (headers) =>
      http().post(`/api/turnusy/${turnusId}/printouts/karta-oddilu`).set(headers),
    );

    // Trigger explicit requests for every kind + filter/phone variants and verify exact audit payloads.
    const beforeAuditCount = (
      await query<{ count: number }>(
        `SELECT count(*)::int AS count FROM audit_entries WHERE action = 'printout.create'`,
      )
    )[0]?.count;

    await http()
      .post(`/api/turnusy/${turnusId}/printouts/nastupni-listina`)
      .set(registrationsReader)
      .send({ boardingPlaceId: PRAHA_PLACE })
      .expect(201);
    await http().post(`/api/turnusy/${turnusId}/printouts/oddily-overview`).set(oddilyReader).expect(201);
    await http().post(`/api/turnusy/${turnusId}/printouts/karta-oddilu`).set(oddilyReader).expect(201);
    await http().post(`/api/turnusy/${turnusId}/printouts/karta-oddilu`).set(oddilyAndRegReader).expect(201);

    const newAuditRows = await query<{
      action: string;
      target_type: string;
      target_id: string;
      changes: Record<string, { old: unknown; new: unknown }>;
      encrypted_fields: string[];
    }>(
      `SELECT action, target_type, target_id, changes, encrypted_fields
       FROM audit_entries
       WHERE action = 'printout.create'
       ORDER BY occurred_at, id
       OFFSET $1`,
      [beforeAuditCount ?? 0],
    );
    expect(newAuditRows).toEqual([
      {
        action: 'printout.create',
        target_type: 'turnus',
        target_id: turnusId,
        changes: {
          kind: { old: null, new: 'nastupni_listina' },
          boardingPlace: { old: null, new: 'Praha, Florenc' },
        },
        encrypted_fields: [],
      },
      {
        action: 'printout.create',
        target_type: 'turnus',
        target_id: turnusId,
        changes: { kind: { old: null, new: 'oddily_overview' } },
        encrypted_fields: [],
      },
      {
        action: 'printout.create',
        target_type: 'turnus',
        target_id: turnusId,
        changes: {
          kind: { old: null, new: 'karta_oddilu' },
          includeGuardianPhones: { old: null, new: false },
        },
        encrypted_fields: [],
      },
      {
        action: 'printout.create',
        target_type: 'turnus',
        target_id: turnusId,
        changes: {
          kind: { old: null, new: 'karta_oddilu' },
          includeGuardianPhones: { old: null, new: true },
        },
        encrypted_fields: [],
      },
    ]);

    // Nesouhlasy audit entry was also recorded from the earlier registrationsReader request.
    const nesouhlasyAudit = await query<{ changes: Record<string, { old: unknown; new: unknown }> }>(
      `SELECT changes FROM audit_entries WHERE action = 'printout.create' AND changes->'kind'->>'new' = 'nesouhlasy'`,
    );
    expect(nesouhlasyAudit).toEqual([{ changes: { kind: { old: null, new: 'nesouhlasy' } } }]);

    // Cross-Organisation tenant isolation.
    const otherOrgId = await createOrganisation(app());
    const otherOwner = (await createAdmin(app(), { memberOf: [otherOrgId], owner: true })).headers(otherOrgId);

    await expectIsolated(() => http().get(`/api/turnusy/${turnusId}/printouts`).set(otherOwner));
    await expectIsolated(() =>
      http().post(`/api/turnusy/${turnusId}/printouts/nastupni-listina`).set(otherOwner).send({}),
    );
    await expectIsolated(() => http().post(`/api/turnusy/${turnusId}/printouts/nesouhlasy`).set(otherOwner));
    await expectIsolated(() => http().post(`/api/turnusy/${turnusId}/printouts/oddily-overview`).set(otherOwner));
    await expectIsolated(() => http().post(`/api/turnusy/${turnusId}/printouts/karta-oddilu`).set(otherOwner));
  });

  it('refuses polling a ready Karta oddílu with Guardian phones once registrations permission is revoked', async () => {
    const dualAdmin = await createAdmin(app(), {
      memberOf: [organisationId],
      permissions: ODDILY_AND_REGISTRATIONS_READ,
    });
    const dualHeaders = dualAdmin.headers(organisationId);

    const created = (await http().post(`/api/turnusy/${turnusId}/printouts/karta-oddilu`).set(dualHeaders).expect(201))
      .body as GeneratedPdfJob;
    await jobs().drain();

    // While still holding both permissions, polling succeeds.
    expect((await http().get(`/api/pdf-jobs/${created.id}`).set(dualHeaders)).status).toBe(200);

    // Owner revokes registrations:read while keeping oddily:read.
    const members = (await http().get('/api/members').set(owner).expect(200)).body as {
      id: string;
      email: string;
    }[];
    const targetMember = members.find(({ email }) => email === dualAdmin.email);
    expect(targetMember).toBeDefined();

    await http()
      .patch(`/api/members/${targetMember?.id ?? ''}`)
      .set(owner)
      .send({ permissions: ODDILY_READ_ONLY })
      .expect(200);

    // Polling the already-rendered Karta oddílu containing Guardian phones MUST now be refused.
    const denied = await http().get(`/api/pdf-jobs/${created.id}`).set(dualHeaders);
    expect(denied.status).toBe(403);
    expect(denied.body.code).toBe('permission_denied');
  });

  it('deletes Turnus-level operational printouts and their encrypted files when a Registration in that Turnus is Erased', async () => {
    // Request a Turnus-level Nástupní listina AND an individual Posudek for a different Participant.
    const printoutJob = (
      await http().post(`/api/turnusy/${turnusId}/printouts/nastupni-listina`).set(owner).send({}).expect(201)
    ).body as GeneratedPdfJob;
    const otherGuardian = (await createGuardianSession(app(), organisationId, 'petr.svoboda@example.com')).headers;
    await setCampModules({ generatedDocuments: true });
    const otherPosudekJob = (
      await http()
        .post(`/api/portal/registrations/${regBrnoId}/participants/${participantBrno}/generated-documents/posudek`)
        .set(otherGuardian)
        .expect(201)
    ).body as GeneratedPdfJob;

    await jobs().drain();

    const readyPrintout = (await http().get(`/api/pdf-jobs/${printoutJob.id}`).set(owner).expect(200))
      .body as GeneratedPdfJob;
    const downloadUrl = readyPrintout.file?.url ?? '';
    expect((await http().get(downloadUrl)).status).toBe(200);

    const [printoutRow] = await query<{ file_id: string }>('SELECT file_id FROM generated_pdf_jobs WHERE id = $1', [
      printoutJob.id,
    ]);
    const [otherRow] = await query<{ file_id: string }>('SELECT file_id FROM generated_pdf_jobs WHERE id = $1', [
      otherPosudekJob.id,
    ]);
    const printoutKey = `${organisationId}/${printoutRow?.file_id ?? ''}`;
    const otherKey = `${organisationId}/${otherRow?.file_id ?? ''}`;
    expect(files().objects.has(printoutKey)).toBe(true);
    expect(files().objects.has(otherKey)).toBe(true);

    // Erase regPrahaId -> Turnus-level printout job & file MUST be wiped; other Participant's Posudek MUST stay.
    await http().post(`/api/registrations/${regPrahaId}/erase`).set(owner).expect(204);
    await jobs().drain();

    expect(await query('SELECT id FROM generated_pdf_jobs WHERE id = $1', [printoutJob.id])).toEqual([]);
    expect(files().objects.has(printoutKey)).toBe(false);
    expect(await query('SELECT id FROM files WHERE id = $1', [printoutRow?.file_id])).toEqual([]);
    expect((await http().get(downloadUrl)).status).toBe(404);

    // Unrelated Participant's individual Posudek job remains intact.
    expect(await query('SELECT id FROM generated_pdf_jobs WHERE id = $1', [otherPosudekJob.id])).toHaveLength(1);
    expect(files().objects.has(otherKey)).toBe(true);
  });
});
