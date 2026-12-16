import { beforeEach, describe, expect, it } from 'vitest';

import { ACCESS_HEADERS } from '@repo/schema/shared';

import { UnitOfWork } from '../../../core/database/unit-of-work.ts';
import { RegistrationRepository } from '../../../repositories/registrations/registration/registration.repository.ts';
import {
  createAdmin,
  createCamp,
  createGuardianSession,
  createOrganisation,
  OPEN_TURNUS,
  submitRegistration,
  type RequestHeaders,
} from '../../../testing/fixtures.ts';
import { BASELINE_JPEG } from '../../../testing/images.ts';
import { createOperator } from '../../../testing/operator.ts';
import { withClient } from '../../../testing/services/postgres.ts';
import { useTestApp } from '../../../testing/test-app.ts';
import { CampService } from '../../camps/camp/services/camp.service.ts';
import { TurnusService } from '../../camps/turnus/services/turnus.service.ts';

const GUARDIAN_EMAIL = 'jana.testovaci@example.com';

const CHILD_1 = { firstName: 'Ema', lastName: 'Nováková', birthDate: '2016-05-10' };
const CHILD_2 = { firstName: 'Jan', lastName: 'Novák', birthDate: '2015-08-20' };
const CHILD_3 = { firstName: 'Klára', lastName: 'Dvořáková', birthDate: '2017-03-11' };
const CHILD_4 = { firstName: 'Lukáš', lastName: 'Dvořák', birthDate: '2014-11-02' };

async function createPortalLetter(
  http: ReturnType<ReturnType<typeof useTestApp>['http']>,
  guardianHeaders: RequestHeaders,
  participantId: string,
  input: { targetDeliveryDate: string; recipientTitle: string; body: string; senderName: string | null },
): Promise<string> {
  const created = await http
    .post(`/api/portal/participants/${participantId}/camp-letters`)
    .set(guardianHeaders)
    .send(input);
  expect(created.status).toBe(201);

  return created.body.id as string;
}

async function attachLetterPhoto(
  http: ReturnType<ReturnType<typeof useTestApp>['http']>,
  guardianHeaders: RequestHeaders,
  letterId: string,
): Promise<void> {
  const uploaded = await http
    .post(`/api/portal/camp-letters/${letterId}/photo`)
    .set(guardianHeaders)
    .attach('file', BASELINE_JPEG, { filename: 'vzpominka.jpg', contentType: 'image/jpeg' });
  expect(uploaded.status).toBe(200);
}

