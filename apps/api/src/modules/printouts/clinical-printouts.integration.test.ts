import { beforeEach, describe, expect, it } from 'vitest';

import type { Permissions } from '@repo/schema/admins';
import type { GeneratedPdfJob } from '@repo/schema/documents';
import type { TurnusPrintouts } from '@repo/schema/printouts';

import {
  createAdmin,
  createCamp,
  createOrganisation,
  OPEN_TURNUS,
  submitRegistration,
  type RequestHeaders,
} from '../../testing/fixtures.ts';
import { withClient } from '../../testing/services/postgres.ts';
import { useTestApp } from '../../testing/test-app.ts';

const HOUR_MS = 60 * 60 * 1000;
const CUSTOM_HEALTH_FIELD_ID = '0190a2b4-0000-7000-8000-000000000901';

const HEALTH_READ_ONLY: Permissions = {
  registrations: 'none',
  campSettings: 'none',
  health: 'read',
  oddily: 'none',
  vedouci: 'none',
};

const VEDOUCI_READ_ONLY: Permissions = {
  registrations: 'none',
  campSettings: 'none',
  health: 'none',
  oddily: 'none',
  vedouci: 'read',
};

const NON_HEALTH_WRITER: Permissions = {
  registrations: 'write',
  campSettings: 'write',
  health: 'none',
  oddily: 'write',
  vedouci: 'write',
};

const NO_HEALTH_OR_VEDOUCI: Permissions = {
  registrations: 'write',
  campSettings: 'write',
  health: 'none',
  oddily: 'write',
  vedouci: 'none',
};