describe('camp letters admin moderation and 2x A5 duplex PDF printing', () => {
  const testApp = useTestApp();
  const { app, http, clock, database, files, jobs, mail, pdfs, expectIsolated, expectPermission } = testApp;

  let organisationId: string;
  let campId: string;
  let turnusId: string;
  let registrationId: string;
  let participant1Id: string;
  let participant2Id: string;
  let guardianHeaders: RequestHeaders;
  let ownerHeaders: RequestHeaders;
  let readHeaders: RequestHeaders;
  let writeHeaders: RequestHeaders;

  const query = <T>(sql: string, values: unknown[] = []) =>
    withClient(database().ownerUrl, async (client) => (await client.query(sql, values)).rows as T[]);

  const setCampModules = async (modules: { campLetters?: boolean; oddily?: boolean }) => {
    await app()
      .get(UnitOfWork)
      .run(organisationId, async () => {
        await app().get(CampService).update({ kind: 'system' }, campId, { modules });
      });
  };

  beforeEach(async () => {
    // Turnus runs 2027-07-04..2027-07-17. Set "today" to 2027-07-05 10:00 Prague.
    clock().set(new Date('2027-07-05T08:00:00Z'));

    organisationId = await createOrganisation(app(), { accentColour: '#2b8a4e' });
    campId = await createCamp(app(), organisationId, 'Letní tábor Pošta', 'letni-posta');
    await setCampModules({ campLetters: true, oddily: true });

    const createdTurnus = await app()
      .get(UnitOfWork)
      .run(organisationId, () => app().get(TurnusService).create({ kind: 'system' }, campId, OPEN_TURNUS));
    turnusId = createdTurnus.id;

    const submitted = await submitRegistration(app(), organisationId, campId, {
      turnusId,
      children: [CHILD_1, CHILD_2],
    });
    registrationId = submitted.id;

    const participants = await app()
      .get(UnitOfWork)
      .run(organisationId, () => app().get(RegistrationRepository).listParticipants(registrationId));

    participant1Id = (participants[0] as { id: string }).id;
    participant2Id = (participants[1] as { id: string }).id;

    guardianHeaders = (await createGuardianSession(app(), organisationId, GUARDIAN_EMAIL)).headers;
    ownerHeaders = (await createAdmin(app(), { memberOf: [organisationId], owner: true })).headers(organisationId);
    readHeaders = (
      await createAdmin(app(), {
        memberOf: [organisationId],
        name: { firstName: 'Čtenář', lastName: 'Pošty' },
        permissions: { registrations: 'read' },
      })
    ).headers(organisationId);
    writeHeaders = (
      await createAdmin(app(), {
        memberOf: [organisationId],
        name: { firstName: 'Moderátor', lastName: 'Pošty' },
        permissions: { registrations: 'write' },
      })
    ).headers(organisationId);

    await jobs().drain();
  });

  it('returns due_today (including late letters), excludes Cancelled Participants, flags out-of-dates and reports hasCampLetters', async () => {
    // Write a letter for yesterday (2027-07-04) while clock is on 2027-07-04, then advance to 2027-07-05.
    clock().set(new Date('2027-07-04T15:00:00Z'));
    const lateLetterId = await createPortalLetter(http(), guardianHeaders, participant1Id, {
      targetDeliveryDate: '2027-07-04',
      recipientTitle: 'Včerejší pozdrav',
      body: 'Opožděný dopis ze včerejšího odpoledne.',
      senderName: 'Máma',
    });

    clock().set(new Date('2027-07-05T08:00:00Z'));
    const todayLetterId = await createPortalLetter(http(), guardianHeaders, participant1Id, {
      targetDeliveryDate: '2027-07-05',
      recipientTitle: 'Dnešní dopis',
      body: 'Užij si dnešní den na táboře!',
      senderName: 'Táta',
    });
    await attachLetterPhoto(http(), guardianHeaders, todayLetterId);

    const upcomingLetterId = await createPortalLetter(http(), guardianHeaders, participant1Id, {
      targetDeliveryDate: '2027-07-07',
      recipientTitle: 'Budoucí dopis',
      body: 'Na pozítří.',
      senderName: null,
    });
    const cancelledChildLetterId = await createPortalLetter(http(), guardianHeaders, participant2Id, {
      targetDeliveryDate: '2027-07-05',
      recipientTitle: 'Dopis pro zrušené dítě',
      body: 'Nemá se objevit v tisku.',
      senderName: 'Máma',
    });

    // Cancel Participant 2.
    const cancelRes = await http()
      .post(`/api/registrations/${registrationId}/participants/${participant2Id}/cancel`)
      .set(ownerHeaders)
      .send();
    expect(cancelRes.status).toBe(200);

    // Shift Turnus startDate to 2027-07-05 so the 2027-07-04 pending letter falls outside the Turnus dates.
    const shiftTurnus = await http()
      .patch(`/api/turnusy/${turnusId}`)
      .set(ownerHeaders)
      .send({ ...OPEN_TURNUS, startDate: '2027-07-05' });
    expect(shiftTurnus.status).toBe(200);

    // Selected turnus exposes hasCampLetters: true.
    const selected = await http().get('/api/selected-turnus').set(readHeaders);
    expect(selected.status).toBe(200);
    expect(selected.body).toMatchObject({
      hasCampLetters: true,
      turnusy: [expect.objectContaining({ id: turnusId, hasCampLetters: true })],
    });

    // Default queue is due_today: returns late + today letters, exposes writerEmail to admin, excludes Cancelled child.
    const dueRes = await http().get(`/api/turnusy/${turnusId}/camp-letters`).set(readHeaders);
    expect(dueRes.status).toBe(200);
    expect(dueRes.body.queue).toBe('due_today');
    expect(dueRes.body.counts).toMatchObject({
      dueToday: 2,
      dueTodayWithPhoto: 1,
      dueTodayWithoutPhoto: 1,
      dueTodayLate: 1,
      upcoming: 1,
      printed: 0,
      declined: 0,
      outOfTurnusDates: 1,
    });

    const returnedIds = (dueRes.body.letters as { id: string }[]).map(({ id }) => id);
    expect(returnedIds).toContain(lateLetterId);
    expect(returnedIds).toContain(todayLetterId);
    expect(returnedIds).not.toContain(upcomingLetterId);
    expect(returnedIds).not.toContain(cancelledChildLetterId);

    const lateDto = (dueRes.body.letters as Record<string, unknown>[]).find((item) => item.id === lateLetterId);
    expect(lateDto).toMatchObject({
      writerEmail: GUARDIAN_EMAIL,
      isLate: true,
      outOfTurnusDates: true,
      recipientTitle: 'Včerejší pozdrav',
    });

    // Upcoming queue returns the future letter.
    const upcomingRes = await http().get(`/api/turnusy/${turnusId}/camp-letters?queue=upcoming`).set(readHeaders);
    expect(upcomingRes.status).toBe(200);
    expect((upcomingRes.body.letters as { id: string }[]).map(({ id }) => id)).toEqual([upcomingLetterId]);

    // Explicitly trying to print a Cancelled Participant's letter is rejected.
    const printCancelled = await http()
      .post(`/api/turnusy/${turnusId}/camp-letters/print`)
      .set(readHeaders)
      .send({ mode: 'front_only', letterIds: [cancelledChildLetterId], markPrinted: false });
    expect(printCancelled.status).toBe(409);
    expect(printCancelled.body).toMatchObject({ code: 'camp_letter_cancelled_participant' });
  });

  it('snapshots exact letterIds[] on print with markPrinted: true so concurrent letters stay pending, and supports re-print and test sheet', async () => {
    const photoLetterId = await createPortalLetter(http(), guardianHeaders, participant1Id, {
      targetDeliveryDate: '2027-07-05',
      recipientTitle: 'Dopis s fotkou',
      body: 'První dopis s fotkou.',
      senderName: 'Máma',
    });
    await attachLetterPhoto(http(), guardianHeaders, photoLetterId);

    const noPhotoLetterId = await createPortalLetter(http(), guardianHeaders, participant2Id, {
      targetDeliveryDate: '2027-07-05',
      recipientTitle: 'Dopis bez fotky',
      body: 'Druhý dopis bez fotky.',
      senderName: 'Táta',
    });

    // Prepare a third Participant before printing so its Přihláška job is already drained; then write its letter
    // concurrently AFTER the batch print snapshot and BEFORE the PDF worker drains!
    const concurrentSub = await submitRegistration(app(), organisationId, campId, {
      turnusId,
      children: [CHILD_3],
      answers: { guardianEmail: 'soubezny@example.com' },
    });
    const concurrentParticipants = await app()
      .get(UnitOfWork)
      .run(organisationId, () => app().get(RegistrationRepository).listParticipants(concurrentSub.id));
    const concurrentParticipantId = (concurrentParticipants[0] as { id: string }).id;
    const concurrentGuardian = (await createGuardianSession(app(), organisationId, 'soubezny@example.com')).headers;
    await jobs().drain();

    // Start batch print for duplex_photos_only (snapshots only photoLetterId) and mark printed.
    const printRes = await http()
      .post(`/api/turnusy/${turnusId}/camp-letters/print`)
      .set(readHeaders)
      .send({ mode: 'duplex_photos_only', markPrinted: true });
    expect(printRes.status).toBe(201);
    const batchJobId = printRes.body.id as string;

    // Concurrent letter with photo arrives BEFORE the PDF worker drains!
    const concurrentLetterId = await createPortalLetter(http(), concurrentGuardian, concurrentParticipantId, {
      targetDeliveryDate: '2027-07-05',
      recipientTitle: 'Souběžný dopis po snapshotu',
      body: 'Přišel až po spuštění tisku.',
      senderName: 'Strýc',
    });
    await attachLetterPhoto(http(), concurrentGuardian, concurrentLetterId);

    await jobs().drain();

    // Verify job is ready and downloadable.
    const polled = await http().get(`/api/pdf-jobs/${batchJobId}`).set(readHeaders);
    expect(polled.status).toBe(200);
    expect(polled.body).toMatchObject({ id: batchJobId, kind: 'camp_letters_batch', status: 'ready' });
    expect(polled.body.file?.url).toMatch(/^\/api\/downloads\//);

    // Check rendered HTML contains ONLY photoLetterId, NEVER concurrentLetterId or noPhotoLetterId.
    const renderedHtml = pdfs().rendered.at(-1) ?? '';
    expect(renderedHtml).toContain('Dopis s fotkou');
    expect(renderedHtml).not.toContain('Souběžný dopis po snapshotu');
    expect(renderedHtml).not.toContain('Dopis bez fotky');

    // Verify statuses: ONLY photoLetterId transitioned to printed; both noPhotoLetterId and concurrentLetterId stayed pending!
    const printedQueue = await http().get(`/api/turnusy/${turnusId}/camp-letters?queue=printed`).set(readHeaders);
    expect(printedQueue.status).toBe(200);
    expect(printedQueue.body.letters).toHaveLength(1);
    expect(printedQueue.body.letters[0]).toMatchObject({
      id: photoLetterId,
      status: 'printed',
      printedByName: 'Čtenář Pošty',
      printBatchId: batchJobId,
    });
    const originalPrintedAt = printedQueue.body.letters[0].printedAt as string;

    const dueQueue = await http().get(`/api/turnusy/${turnusId}/camp-letters?queue=due_today`).set(readHeaders);
    expect((dueQueue.body.letters as { id: string }[]).map(({ id }) => id).sort()).toEqual(
      [noPhotoLetterId, concurrentLetterId].sort(),
    );

    // Re-print (markPrinted: false) renders the already-printed letter without changing printedAt or printBatchId.
    clock().advance(5 * 60 * 1000);
    const reprintRes = await http()
      .post(`/api/turnusy/${turnusId}/camp-letters/print`)
      .set(readHeaders)
      .send({ mode: 'duplex_all', letterIds: [photoLetterId], markPrinted: false });
    expect(reprintRes.status).toBe(201);
    await jobs().drain();

    const printedAfterReprint = await http()
      .get(`/api/turnusy/${turnusId}/camp-letters?queue=printed`)
      .set(readHeaders);
    expect(printedAfterReprint.body.letters[0]).toMatchObject({
      id: photoLetterId,
      printedAt: originalPrintedAt,
      printBatchId: batchJobId,
    });

    // 2-sample duplex test sheet on Camp level.
    const testSheetRes = await http().post(`/api/camps/${campId}/camp-letters/test-sheet`).set(readHeaders).send();
    expect(testSheetRes.status).toBe(201);
    await jobs().drain();

    const testSheetJob = await http()
      .get(`/api/pdf-jobs/${testSheetRes.body.id as string}`)
      .set(readHeaders);
    expect(testSheetJob.status).toBe(200);
    expect(testSheetJob.body).toMatchObject({ kind: 'camp_letters_test_sheet', status: 'ready' });
    const testHtml = pdfs().rendered.at(-1) ?? '';
    expect(testHtml).toContain('ZKUŠEBNÍ LIST');
    expect(testHtml).toContain('Anička Nováková');
    expect(testHtml).toContain('Tomáš Dvořák');
    expect(testHtml).toContain('data-page-side="front"');
    expect(testHtml).toContain('data-page-side="back"');
  });

  it('renders 2x A5 landscape fronts on A4 portrait, resolves current Oddíl at print time, pairs blank backs in duplex mode and never prints writer_email', async () => {
    // Create two Oddíly: Lišky (pos 0) and Medvědi (pos 1).
    const lisky = await http().post(`/api/turnusy/${turnusId}/oddily`).set(ownerHeaders).send({ name: 'Lišky' });
    const medvedi = await http().post(`/api/turnusy/${turnusId}/oddily`).set(ownerHeaders).send({ name: 'Medvědi' });
    expect(lisky.status).toBe(201);
    expect(medvedi.status).toBe(201);

    // Add a third Participant so we have 3 letters (odd count -> 2 A4 sheets, second sheet has 1 letter + blank bottom half).
    const secondReg = await submitRegistration(app(), organisationId, campId, {
      turnusId,
      children: [CHILD_3],
      answers: { guardianEmail: 'tajny.pisatel@example.com' },
    });
    const thirdParticipants = await app()
      .get(UnitOfWork)
      .run(organisationId, () => app().get(RegistrationRepository).listParticipants(secondReg.id));
    const participant3Id = (thirdParticipants[0] as { id: string }).id;
    const thirdGuardian = (await createGuardianSession(app(), organisationId, 'tajny.pisatel@example.com')).headers;

    // Assign Participant 1 initially to Medvědi, Participant 2 to Lišky, leave Participant 3 unassigned.
    const assign1 = await http()
      .put(`/api/turnusy/${turnusId}/oddily/participants/${participant1Id}/assignment`)
      .set(ownerHeaders)
      .send({ oddilId: medvedi.body.id });
    expect(assign1.status).toBe(200);
    const assign2 = await http()
      .put(`/api/turnusy/${turnusId}/oddily/participants/${participant2Id}/assignment`)
      .set(ownerHeaders)
      .send({ oddilId: lisky.body.id });
    expect(assign2.status).toBe(200);

    // Create 3 letters: Participant 1 has a photo, Participants 2 and 3 have NO photo.
    const letter1Id = await createPortalLetter(http(), guardianHeaders, participant1Id, {
      targetDeliveryDate: '2027-07-05',
      recipientTitle: 'Dopis pro dítě 1',
      body: 'Pozdrav s fotkou.',
      senderName: 'Rodina 1',
    });
    await attachLetterPhoto(http(), guardianHeaders, letter1Id);

    await createPortalLetter(http(), guardianHeaders, participant2Id, {
      targetDeliveryDate: '2027-07-05',
      recipientTitle: 'Dopis pro dítě 2',
      body: 'Pozdrav bez fotky.',
      senderName: 'Rodina 2',
    });
    await createPortalLetter(http(), thirdGuardian, participant3Id, {
      targetDeliveryDate: '2027-07-05',
      recipientTitle: 'Dopis pro nezařazené dítě 3',
      body: 'Pozdrav pro nezařazené.',
      senderName: 'Rodina 3',
    });

    // Move Participant 1 from Medvědi to Lišky AFTER the letter was written, BEFORE printing!
    const reassign1 = await http()
      .put(`/api/turnusy/${turnusId}/oddily/participants/${participant1Id}/assignment`)
      .set(ownerHeaders)
      .send({ oddilId: lisky.body.id });
    expect(reassign1.status).toBe(200);

    const printRes = await http()
      .post(`/api/turnusy/${turnusId}/camp-letters/print`)
      .set(readHeaders)
      .send({ mode: 'duplex_all', markPrinted: true });
    expect(printRes.status).toBe(201);
    await jobs().drain();

    const html = pdfs().rendered.at(-1) ?? '';

    // Page geometry: A4 portrait with 2 front pages and 2 paired back pages (3 letters -> 2 sheets x 2 sides = 4 pages).
    // Every .sheet-page is a direct sibling under <body> so `.sheet-page + .sheet-page` forces page breaks across sheets.
    expect(html).toContain('@page { size: A4 portrait; margin: 0; }');
    expect(html).toContain('.sheet-page + .sheet-page');
    expect(html).toContain('<body><div class="sheet-page" data-page-side="front" data-sheet-index="0">');
    expect(html).toContain('</div><div class="sheet-page" data-page-side="front" data-sheet-index="1">');
    expect(html.match(/data-page-side="front"/g)).toHaveLength(2);
    expect(html.match(/data-page-side="back"/g)).toHaveLength(2);

    // Oddíl resolved at print time: Lišky appears, stale Medvědi does NOT appear anywhere!
    expect(html).toContain('Oddíl: Lišky');
    expect(html).toContain('Oddíl: Bez oddílu');
    expect(html).not.toContain('Oddíl: Medvědi');

    // Photo embedded on the back page for letter 1, and blank backs for no-photo letters + odd bottom half (3 blank backs total).
    expect(html).toContain('data:image/jpeg;base64,');
    expect(html.match(/data-blank-back="true"/g)).toHaveLength(3);
    expect(html.match(/data-blank-front="true"/g)).toHaveLength(1);

    // Ordering: Lišky letters appear before Bez oddílu letter.
    expect(html.indexOf('Dopis pro dítě 1')).toBeLessThan(html.indexOf('Dopis pro nezařazené dítě 3'));
    expect(html.indexOf('Dopis pro dítě 2')).toBeLessThan(html.indexOf('Dopis pro nezařazené dítě 3'));

    // SECURITY INVARIANT: writer_email NEVER appears anywhere in the rendered HTML/PDF!
    expect(html).not.toContain(GUARDIAN_EMAIL);
    expect(html).not.toContain('tajny.pisatel@example.com');
  });

  it('enforces Registrations read vs write permissions, declines internally without emailing Guardians, and restores back to pending', async () => {
    const letterId = await createPortalLetter(http(), guardianHeaders, participant1Id, {
      targetDeliveryDate: '2027-07-05',
      recipientTitle: 'Nevhodný dopis',
      body: 'Tento dopis chceme interně zamítnout.',
      senderName: 'Pisatel',
    });

    const mailCountBefore = mail().sent.length;

    // Registrations: read receives 403 on decline and restore.
    const readDecline = await http()
      .post(`/api/camp-letters/${letterId}/decline`)
      .set(readHeaders)
      .send({ reason: 'Interní poznámka' });
    expect(readDecline.status).toBe(403);
    expect(readDecline.body).toMatchObject({ code: 'permission_denied' });

    // Registrations: write declines with encrypted internal reason and sends ZERO emails!
    const secretReason = 'Citlivý interní důvod zamítnutí';
    const declined = await http()
      .post(`/api/camp-letters/${letterId}/decline`)
      .set(writeHeaders)
      .send({ reason: secretReason });
    expect(declined.status).toBe(201);
    expect(declined.body).toMatchObject({
      id: letterId,
      status: 'declined',
      declinedByName: 'Moderátor Pošty',
      declineReason: secretReason,
    });
    await jobs().drain();
    expect(mail().sent.length).toBe(mailCountBefore);

    // Reason is stored encrypted in DB (not plaintext) and never logged in plaintext in audit_entries.
    const [letterRow] = await query<{ encrypted_decline_reason: Buffer }>(
      `SELECT encrypted_decline_reason FROM camp_letters WHERE id = $1`,
      [letterId],
    );
    expect(letterRow?.encrypted_decline_reason.toString('utf8')).not.toContain(secretReason);

    const declinedQueue = await http().get(`/api/turnusy/${turnusId}/camp-letters?queue=declined`).set(readHeaders);
    expect(declinedQueue.status).toBe(200);
    expect(declinedQueue.body.letters).toHaveLength(1);
    expect(declinedQueue.body.letters[0]).toMatchObject({ id: letterId, declineReason: secretReason });

    // Read admin gets 403 on restore.
    const readRestore = await http().post(`/api/camp-letters/${letterId}/restore`).set(readHeaders).send();
    expect(readRestore.status).toBe(403);
    expect(readRestore.body).toMatchObject({ code: 'permission_denied' });

    // Write admin restores declined -> pending.
    const restored = await http().post(`/api/camp-letters/${letterId}/restore`).set(writeHeaders).send();
    expect(restored.status).toBe(201);
    expect(restored.body).toMatchObject({
      id: letterId,
      status: 'pending',
      declinedAt: null,
      declineReason: null,
    });

    // Verify full permission matrix on all admin endpoints.
    await expectPermission(['registrations', 'read'], organisationId, (headers) =>
      http().get(`/api/turnusy/${turnusId}/camp-letters`).set(headers),
    );
    await expectPermission(['registrations', 'read'], organisationId, (headers) =>
      http().post(`/api/camps/${campId}/camp-letters/test-sheet`).set(headers).send(),
    );
    await expectPermission(['registrations', 'write'], organisationId, (headers) =>
      http().post(`/api/camp-letters/${letterId}/decline`).set(headers).send({ reason: 'Test' }),
    );

    // Support access: read-only Platform operator can list letters, gets 403 support_read_only on read-level POST
    // routes (/print and /test-sheet) and 403 permission_denied on write-level decline/restore routes.
    const operator = (await createOperator(testApp)).headers;
    const asOperator = { ...operator, [ACCESS_HEADERS.organisation]: organisationId };
    await http().post('/api/support-access').set(ownerHeaders).send({ hours: 2 }).expect(201);
    await http().post('/api/support-access/enter').set(asOperator).expect(204);

    expect((await http().get(`/api/turnusy/${turnusId}/camp-letters`).set(asOperator)).status).toBe(200);

    const operatorPrint = await http()
      .post(`/api/turnusy/${turnusId}/camp-letters/print`)
      .set(asOperator)
      .send({ mode: 'front_only', markPrinted: true });
    expect(operatorPrint.status).toBe(403);
    expect(operatorPrint.body).toMatchObject({ code: 'support_read_only' });

    const operatorTestSheet = await http().post(`/api/camps/${campId}/camp-letters/test-sheet`).set(asOperator).send();
    expect(operatorTestSheet.status).toBe(403);
    expect(operatorTestSheet.body).toMatchObject({ code: 'support_read_only' });

    const operatorDecline = await http()
      .post(`/api/camp-letters/${letterId}/decline`)
      .set(asOperator)
      .send({ reason: 'Read-only test' });
    expect(operatorDecline.status).toBe(403);
    expect(operatorDecline.body).toMatchObject({ code: 'permission_denied' });
  });

  it('keeps PDF contents 1-to-1 with printed state even if a Participant is Cancelled before the PDF worker runs', async () => {
    const letterId = await createPortalLetter(http(), guardianHeaders, participant1Id, {
      targetDeliveryDate: '2027-07-05',
      recipientTitle: 'Dopis těsně před zrušením',
      body: 'Dopis byl označen jako vytištěný před zrušením účastníka.',
      senderName: 'Máma',
    });

    const printRes = await http()
      .post(`/api/turnusy/${turnusId}/camp-letters/print`)
      .set(readHeaders)
      .send({ mode: 'front_only', letterIds: [letterId], markPrinted: true });
    expect(printRes.status).toBe(201);
    const jobId = printRes.body.id as string;

    // Cancel Participant 1 BEFORE the background PDF worker drains.
    await http()
      .post(`/api/registrations/${registrationId}/participants/${participant1Id}/cancel`)
      .set(ownerHeaders)
      .send()
      .expect(200);

    await jobs().drain();

    const polled = await http().get(`/api/pdf-jobs/${jobId}`).set(readHeaders);
    expect(polled.status).toBe(200);
    expect(polled.body).toMatchObject({ id: jobId, status: 'ready' });
    expect(pdfs().rendered.at(-1) ?? '').toContain('Dopis těsně před zrušením');
  });

  it('lists Registered Participants with zero non-declined letters, records audit entries, enforces tenant isolation and cleans up on Erasure', async () => {
    // Participant 1 gets a pending letter; Participant 2 gets a declined letter (so still 0 non-declined letters!).
    await createPortalLetter(http(), guardianHeaders, participant1Id, {
      targetDeliveryDate: '2027-07-05',
      recipientTitle: 'Pro první dítě',
      body: 'Ahoj!',
      senderName: 'Máma',
    });
    const p2LetterId = await createPortalLetter(http(), guardianHeaders, participant2Id, {
      targetDeliveryDate: '2027-07-05',
      recipientTitle: 'Zamítnutý dopis pro druhé dítě',
      body: 'Nevhodný obsah.',
      senderName: 'Někdo',
    });
    await http().post(`/api/camp-letters/${p2LetterId}/decline`).set(writeHeaders).send({ reason: 'Důvod' });

    // Add Participant 3 (no letters at all) and Participant 4 (Cancelled -> excluded from zero_letters).
    const reg2 = await submitRegistration(app(), organisationId, campId, {
      turnusId,
      children: [CHILD_3, CHILD_4],
      answers: { guardianEmail: 'dalsi@example.com' },
    });
    const reg2Participants = await app()
      .get(UnitOfWork)
      .run(organisationId, () => app().get(RegistrationRepository).listParticipants(reg2.id));
    const participant3Id = (reg2Participants[0] as { id: string }).id;
    const participant4Id = (reg2Participants[1] as { id: string }).id;
    const cancelP4 = await http()
      .post(`/api/registrations/${reg2.id}/participants/${participant4Id}/cancel`)
      .set(ownerHeaders)
      .send();
    expect(cancelP4.status).toBe(200);

    const zeroRes = await http().get(`/api/turnusy/${turnusId}/camp-letters?queue=zero_letters`).set(readHeaders);
    expect(zeroRes.status).toBe(200);
    expect(zeroRes.body.counts.zeroLetters).toBe(2);
    expect(
      (zeroRes.body.zeroLettersParticipants as { participantId: string }[])
        .map(({ participantId }) => participantId)
        .sort(),
    ).toEqual([participant2Id, participant3Id].sort());

    // Print Participant 1's letter to produce camp_letter.print audit entry + encrypted PDF job.
    const printRes = await http()
      .post(`/api/turnusy/${turnusId}/camp-letters/print`)
      .set(readHeaders)
      .send({ mode: 'front_only', markPrinted: true });
    expect(printRes.status).toBe(201);
    const batchJobId = printRes.body.id as string;
    await jobs().drain();

    // Verify audit entries exist with zero encrypted plaintext leaked.
    const auditRows = await query<{
      action: string;
      target_type: string;
      target_id: string;
      changes: Record<string, unknown> | null;
      encrypted_fields: string[];
    }>(
      `SELECT action, target_type, target_id, changes, encrypted_fields
       FROM audit_entries
       WHERE organisation_id = $1 AND action IN ('camp_letter.print', 'camp_letter.decline')`,
      [organisationId],
    );
    expect(auditRows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          action: 'camp_letter.decline',
          target_type: 'participant',
          target_id: participant2Id,
          encrypted_fields: ['declineReason'],
        }),
        expect.objectContaining({
          action: 'camp_letter.print',
          target_type: 'turnus',
          target_id: turnusId,
        }),
      ]),
    );
    expect(JSON.stringify(auditRows)).not.toContain('Nevhodný obsah.');
    expect(JSON.stringify(auditRows)).not.toContain('Důvod');

    // Tenant isolation: Organisation B cannot list, print, test-sheet, decline, restore or poll Org A's PDF job.
    const orgB = await createOrganisation(app());
    const orgBAdmin = (await createAdmin(app(), { memberOf: [orgB], owner: true })).headers(orgB);

    await expectIsolated(() => http().get(`/api/turnusy/${turnusId}/camp-letters`).set(orgBAdmin));
    await expectIsolated(() =>
      http()
        .post(`/api/turnusy/${turnusId}/camp-letters/print`)
        .set(orgBAdmin)
        .send({ mode: 'front_only', markPrinted: false }),
    );
    await expectIsolated(() => http().post(`/api/camps/${campId}/camp-letters/test-sheet`).set(orgBAdmin).send());
    await expectIsolated(() => http().post(`/api/camp-letters/${p2LetterId}/restore`).set(orgBAdmin).send());
    await expectIsolated(() => http().get(`/api/pdf-jobs/${batchJobId}`).set(orgBAdmin));

    // Registration Erasure removes the Turnus batch PDF job + its encrypted storage object and scrubs participant audits.
    const [jobRow] = await query<{ file_id: string }>(`SELECT file_id FROM generated_pdf_jobs WHERE id = $1`, [
      batchJobId,
    ]);
    expect(jobRow?.file_id).toBeTruthy();

    const erased = await http().post(`/api/registrations/${registrationId}/erase`).set(ownerHeaders).send();
    expect(erased.status).toBe(204);
    await jobs().drain();

    expect(await query(`SELECT id FROM generated_pdf_jobs WHERE id = $1`, [batchJobId])).toEqual([]);
    expect(files().objects.has(`${organisationId}/${jobRow?.file_id ?? ''}`)).toBe(false);

    const scrubbedAudits = await query<{ changes: unknown; encrypted_fields: string[] }>(
      `SELECT changes, encrypted_fields FROM audit_entries WHERE target_id = $1 AND action = 'camp_letter.decline'`,
      [participant2Id],
    );
    expect(scrubbedAudits).toHaveLength(1);
    expect(scrubbedAudits[0]).toEqual({ changes: null, encrypted_fields: [] });
  });
});