describe('clinical printouts and Bezinfekčnost vedoucích', () => {
  const { app, http, clock, database, files, jobs, pdfs, expectIsolated, expectPermission } = useTestApp();

  let organisationId: string;
  let campId: string;
  let turnusId: string;
  let otherTurnusId: string;
  let owner: RequestHeaders;
  let healthReader: RequestHeaders;
  let healthReaderMemberId: string;
  let vedouciReader: RequestHeaders;
  let nonHealthWriter: RequestHeaders;
  let noHealthOrVedouci: RequestHeaders;

  let regEpipenId: string;
  let regAllergyId: string;
  let regPaperId: string;
  let regCancelledId: string;

  let participantEpipen: string;
  let participantAllergy: string;
  let participantPaper: string;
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

  const requestAndRender = async (
    request: ReturnType<ReturnType<typeof http>['post']>,
    poller: RequestHeaders,
  ): Promise<{ job: GeneratedPdfJob; html: string }> => {
    pdfs().rendered.length = 0;
    const created = await request.expect(201);
    const pending = created.body as GeneratedPdfJob;
    expect(pending.status).toBe('pending');
    expect(pending.file).toBeNull();
    // Never render synchronously on the HTTP request.
    expect(pdfs().rendered).toHaveLength(0);

    await jobs().drain();
    expect(pdfs().rendered).toHaveLength(1);
    const html = pdfs().rendered[0] ?? '';

    const polled = await http().get(`/api/pdf-jobs/${pending.id}`).set(poller).expect(200);
    const ready = polled.body as GeneratedPdfJob;
    expect(ready.status).toBe('ready');
    expect(ready.file).not.toBeNull();

    return { job: ready, html };
  };

  beforeEach(async () => {
    clock().set(new Date('2027-07-06T12:00:00Z'));
    organisationId = await createOrganisation(app());
    campId = await createCamp(app(), organisationId, 'Horský tábor', 'horsky-tabor');
    owner = (await createAdmin(app(), { memberOf: [organisationId], owner: true })).headers(organisationId);

    const healthAdmin = await createAdmin(app(), { memberOf: [organisationId], permissions: HEALTH_READ_ONLY });
    healthReader = healthAdmin.headers(organisationId);
    const membershipRows = await query<{ id: string }>(
      'SELECT id FROM memberships WHERE organisation_id = $1 AND admin_id = $2',
      [organisationId, healthAdmin.id],
    );
    healthReaderMemberId = membershipRows[0]?.id ?? '';

    vedouciReader = (await createAdmin(app(), { memberOf: [organisationId], permissions: VEDOUCI_READ_ONLY })).headers(
      organisationId,
    );
    nonHealthWriter = (
      await createAdmin(app(), { memberOf: [organisationId], permissions: NON_HEALTH_WRITER })
    ).headers(organisationId);
    noHealthOrVedouci = (
      await createAdmin(app(), { memberOf: [organisationId], permissions: NO_HEALTH_OR_VEDOUCI })
    ).headers(organisationId);

    await setCampModules({
      healthRecord: true,
      campHealthLog: true,
      oddily: true,
      vedouci: true,
    });

    // Enable birthNumber, insurer, guardianAddress, participantAddress, gender and healthNote on registration form.
    const regForm = (await http().get(`/api/camps/${campId}/registration-form`).set(owner)).body as {
      draft: { standard: { key: string; state: string; options?: unknown[] }[]; custom: unknown[] };
      maxParticipants: number;
    };
    await http()
      .put(`/api/camps/${campId}/registration-form/draft`)
      .set(owner)
      .send({
        definition: {
          ...regForm.draft,
          standard: regForm.draft.standard.map((field) =>
            ['birthNumber', 'insurer', 'guardianAddress', 'participantAddress', 'gender', 'healthNote'].includes(
              field.key,
            )
              ? { key: field.key, state: 'optional' }
              : field,
          ),
        },
        maxParticipants: regForm.maxParticipants,
        declarations: [],
      })
      .expect(200);
    await http().post(`/api/camps/${campId}/registration-form/versions`).set(owner).expect(201);

    // Publish Health record form with a custom clinical question.
    const healthForm = (await http().get(`/api/camps/${campId}/health-form`).set(owner).expect(200)).body as {
      draft: { standard: unknown[]; custom: unknown[]; medications: string; attachments: string };
      completeByDaysBeforeStart: number | null;
    };
    await http()
      .put(`/api/camps/${campId}/health-form/draft`)
      .set(owner)
      .send({
        definition: {
          ...healthForm.draft,
          custom: [
            {
              id: CUSTOM_HEALTH_FIELD_ID,
              scope: 'participant',
              type: 'short_text',
              label: 'Speciální doporučení lékaře',
              hint: null,
              required: false,
              health: true,
            },
          ],
        },
        completeByDaysBeforeStart: healthForm.completeByDaysBeforeStart,
      })
      .expect(200);
    await http().post(`/api/camps/${campId}/health-form/publish`).set(owner).expect(201);

    turnusId = (
      await http()
        .post(`/api/camps/${campId}/turnusy`)
        .set(owner)
        .send({
          ...OPEN_TURNUS,
          name: '1. turnus',
          startDate: '2027-07-04',
          endDate: '2027-07-08',
          opensAt: '2027-01-01T00:00',
          closesAt: '2027-07-07T23:59',
        })
        .expect(201)
    ).body.id as string;

    otherTurnusId = (
      await http()
        .post(`/api/camps/${campId}/turnusy`)
        .set(owner)
        .send({
          ...OPEN_TURNUS,
          name: '2. turnus',
          startDate: '2027-07-18',
          endDate: '2027-07-22',
          opensAt: '2027-01-01T00:00',
          closesAt: '2027-07-15T23:59',
        })
        .expect(201)
    ).body.id as string;

    // 1. Registered child with EpiPen (WITHOUT CAVE text!) + medic-administered AND self-administered meds + RČ + GP + address.
    ({ id: regEpipenId } = await submitRegistration(app(), organisationId, campId, {
      turnusId,
      answers: {
        guardianFirstName: 'Jana',
        guardianLastName: 'Epipenová',
        guardianEmail: 'jana.epipenova@example.com',
        guardianPhone: '+420 602 888 111',
        guardianAddress: 'Tajná ulice 99, Praha 4',
      },
      children: [
        {
          firstName: 'Adam',
          lastName: 'Epipen',
          birthDate: '2016-05-04',
          gender: 'boy',
          birthNumber: '160504/0019',
          insurer: '207',
          participantAddress: 'Tajná ulice 99, Praha 4',
          healthNote: 'Nosí adrenalinové pero v batohu',
        },
      ],
    }));

    // 2. Registered child with CAVE + allergies + diet + non-swimmer + bedwetting + selfAdminister: true ONLY.
    ({ id: regAllergyId } = await submitRegistration(app(), organisationId, campId, {
      turnusId,
      answers: {
        guardianFirstName: 'Petr',
        guardianLastName: 'Alergický',
        guardianEmail: 'petr.alergicky@example.com',
        guardianPhone: '+420 603 777 222',
        guardianAddress: 'Alergická 12, Brno',
      },
      children: [
        {
          firstName: 'Bára',
          lastName: 'Alergická',
          birthDate: '2017-03-15',
          gender: 'girl',
          birthNumber: '175315/0003',
          insurer: '111',
        },
      ],
    }));

    // 3. Registered child with paper Health record.
    ({ id: regPaperId } = await submitRegistration(app(), organisationId, campId, {
      turnusId,
      answers: {
        guardianFirstName: 'Eva',
        guardianLastName: 'Papírová',
        guardianEmail: 'eva.papirova@example.com',
        guardianPhone: '+420 604 666 333',
      },
      children: [
        {
          firstName: 'Cyril',
          lastName: 'Papírový',
          birthDate: '2015-08-20',
          gender: 'boy',
        },
      ],
    }));

    // 4. Cancelled child with CAVE, medic medication, and a health log entry (must be excluded from all clinical PDFs!).
    ({ id: regCancelledId } = await submitRegistration(app(), organisationId, campId, {
      turnusId,
      answers: {
        guardianFirstName: 'Karel',
        guardianLastName: 'Zrušený',
        guardianEmail: 'karel.zruseny@example.com',
        guardianPhone: '+420 605 555 444',
      },
      children: [
        {
          firstName: 'Zrušený',
          lastName: 'Účastník',
          birthDate: '2016-01-01',
          gender: 'boy',
          birthNumber: '160101/0004',
        },
      ],
    }));

    participantEpipen = await firstParticipantOf(regEpipenId);
    participantAllergy = await firstParticipantOf(regAllergyId);
    participantPaper = await firstParticipantOf(regPaperId);
    participantCancelled = await firstParticipantOf(regCancelledId);

    // Fill Health records (including for participantCancelled before cancelling them).
    await http()
      .put(`/api/participants/${participantEpipen}/health-record`)
      .set(owner)
      .send({
        version: 0,
        status: 'filled',
        answers: {
          insurer: '207',
          gpName: 'MUDr. Tajný Pediatrovic',
          gpPhone: '+420 222 999 888',
          hasEpipen: true,
          swimmer: 'yes',
          chronicConditions: 'Anafylaxe po bodnutí vosou',
          psychologicalNotes: 'Klidný, dobře spí',
          [CUSTOM_HEALTH_FIELD_ID]: 'Kontrolovat dýchání po bodnutí',
        },
        medications: [
          { name: 'ZyrtecSirup', dosage: '5 ml večer', purpose: 'Alergie', selfAdminister: false },
          { name: 'VentolinSama', dosage: 'Dle potřeby', purpose: 'Astma', selfAdminister: true },
        ],
      })
      .expect(200);

    await http()
      .put(`/api/participants/${participantAllergy}/health-record`)
      .set(owner)
      .send({
        version: 0,
        status: 'filled',
        answers: {
          insurer: '111',
          cave: 'Těžká alergie na arašídy',
          hasEpipen: false,
          allergiesFood: 'Arašídy a lískové ořechy',
          dietRestrictions: 'Bezlepková a bez ořechů',
          swimmer: 'no',
          bedwetting: true,
        },
        medications: [{ name: 'InhalatorSama', dosage: '1 vstřik ráno', purpose: 'Průdušky', selfAdminister: true }],
      })
      .expect(200);

    await http().post(`/api/participants/${participantPaper}/health-record/on-paper`).set(owner).send({}).expect(200);

    await http()
      .put(`/api/participants/${participantCancelled}/health-record`)
      .set(owner)
      .send({
        version: 0,
        status: 'filled',
        answers: { cave: 'ZRUSENY_CAVE_NESMI_BYT_V_PDF', hasEpipen: true },
        medications: [{ name: 'ZrusenyLek', dosage: '1 tbl', purpose: 'Test', selfAdminister: false }],
      })
      .expect(200);

    // Create Oddíly, assign Participants, and add an Oddíly module note (must NOT leak into Oddíl health handout!).
    oddilLiskyId = (await http().post(`/api/turnusy/${turnusId}/oddily`).set(owner).send({ name: 'Lišky' }).expect(201))
      .body.id as string;
    oddilVlciId = (await http().post(`/api/turnusy/${turnusId}/oddily`).set(owner).send({ name: 'Vlci' }).expect(201))
      .body.id as string;

    await http()
      .put(`/api/turnusy/${turnusId}/oddily/participants/${participantEpipen}/assignment`)
      .set(owner)
      .send({ oddilId: oddilLiskyId, includeFriends: false })
      .expect(200);
    await http()
      .put(`/api/turnusy/${turnusId}/oddily/participants/${participantAllergy}/assignment`)
      .set(owner)
      .send({ oddilId: oddilVlciId, includeFriends: false })
      .expect(200);
    await http()
      .put(`/api/turnusy/${turnusId}/oddily/participants/${participantEpipen}/note`)
      .set(owner)
      .send({ note: 'ODDIL_MODULE_NOTE_SHOULD_NOT_LEAK' })
      .expect(200);

    // Record Health log incidents and Ticks (including a revision, a cancelled incident, and Ticks on two children).
    const createdIncident = (
      await http()
        .post(`/api/turnusy/${turnusId}/health-incidents`)
        .set(owner)
        .send({
          participantId: participantEpipen,
          occurredAt: '2027-07-05T10:00:00.000Z',
          description: 'První znění úrazu',
          procedure: 'Ochlazení ledem',
          signature: 'Zdravotník Pavel',
          visibleToGuardians: false,
        })
        .expect(201)
    ).body as { id: string };

    await http()
      .patch(`/api/health-incidents/${createdIncident.id}`)
      .set(owner)
      .send({
        expectedRevisionCount: 1,
        occurredAt: '2027-07-05T10:00:00.000Z',
        description: 'Upřesněné klinické znění odřeného kolene',
        procedure: 'Dezinfekce Betadine a sterilní krytí',
        signature: 'Zdravotník Pavel',
        visibleToGuardians: false,
      })
      .expect(200);

    const cancelledIncident = (
      await http()
        .post(`/api/turnusy/${turnusId}/health-incidents`)
        .set(owner)
        .send({
          participantId: participantAllergy,
          occurredAt: '2027-07-05T08:00:00.000Z',
          description: 'Omylem zapsaný záznam',
          procedure: 'Bez ošetření',
          signature: 'Zdravotník Pavel',
          visibleToGuardians: false,
        })
        .expect(201)
    ).body as { id: string };
    await http()
      .post(`/api/health-incidents/${cancelledIncident.id}/cancel`)
      .set(owner)
      .send({ reason: 'Duplicitní storno důvod' })
      .expect(200);

    // Incident for the soon-to-be-cancelled child (must NOT appear in Health log PDF).
    await http()
      .post(`/api/turnusy/${turnusId}/health-incidents`)
      .set(owner)
      .send({
        participantId: participantCancelled,
        occurredAt: '2027-07-05T09:00:00.000Z',
        description: 'ZRUSENY_INCIDENT_NESMI_BYT_V_PDF',
        procedure: 'Test',
        signature: 'Zdravotník',
        visibleToGuardians: false,
      })
      .expect(201);

    // Ticks for participantEpipen: #1 active front, #2 cancelled front, #3 active back.
    await http()
      .post(`/api/turnusy/${turnusId}/ticks`)
      .set(owner)
      .send({
        participantId: participantEpipen,
        side: 'front',
        xPct: 45,
        yPct: 35,
        removalStatus: 'removed_whole',
        foundAt: '2027-07-05T15:00:00.000Z',
        note: 'Klíště na předloktí',
      })
      .expect(201);
    const tick2 = (
      await http()
        .post(`/api/turnusy/${turnusId}/ticks`)
        .set(owner)
        .send({
          participantId: participantEpipen,
          side: 'front',
          xPct: 55,
          yPct: 60,
          removalStatus: 'removed_whole',
          foundAt: '2027-07-05T16:00:00.000Z',
          note: 'STORNOVANE_KLISTE_CHYBA',
        })
        .expect(201)
    ).body as { id: string };
    await http().post(`/api/ticks/${tick2.id}/cancel`).set(owner).send({ reason: 'Byla to jen piha' }).expect(200);
    await http()
      .post(`/api/turnusy/${turnusId}/ticks`)
      .set(owner)
      .send({
        participantId: participantEpipen,
        side: 'back',
        xPct: 52,
        yPct: 28,
        removalStatus: 'head_left',
        foundAt: '2027-07-06T09:30:00.000Z',
        note: 'Zůstala drobná část',
      })
      .expect(201);

    // Tick for another child (participantAllergy) -> must NEVER appear on participantEpipen's slip!
    await http()
      .post(`/api/turnusy/${turnusId}/ticks`)
      .set(owner)
      .send({
        participantId: participantAllergy,
        side: 'back',
        xPct: 48,
        yPct: 75,
        removalStatus: 'to_doctor',
        foundAt: '2027-07-06T10:00:00.000Z',
        note: 'CIZI_KLISTE_BARA',
      })
      .expect(201);

    // Now cancel participantCancelled so every clinical printout excludes them.
    await http()
      .post(`/api/registrations/${regCancelledId}/participants/${participantCancelled}/cancel`)
      .set(owner)
      .expect(200);

    // Create 3 Vedoucí: two assigned to Selected Turnus (one WITH encrypted birthNumber and birthDate, one WITHOUT birthDate),
    // and one assigned ONLY to otherTurnusId (must NOT appear on Selected Turnus's Bezinfekčnost vedoucích!).
    const v1 = (
      await http()
        .post(`/api/camps/${campId}/vedouci`)
        .set(owner)
        .send({
          firstName: 'Jan',
          lastName: 'Dvořák',
          role: 'Hlavní vedoucí',
          birthDate: '1995-04-12',
          birthNumber: '950412/0010',
          email: 'jan.dvorak@example.com',
          phone: '+420 777 111 222',
          address: 'Vedoucí 1',
          bankAccount: null,
        })
        .expect(201)
    ).body as { id: string };
    const v2 = (
      await http()
        .post(`/api/camps/${campId}/vedouci`)
        .set(owner)
        .send({
          firstName: 'Eva',
          lastName: 'Černá',
          role: 'Zdravotník',
          birthDate: null,
          birthNumber: '925601/0005',
          email: 'eva.cerna@example.com',
          phone: null,
          address: null,
          bankAccount: null,
        })
        .expect(201)
    ).body as { id: string };
    const vOther = (
      await http()
        .post(`/api/camps/${campId}/vedouci`)
        .set(owner)
        .send({
          firstName: 'Marek',
          lastName: 'JinýTurnus',
          role: 'Oddílový vedoucí',
          birthDate: '2000-01-01',
          birthNumber: null,
          email: null,
          phone: null,
          address: null,
          bankAccount: null,
        })
        .expect(201)
    ).body as { id: string };

    await http()
      .put(`/api/vedouci/${v1.id}/turnusy`)
      .set(owner)
      .send({ turnusIds: [turnusId] })
      .expect(200);
    await http()
      .put(`/api/vedouci/${v2.id}/turnusy`)
      .set(owner)
      .send({ turnusIds: [turnusId] })
      .expect(200);
    await http()
      .put(`/api/vedouci/${vOther.id}/turnusy`)
      .set(owner)
      .send({ turnusIds: [otherTurnusId] })
      .expect(200);

    await jobs().drain();
    pdfs().rendered.length = 0;
  });

  it('renders Zdravotní přehled pro zdravotníka highlighting EpiPen without CAVE, full cards and excluding Cancelled Participants', async () => {
    const { html } = await requestAndRender(
      http()
        .post(`/api/turnusy/${turnusId}/printouts/health-summary-medic`)
        .set(healthReader)
        .send({ groupBy: 'oddil' }),
      healthReader,
    );

    // Page 1 critical table highlights EpiPen even when cave is empty, plus CAVE, allergies, meds, diet, non-swimmer.
    expect(html).toContain('Kritické stavy');
    expect(html).toContain(`data-critical-participant="${participantEpipen}"`);
    expect(html).toContain('data-epipen="true"');
    expect(html).toContain(`data-critical-participant="${participantAllergy}"`);
    expect(html).toContain('data-cave="true"');
    expect(html).toContain('data-non-swimmer="true"');
    expect(html).toContain('Těžká alergie na arašídy');
    expect(html).toContain('Bezlepková a bez ořechů');

    // Full per-Participant card fields: birthNumber, insurer, GP, Guardian emergency phones, custom Health answer, registration healthNote.
    expect(html).toContain('160504/0019');
    expect(html).toContain('207 - OZP');
    expect(html).toContain('MUDr. Tajný Pediatrovic');
    expect(html).toContain('+420 222 999 888');
    expect(html).toContain('+420 602 888 111');
    expect(html).toContain('Speciální doporučení lékaře');
    expect(html).toContain('Kontrolovat dýchání po bodnutí');
    expect(html).toContain('Nosí adrenalinové pero v batohu');
    expect(html).toContain('Na papíře');
    expect(html).toContain(`data-medic-section="${oddilLiskyId}"`);

    // Excludes Cancelled Participant completely.
    expect(html).not.toContain('ZRUSENY_CAVE_NESMI_BYT_V_PDF');
    expect(html).not.toContain('160101/0004');
    expect(html).not.toContain('Zrušený');
  });

  it('renders privacy-minimized Zdravotní přehled pro vedoucí oddílů with zero RČ, insurer, GP, address, Guardian contacts or oddil notes', async () => {
    const { html } = await requestAndRender(
      http().post(`/api/turnusy/${turnusId}/printouts/health-summary-oddily`).set(healthReader),
      healthReader,
    );

    // Fixed repeating confidential header & footer stamp + page-frame spacers + page-broken Oddíl sections.
    expect(html).toContain('DŮVĚRNÉ - ZDRAVOTNÍ ÚDAJE · Po turnusu vrátit zdravotníkovi / skartovat');
    expect(html).toContain('data-confidential-stamp="header"');
    expect(html).toContain('data-confidential-stamp="footer"');
    expect(html).toContain('position: fixed');
    expect(html).toContain('class="page-frame"');
    expect(html).toContain(`data-oddil-health-sheet="${oddilLiskyId}"`);
    expect(html).toContain(`data-oddil-health-sheet="${oddilVlciId}"`);

    // Clinical leader-relevant fields present (including admin vs self-admin medication tags).
    expect(html).toContain('data-handout-epipen="true"');
    expect(html).toContain('Těžká alergie na arašídy');
    expect(html).toContain('ZyrtecSirup');
    expect(html).toContain('podává zdravotník');
    expect(html).toContain('VentolinSama');
    expect(html).toContain('bere si sám');
    expect(html).toContain('Noční pomočování: Ano');
    expect(html).toContain('Anafylaxe po bodnutí vosou');
    expect(html).toContain('Klidný, dobře spí');

    // Privacy minimization: ZERO rodné číslo, insurer, GP, addresses, Guardian contacts, Oddíly notes, or Cancelled Participants.
    expect(html).not.toContain('160504/0019');
    expect(html).not.toContain('175315/0003');
    expect(html).not.toContain('207 - OZP');
    expect(html).not.toContain('111 - VZP');
    expect(html).not.toContain('MUDr. Tajný Pediatrovic');
    expect(html).not.toContain('+420 222 999 888');
    expect(html).not.toContain('Tajná ulice 99');
    expect(html).not.toContain('Alergická 12');
    expect(html).not.toContain('+420 602 888 111');
    expect(html).not.toContain('+420 603 777 222');
    expect(html).not.toContain('jana.epipenova@example.com');
    expect(html).not.toContain('ODDIL_MODULE_NOTE_SHOULD_NOT_LEAK');
    expect(html).not.toContain('ZRUSENY_CAVE_NESMI_BYT_V_PDF');

    // Refuses when oddily module is disabled.
    await setCampModules({ oddily: false });
    expect(
      (await http().post(`/api/turnusy/${turnusId}/printouts/health-summary-oddily`).set(healthReader)).body.code,
    ).toBe('printout_module_disabled');
  });

  it('renders landscape Rozpis podávání léků strictly for selfAdminister: false medications with R/P/V/N grid', async () => {
    const { html } = await requestAndRender(
      http()
        .post(`/api/turnusy/${turnusId}/printouts/medication-schedule`)
        .set(healthReader)
        .send({ groupBy: 'oddil' }),
      healthReader,
    );

    expect(html).toContain('A4 landscape');
    expect(html).toContain('ZyrtecSirup');
    expect(html).toContain('5 ml večer');
    expect(html).toContain('data-slot="R"');
    expect(html).toContain('data-slot="P"');
    expect(html).toContain('data-slot="V"');
    expect(html).toContain('data-slot="N"');
    expect(html).toContain('data-turnus-day="2027-07-04"');
    expect(html).toContain('data-turnus-day="2027-07-08"');

    // Must exclude selfAdminister: true medications, self-only children, and Cancelled Participants.
    expect(html).not.toContain('VentolinSama');
    expect(html).not.toContain('InhalatorSama');
    expect(html).not.toContain('Alergická');
    expect(html).not.toContain('ZrusenyLek');

    // Refuses when healthRecord module is disabled (while health_summary_medic stays available).
    await setCampModules({ healthRecord: false });
    expect(
      (await http().post(`/api/turnusy/${turnusId}/printouts/medication-schedule`).set(healthReader).send({})).body
        .code,
    ).toBe('printout_module_disabled');
    const metaWithoutHealthRecord = (
      await http().get(`/api/turnusy/${turnusId}/printouts`).set(healthReader).expect(200)
    ).body as TurnusPrintouts;
    expect(metaWithoutHealthRecord.availableKinds).not.toContain('medication_schedule');
    expect(metaWithoutHealthRecord.availableKinds).toContain('health_summary_medic');
  });

  it('renders Zdravotnický deník turnusu with decrypted incidents, revision indicator, Ticks and optional storno appendix', async () => {
    const { html: withStorno } = await requestAndRender(
      http().post(`/api/turnusy/${turnusId}/printouts/health-log`).set(healthReader).send({ includeCancelled: true }),
      healthReader,
    );

    expect(withStorno).toContain('Upřesněné klinické znění odřeného kolene');
    expect(withStorno).toContain('Dezinfekce Betadine a sterilní krytí');
    expect(withStorno).toContain('data-revision-count="2"');
    expect(withStorno).toContain('Klíště #1');
    expect(withStorno).toContain('Klíště na předloktí');
    expect(withStorno).toContain('Zůstala hlavička');
    expect(withStorno).toContain('data-log-section="storno-appendix"');
    expect(withStorno).toContain('Duplicitní storno důvod');
    expect(withStorno).toContain('Byla to jen piha');
    expect(withStorno).not.toContain('ZRUSENY_INCIDENT_NESMI_BYT_V_PDF');

    const { html: withoutStorno } = await requestAndRender(
      http().post(`/api/turnusy/${turnusId}/printouts/health-log`).set(healthReader).send({ includeCancelled: false }),
      healthReader,
    );

    expect(withoutStorno).toContain('Upřesněné klinické znění odřeného kolene');
    expect(withoutStorno).not.toContain('data-log-section="storno-appendix"');
    expect(withoutStorno).not.toContain('Duplicitní storno důvod');

    // Refuses when campHealthLog module is disabled.
    await setCampModules({ campHealthLog: false });
    expect(
      (await http().post(`/api/turnusy/${turnusId}/printouts/health-log`).set(healthReader).send({})).body.code,
    ).toBe('printout_module_disabled');
  });

  it('renders single-child Tick departure slip with active numbered SVG pins for that child only and rejects Cancelled Participants', async () => {
    const { html } = await requestAndRender(
      http().post(`/api/participants/${participantEpipen}/printouts/tick-departure-slip`).set(healthReader),
      healthReader,
    );

    expect(html).toContain(`data-tick-slip-participant="${participantEpipen}"`);
    expect(html).toContain('<svg');
    expect(html).toContain('data-tick-diagram="front"');
    expect(html).toContain('data-tick-diagram="back"');
    expect(html).toContain('data-tick-pin="1"');
    expect(html).toContain('data-tick-pin="3"');
    expect(html).toContain('Vytaženo celé');
    expect(html).toContain('Zůstala hlavička');
    expect(html).toContain('30 dnů');

    // Internal medic notes, cancelled tick #2 and another child's tick must NOT appear on the parent slip.
    expect(html).not.toContain('Klíště na předloktí');
    expect(html).not.toContain('Zůstala drobná část');
    expect(html).not.toContain('data-tick-pin="2"');
    expect(html).not.toContain('STORNOVANE_KLISTE_CHYBA');
    expect(html).not.toContain('CIZI_KLISTE_BARA');

    // Cancelled Participant returns 404.
    expect(
      (await http().post(`/api/participants/${participantCancelled}/printouts/tick-departure-slip`).set(healthReader))
        .status,
    ).toBe(404);

    // Refuses when campHealthLog module is off.
    await setCampModules({ campHealthLog: false });
    expect(
      (await http().post(`/api/participants/${participantEpipen}/printouts/tick-departure-slip`).set(healthReader)).body
        .code,
    ).toBe('printout_module_disabled');
  });

  it('renders Bezinfekčnost vedoucích for Turnus-assigned Vedoucí with Datum narození (never rodné číslo) for both Health read and Vedoucí read', async () => {
    // Allowed for vedouci: read (even with health: none).
    const { html: htmlByVedouci } = await requestAndRender(
      http().post(`/api/turnusy/${turnusId}/printouts/bezinfekcnost-vedoucich`).set(vedouciReader),
      vedouciReader,
    );

    // Allowed for health: read (even with vedouci: none).
    await requestAndRender(
      http().post(`/api/turnusy/${turnusId}/printouts/bezinfekcnost-vedoucich`).set(healthReader),
      healthReader,
    );

    // Denied without either permission (403 permission_denied).
    expect(
      (await http().post(`/api/turnusy/${turnusId}/printouts/bezinfekcnost-vedoucich`).set(noHealthOrVedouci)).body
        .code,
    ).toBe('permission_denied');

    expect(htmlByVedouci).toContain('Datum narození');
    expect(htmlByVedouci).not.toContain('Rodné číslo');
    expect(htmlByVedouci).not.toContain('zdravotním průkazem');
    expect(htmlByVedouci).toContain('Černá');
    expect(htmlByVedouci).toContain('Dvořák');
    expect(htmlByVedouci).toContain('12. 4. 1995');
    // Czech locale: Černá comes before Dvořák.
    expect(htmlByVedouci.indexOf('Černá')).toBeLessThan(htmlByVedouci.indexOf('Dvořák'));
    // Must NEVER print rodné číslo or Vedoucí from another Turnus.
    expect(htmlByVedouci).not.toContain('950412/0010');
    expect(htmlByVedouci).not.toContain('925601/0005');
    expect(htmlByVedouci).not.toContain('JinýTurnus');

    // Refuses when vedouci module is off.
    await setCampModules({ vedouci: false });
    expect(
      (await http().post(`/api/turnusy/${turnusId}/printouts/bezinfekcnost-vedoucich`).set(vedouciReader)).body.code,
    ).toBe('printout_module_disabled');
  });

  it('enforces health: read on all 5 clinical printouts and tenant isolation on every endpoint', async () => {
    // Metadata availability per specialist role.
    const metaHealth = (await http().get(`/api/turnusy/${turnusId}/printouts`).set(healthReader).expect(200))
      .body as TurnusPrintouts;
    expect(metaHealth.availableKinds).toEqual([
      'health_summary_medic',
      'health_summary_oddily',
      'medication_schedule',
      'health_log',
      'bezinfekcnost_vedoucich',
    ]);
    expect(metaHealth.vedouciCount).toBe(2);

    const metaVedouci = (await http().get(`/api/turnusy/${turnusId}/printouts`).set(vedouciReader).expect(200))
      .body as TurnusPrintouts;
    expect(metaVedouci.availableKinds).toEqual(['bezinfekcnost_vedoucich']);
    expect(metaVedouci.vedouciCount).toBe(2);

    // Every clinical printout returns 403 even for an admin with write everywhere EXCEPT health.
    expect(
      (await http().post(`/api/turnusy/${turnusId}/printouts/health-summary-medic`).set(nonHealthWriter).send({})).body
        .code,
    ).toBe('permission_denied');
    expect(
      (await http().post(`/api/turnusy/${turnusId}/printouts/health-summary-oddily`).set(nonHealthWriter)).body.code,
    ).toBe('permission_denied');
    expect(
      (await http().post(`/api/turnusy/${turnusId}/printouts/medication-schedule`).set(nonHealthWriter).send({})).body
        .code,
    ).toBe('permission_denied');
    expect(
      (await http().post(`/api/turnusy/${turnusId}/printouts/health-log`).set(nonHealthWriter).send({})).body.code,
    ).toBe('permission_denied');
    expect(
      (await http().post(`/api/participants/${participantEpipen}/printouts/tick-departure-slip`).set(nonHealthWriter))
        .body.code,
    ).toBe('permission_denied');

    // Full permission matrix via expectPermission for all 5 clinical endpoints.
    await expectPermission(['health', 'read'], organisationId, (headers) =>
      http().post(`/api/turnusy/${turnusId}/printouts/health-summary-medic`).set(headers).send({}),
    );
    await expectPermission(['health', 'read'], organisationId, (headers) =>
      http().post(`/api/turnusy/${turnusId}/printouts/health-summary-oddily`).set(headers),
    );
    await expectPermission(['health', 'read'], organisationId, (headers) =>
      http().post(`/api/turnusy/${turnusId}/printouts/medication-schedule`).set(headers).send({}),
    );
    await expectPermission(['health', 'read'], organisationId, (headers) =>
      http().post(`/api/turnusy/${turnusId}/printouts/health-log`).set(headers).send({}),
    );
    await expectPermission(['health', 'read'], organisationId, (headers) =>
      http().post(`/api/participants/${participantEpipen}/printouts/tick-departure-slip`).set(headers),
    );

    // Tenant isolation on every single endpoint (Organisation B Owner attempting Organisation A's identifiers).
    const otherOrganisationId = await createOrganisation(app());
    const otherOwner = (await createAdmin(app(), { memberOf: [otherOrganisationId], owner: true })).headers(
      otherOrganisationId,
    );
    await expectIsolated(() =>
      http().post(`/api/turnusy/${turnusId}/printouts/health-summary-medic`).set(otherOwner).send({}),
    );
    await expectIsolated(() => http().post(`/api/turnusy/${turnusId}/printouts/health-summary-oddily`).set(otherOwner));
    await expectIsolated(() =>
      http().post(`/api/turnusy/${turnusId}/printouts/medication-schedule`).set(otherOwner).send({}),
    );
    await expectIsolated(() => http().post(`/api/turnusy/${turnusId}/printouts/health-log`).set(otherOwner).send({}));
    await expectIsolated(() =>
      http().post(`/api/participants/${participantEpipen}/printouts/tick-departure-slip`).set(otherOwner),
    );
    await expectIsolated(() =>
      http().post(`/api/turnusy/${turnusId}/printouts/bezinfekcnost-vedoucich`).set(otherOwner),
    );
  });

  it('audits health_printout.create hidden from non-health admins, revokes polling, wipes on Erasure and expires after 1 hour', async () => {
    // Create a clinical Turnus printout + two single-child Tick slips, drain jobs, verify audit & Erasure.
    const medicJob = (
      await http()
        .post(`/api/turnusy/${turnusId}/printouts/health-summary-medic`)
        .set(healthReader)
        .send({})
        .expect(201)
    ).body as GeneratedPdfJob;
    const epipenSlip = (
      await http()
        .post(`/api/participants/${participantEpipen}/printouts/tick-departure-slip`)
        .set(healthReader)
        .expect(201)
    ).body as GeneratedPdfJob;
    const allergySlip = (
      await http()
        .post(`/api/participants/${participantAllergy}/printouts/tick-departure-slip`)
        .set(healthReader)
        .expect(201)
    ).body as GeneratedPdfJob;

    await jobs().drain();

    // Audit check: health_printout.create exists in DB, never logs clinical values, and is hidden from non-health admins!
    const auditRows = await query<{ action: string; target_type: string; changes: unknown }>(
      `SELECT action, target_type, changes FROM audit_entries WHERE action = 'health_printout.create'`,
    );
    expect(auditRows.length).toBeGreaterThanOrEqual(3);
    expect(JSON.stringify(auditRows)).not.toContain('160504/0019');
    expect(JSON.stringify(auditRows)).not.toContain('ZyrtecSirup');

    // Registration history for participantEpipen shows health_printout.create to Owner (has health: read)
    // and hides it from nonHealthWriter (has registrations: write, health: none).
    const historyForOwner = (await http().get(`/api/registrations/${regEpipenId}/history`).set(owner).expect(200))
      .body as { action: string }[];
    const historyForNonHealth = (
      await http().get(`/api/registrations/${regEpipenId}/history`).set(nonHealthWriter).expect(200)
    ).body as { action: string }[];
    expect(historyForOwner.some(({ action }) => action === 'health_printout.create')).toBe(true);
    expect(historyForNonHealth.some(({ action }) => action === 'health_printout.create')).toBe(false);

    // Revoking health: read immediately blocks polling an already-ready clinical PDF job!
    await http()
      .patch(`/api/members/${healthReaderMemberId}`)
      .set(owner)
      .send({ permissions: { ...HEALTH_READ_ONLY, health: 'none' } })
      .expect(200);
    expect((await http().get(`/api/pdf-jobs/${medicJob.id}`).set(healthReader)).body.code).toBe('permission_denied');
    expect((await http().get(`/api/pdf-jobs/${epipenSlip.id}`).set(healthReader)).body.code).toBe('permission_denied');

    // Restore health: read before verifying Erasure wipes Turnus clinical PDFs & erased child's Tick slip
    // while preserving the other child's Tick slip!
    await http()
      .patch(`/api/members/${healthReaderMemberId}`)
      .set(owner)
      .send({ permissions: HEALTH_READ_ONLY })
      .expect(200);

    const fileRows = await query<{ id: string; file_id: string | null }>(
      'SELECT id, file_id FROM generated_pdf_jobs WHERE id = ANY($1::uuid[])',
      [[medicJob.id, epipenSlip.id, allergySlip.id]],
    );
    const fileIdByJob = new Map(fileRows.map(({ id, file_id }) => [id, file_id]));
    const medicFileId = fileIdByJob.get(medicJob.id) ?? '';
    const epipenSlipFileId = fileIdByJob.get(epipenSlip.id) ?? '';
    const allergySlipFileId = fileIdByJob.get(allergySlip.id) ?? '';

    expect(files().objects.has(`${organisationId}/${medicFileId}`)).toBe(true);
    expect(files().objects.has(`${organisationId}/${epipenSlipFileId}`)).toBe(true);
    expect(files().objects.has(`${organisationId}/${allergySlipFileId}`)).toBe(true);

    // Cancel and erase regEpipenId.
    await http()
      .post(`/api/registrations/${regEpipenId}/participants/${participantEpipen}/cancel`)
      .set(owner)
      .expect(200);
    await http()
      .post(`/api/registrations/${regEpipenId}/erase`)
      .set(owner)
      .send({ confirmation: 'SMAZAT' })
      .expect(204);
    await jobs().drain();

    // Erased child's Tick slip AND Turnus-wide medic summary are deleted from DB & encrypted storage.
    expect((await http().get(`/api/pdf-jobs/${medicJob.id}`).set(healthReader)).status).toBe(404);
    expect((await http().get(`/api/pdf-jobs/${epipenSlip.id}`).set(healthReader)).status).toBe(404);
    expect(files().objects.has(`${organisationId}/${medicFileId}`)).toBe(false);
    expect(files().objects.has(`${organisationId}/${epipenSlipFileId}`)).toBe(false);

    // Unrelated child's Tick slip stays intact until its 1h expiry.
    expect((await http().get(`/api/pdf-jobs/${allergySlip.id}`).set(healthReader)).status).toBe(200);
    expect(files().objects.has(`${organisationId}/${allergySlipFileId}`)).toBe(true);

    // Past 1h expiry -> job reports expired with null link.
    clock().advance(HOUR_MS);
    const expiredAllergy = (await http().get(`/api/pdf-jobs/${allergySlip.id}`).set(healthReader).expect(200))
      .body as GeneratedPdfJob;
    expect(expiredAllergy.status).toBe('expired');
    expect(expiredAllergy.file).toBeNull();
  });
});
