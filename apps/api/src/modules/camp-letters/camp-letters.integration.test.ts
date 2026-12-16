import { beforeEach, describe, expect, it } from 'vitest';

import { ACCESS_HEADERS } from '@repo/schema/shared';

import { UnitOfWork } from '../../core/database/unit-of-work.ts';
import { RegistrationRepository } from '../../repositories/registrations/registration/registration.repository.ts';
import {
  createAdmin,
  createCamp,
  createGuardianSession,
  createOrganisation,
  organisationHost,
  submitRegistration,
  type RequestHeaders,
} from '../../testing/fixtures.ts';
import { BASELINE_JPEG, RGBA_PNG } from '../../testing/images.ts';
import { withClient } from '../../testing/services/postgres.ts';
import { useTestApp } from '../../testing/test-app.ts';
import { CampService } from '../camps/camp/services/camp.service.ts';
import { SHARE_WRITER_COOKIE } from './camp-letter-crypto.ts';

const GUARDIAN_1_EMAIL = 'jana.testovaci@example.com';
const GUARDIAN_2_EMAIL = 'petr.testovaci@example.com';
const ACCESS_EMAIL = 'babicka.pristup@example.com';

const LETTER_BODY = {
  targetDeliveryDate: '2027-07-05',
  recipientTitle: 'Milá Emičko',
  body: 'Moc na tebe myslíme, užij si tábor!\nPusu posílá celá rodina.',
  senderName: 'Máma a táta',
};

/**
 * Extract the `__Host-camp_letter_writer=<value>` cookie pair from Supertest's `set-cookie` header.
 * @param setCookie the `set-cookie` response header
 */
function writerCookieOf(setCookie: string | string[] | undefined): string {
  const cookies = Array.isArray(setCookie) ? setCookie : setCookie === undefined ? [] : [setCookie];
  const matched = cookies.find((cookie) => cookie.startsWith(`${SHARE_WRITER_COOKIE}=`));

  if (matched === undefined) {
    throw new Error('Expected share writer cookie to be set');
  }

  return matched.split(';')[0] ?? matched;
}

describe('camp letters (portal and share links)', () => {
  const { app, http, clock, database, files, jobs, expectIsolated } = useTestApp();

  let organisationId: string;
  let host: string;
  let campId: string;
  let registrationId: string;
  let participantId: string;
  let guardian1: RequestHeaders;
  let guardian2: RequestHeaders;
  let accessSession: RequestHeaders;
  let ownerHeaders: RequestHeaders;
  let baselineObjects: number;

  const query = <T>(sql: string, values: unknown[] = []) =>
    withClient(database().ownerUrl, async (client) => (await client.query(sql, values)).rows as T[]);

  const publicHeaders = (cookie?: string): RequestHeaders => ({
    Host: host,
    [ACCESS_HEADERS.csrf]: '1',
    ...(cookie === undefined ? {} : { Cookie: cookie }),
  });

  const setCampSettings = async (patch: { campLetters?: boolean; campLettersShareLinksEnabled?: boolean }) => {
    await app()
      .get(UnitOfWork)
      .run(organisationId, async () => {
        await app()
          .get(CampService)
          .update({ kind: 'system' }, campId, {
            ...(patch.campLetters === undefined ? {} : { modules: { campLetters: patch.campLetters } }),
            ...(patch.campLettersShareLinksEnabled === undefined
              ? {}
              : { campLettersShareLinksEnabled: patch.campLettersShareLinksEnabled }),
          });
      });
  };

  beforeEach(async () => {
    // Turnus runs 2027-07-04..2027-07-17; window opens 2027-06-20 00:00 Prague.
    clock().set(new Date('2027-07-04T08:00:00Z'));

    organisationId = await createOrganisation(app(), { accentColour: '#2b8a4e' });
    host = await organisationHost(app(), organisationId);
    campId = await createCamp(app(), organisationId, 'Letní tábor Pokusník', 'letni-pokusnik');
    await setCampSettings({ campLetters: true, campLettersShareLinksEnabled: true });

    const submitted = await submitRegistration(app(), organisationId, campId, { secondGuardian: true });
    registrationId = submitted.id;

    const participants = await app()
      .get(UnitOfWork)
      .run(organisationId, async () => {
        const repo = app().get(RegistrationRepository);
        await repo.addAccessEmail(registrationId, ACCESS_EMAIL);

        return repo.listParticipants(registrationId);
      });

    participantId = (participants[0] as { id: string }).id;
    guardian1 = (await createGuardianSession(app(), organisationId, GUARDIAN_1_EMAIL)).headers;
    guardian2 = (await createGuardianSession(app(), organisationId, GUARDIAN_2_EMAIL)).headers;
    accessSession = (await createGuardianSession(app(), organisationId, ACCESS_EMAIL)).headers;
    ownerHeaders = (await createAdmin(app(), { memberOf: [organisationId], owner: true })).headers(organisationId);
    // Drain registration setup jobs (e.g. Přihláška PDF) so file storage counts reflect only this test's photos.
    await jobs().drain();
    baselineObjects = files().objects.size;
  });

  it('enforces the Europe/Prague writing window (startDate - 14d .. endDate), module switch and Cancelled status', async () => {
    // 2027-06-19 23:59:59 Prague (UTC+2) -> before window opens.
    clock().set(new Date('2027-06-19T21:59:59Z'));
    const beforeOpen = await http()
      .post(`/api/portal/participants/${participantId}/camp-letters`)
      .set(guardian1)
      .send(LETTER_BODY);
    expect(beforeOpen.status).toBe(403);
    expect(beforeOpen.body).toMatchObject({ code: 'camp_letters_closed' });

    // 2027-06-20 00:00:00 Prague -> window opens!
    clock().set(new Date('2027-06-19T22:00:00Z'));
    const onOpen = await http()
      .post(`/api/portal/participants/${participantId}/camp-letters`)
      .set(guardian1)
      .send(LETTER_BODY);
    expect(onOpen.status).toBe(201);

    // Date outside Turnus dates or in the past -> 400 camp_letter_date_invalid.
    const outsideDate = await http()
      .post(`/api/portal/participants/${participantId}/camp-letters`)
      .set(guardian1)
      .send({ ...LETTER_BODY, targetDeliveryDate: '2027-07-18' });
    expect(outsideDate.status).toBe(400);
    expect(outsideDate.body).toMatchObject({ code: 'camp_letter_date_invalid' });

    // 2027-07-18 00:00:00 Prague -> window closed (re-sign in since guardian sessions expire after 7 days).
    clock().set(new Date('2027-07-17T22:00:00Z'));
    const lateGuardian1 = (await createGuardianSession(app(), organisationId, GUARDIAN_1_EMAIL)).headers;
    const afterClose = await http()
      .post(`/api/portal/participants/${participantId}/camp-letters`)
      .set(lateGuardian1)
      .send({ ...LETTER_BODY, targetDeliveryDate: '2027-07-17' });
    expect(afterClose.status).toBe(403);
    expect(afterClose.body).toMatchObject({ code: 'camp_letters_closed' });

    // Module off -> 403 camp_letters_disabled.
    clock().set(new Date('2027-07-04T08:00:00Z'));
    const openGuardian1 = (await createGuardianSession(app(), organisationId, GUARDIAN_1_EMAIL)).headers;
    await setCampSettings({ campLetters: false });
    const moduleOff = await http()
      .post(`/api/portal/participants/${participantId}/camp-letters`)
      .set(openGuardian1)
      .send({ ...LETTER_BODY, targetDeliveryDate: '2027-07-06' });
    expect(moduleOff.status).toBe(403);
    expect(moduleOff.body).toMatchObject({ code: 'camp_letters_disabled' });

    // Cancelled Participant -> 403 camp_letters_closed.
    await setCampSettings({ campLetters: true });
    await app()
      .get(UnitOfWork)
      .run(organisationId, () => app().get(RegistrationRepository).cancelParticipants([participantId]));
    const cancelled = await http()
      .post(`/api/portal/participants/${participantId}/camp-letters`)
      .set(openGuardian1)
      .send({ ...LETTER_BODY, targetDeliveryDate: '2027-07-06' });
    expect(cancelled.status).toBe(403);
    expect(cancelled.body).toMatchObject({ code: 'camp_letters_closed' });
  });

  it('enforces the global daily limit across all writers; deleting frees the slot while declining keeps it consumed', async () => {
    // Guardian 1 books 2027-07-05.
    const created = await http()
      .post(`/api/portal/participants/${participantId}/camp-letters`)
      .set(guardian1)
      .send(LETTER_BODY);
    expect(created.status).toBe(201);
    const letterId = created.body.id as string;

    // Upload a photo to verify deletion cleans up storage.
    const withPhoto = await http()
      .post(`/api/portal/camp-letters/${letterId}/photo`)
      .set(guardian1)
      .attach('file', BASELINE_JPEG, 'dopis.jpg');
    expect(withPhoto.status).toBe(200);
    expect(withPhoto.body.photo).toEqual({
      url: expect.stringMatching(/^\/api\/downloads\//),
      expiresAt: expect.any(String),
    });
    expect(files().objects.size).toBe(baselineObjects + 1);

    // Guardian 2, access email and a share link are all blocked on 2027-07-05 with 409 camp_letter_daily_limit.
    const g2Blocked = await http()
      .post(`/api/portal/participants/${participantId}/camp-letters`)
      .set(guardian2)
      .send(LETTER_BODY);
    expect(g2Blocked.status).toBe(409);
    expect(g2Blocked.body).toMatchObject({ code: 'camp_letter_daily_limit' });

    const accessBlocked = await http()
      .post(`/api/portal/participants/${participantId}/camp-letters`)
      .set(accessSession)
      .send(LETTER_BODY);
    expect(accessBlocked.status).toBe(409);
    expect(accessBlocked.body).toMatchObject({ code: 'camp_letter_daily_limit' });

    const shareLink = await http()
      .post(`/api/portal/participants/${participantId}/letter-share-links`)
      .set(guardian1)
      .send();
    expect(shareLink.status).toBe(201);
    const shareToken = shareLink.body.token as string;

    const relativeBlocked = await http()
      .post(`/api/public-camp-letters/${shareToken}/letters`)
      .set(publicHeaders())
      .send({ ...LETTER_BODY, writerEmail: 'deda@example.com' });
    expect(relativeBlocked.status).toBe(409);
    expect(relativeBlocked.body).toMatchObject({ code: 'camp_letter_daily_limit' });

    // Deleting the pending letter removes its stored photo and frees the 2027-07-05 slot.
    const deleted = await http().delete(`/api/portal/camp-letters/${letterId}`).set(guardian1);
    expect(deleted.status).toBe(204);
    await jobs().drain();
    expect(files().objects.size).toBe(baselineObjects);

    // Guardian 2 can now book 2027-07-05.
    const g2Created = await http()
      .post(`/api/portal/participants/${participantId}/camp-letters`)
      .set(guardian2)
      .send(LETTER_BODY);
    expect(g2Created.status).toBe(201);

    // Mark Guardian 2's letter declined directly (simulating admin moderation); the slot stays consumed!
    await query(`UPDATE camp_letters SET status = 'declined', declined_at = now() WHERE id = $1`, [g2Created.body.id]);

    const afterDecline = await http()
      .post(`/api/portal/participants/${participantId}/camp-letters`)
      .set(guardian1)
      .send(LETTER_BODY);
    expect(afterDecline.status).toBe(409);
    expect(afterDecline.body).toMatchObject({ code: 'camp_letter_daily_limit' });
  });

  it('isolates Guardian 1 from Guardian 2, blocks share-link email spoofing, and locks printed/declined letters with 409', async () => {
    // Guardian 1 writes a private letter on 2027-07-05.
    const g1Created = await http()
      .post(`/api/portal/participants/${participantId}/camp-letters`)
      .set(guardian1)
      .send({ ...LETTER_BODY, body: 'Tajný text od maminky' });
    expect(g1Created.status).toBe(201);
    const g1LetterId = g1Created.body.id as string;

    // Guardian 2 sees takenDates=['2027-07-05'] but NEVER Guardian 1's text, and cannot edit/delete it.
    const g2Portal = await http().get(`/api/portal/registrations/${registrationId}/camp-letters`).set(guardian2);
    expect(g2Portal.status).toBe(200);
    expect(g2Portal.body.participants[0]).toMatchObject({
      takenDates: ['2027-07-05'],
      ownLetters: [],
    });
    expect(JSON.stringify(g2Portal.body)).not.toContain('Tajný text od maminky');

    expect((await http().put(`/api/portal/camp-letters/${g1LetterId}`).set(guardian2).send(LETTER_BODY)).status).toBe(
      404,
    );
    expect((await http().delete(`/api/portal/camp-letters/${g1LetterId}`).set(guardian2)).status).toBe(404);

    // Create a share link. Relative A visits /posta/:token and types Guardian 1's email!
    const shareLink = await http()
      .post(`/api/portal/participants/${participantId}/letter-share-links`)
      .set(guardian1)
      .send();
    const token = shareLink.body.token as string;

    const relAGet = await http().get(`/api/public-camp-letters/${token}`).set(publicHeaders());
    expect(relAGet.status).toBe(200);
    const relACookie = writerCookieOf(relAGet.headers['set-cookie']);

    // Relative A writes on 2027-07-06 spoofing Guardian 1's email.
    const relACreated = await http()
      .post(`/api/public-camp-letters/${token}/letters`)
      .set(publicHeaders(relACookie))
      .send({
        targetDeliveryDate: '2027-07-06',
        recipientTitle: 'Ahoj od babičky',
        body: 'Soukromý dopis přes sdílený odkaz',
        senderName: 'Babička',
        writerEmail: GUARDIAN_1_EMAIL,
      });
    expect(relACreated.status).toBe(201);
    const relALetterId = relACreated.body.id as string;

    // Relative A CANNOT read, edit, or delete Guardian 1's letter despite typing Guardian 1's email.
    const relAAfter = await http().get(`/api/public-camp-letters/${token}`).set(publicHeaders(relACookie));
    expect(relAAfter.body.ownLetters.map((l: { id: string }) => l.id)).toEqual([relALetterId]);
    expect(JSON.stringify(relAAfter.body)).not.toContain('Tajný text od maminky');

    expect(
      (
        await http()
          .put(`/api/public-camp-letters/${token}/letters/${g1LetterId}`)
          .set(publicHeaders(relACookie))
          .send({ ...LETTER_BODY, writerEmail: GUARDIAN_1_EMAIL })
      ).status,
    ).toBe(404);
    expect(
      (await http().delete(`/api/public-camp-letters/${token}/letters/${g1LetterId}`).set(publicHeaders(relACookie)))
        .status,
    ).toBe(404);

    // Relative B (different browser / different cookie) using the SAME share link cannot read/edit/delete Relative A's letter!
    const relBGet = await http().get(`/api/public-camp-letters/${token}`).set(publicHeaders());
    const relBCookie = writerCookieOf(relBGet.headers['set-cookie']);
    expect(relBGet.body.ownLetters).toEqual([]);
    expect(relBGet.body.takenDates).toEqual(['2027-07-05', '2027-07-06']);
    expect(
      (await http().delete(`/api/public-camp-letters/${token}/letters/${relALetterId}`).set(publicHeaders(relBCookie)))
        .status,
    ).toBe(404);

    // Guardian 1's portal view keeps ownLetters strictly to Guardian 1's portal letters (never mixing the spoofed
    // share-link letter into ownLetters) and exposes only anonymous metadata in shareLinkPendingLetters.
    const g1Portal = await http().get(`/api/portal/registrations/${registrationId}/camp-letters`).set(guardian1);
    expect(g1Portal.body.participants[0].ownLetters.map((l: { id: string }) => l.id)).toEqual([g1LetterId]);
    expect(g1Portal.body.participants[0].shareLinkPendingLetters).toEqual([
      {
        id: relALetterId,
        participantId,
        shareLinkId: shareLink.body.id,
        targetDeliveryDate: '2027-07-06',
        status: 'pending',
        createdAt: expect.any(String),
      },
    ]);
    expect(JSON.stringify(g1Portal.body)).not.toContain('Soukromý dopis přes sdílený odkaz');

    // Once printed or declined, editing and deleting return 409 camp_letter_locked.
    await query(`UPDATE camp_letters SET status = 'printed', printed_at = now() WHERE id = $1`, [g1LetterId]);
    const editPrinted = await http().put(`/api/portal/camp-letters/${g1LetterId}`).set(guardian1).send(LETTER_BODY);
    expect(editPrinted.status).toBe(409);
    expect(editPrinted.body).toMatchObject({ code: 'camp_letter_locked' });

    const deletePrinted = await http().delete(`/api/portal/camp-letters/${g1LetterId}`).set(guardian1);
    expect(deletePrinted.status).toBe(409);
    expect(deletePrinted.body).toMatchObject({ code: 'camp_letter_locked' });

    await query(`UPDATE camp_letters SET status = 'declined', declined_at = now() WHERE id = $1`, [relALetterId]);
    const deleteDeclined = await http()
      .delete(`/api/public-camp-letters/${token}/letters/${relALetterId}`)
      .set(publicHeaders(relACookie));
    expect(deleteDeclined.status).toBe(409);
    expect(deleteDeclined.body).toMatchObject({ code: 'camp_letter_locked' });
  });

  it('gives Guardians priority over leaked share links: revoking deletes pending letters and 1-click cancel frees slots', async () => {
    // access_email cannot create or manage share links.
    const accessCreate = await http()
      .post(`/api/portal/participants/${participantId}/letter-share-links`)
      .set(accessSession)
      .send();
    expect(accessCreate.status).toBe(403);
    expect(accessCreate.body).toMatchObject({ code: 'camp_letter_guardian_only' });

    const createdLink = await http()
      .post(`/api/portal/participants/${participantId}/letter-share-links`)
      .set(guardian1)
      .send();
    const shareLinkId = createdLink.body.id as string;
    const token = createdLink.body.token as string;

    // Relative creates two pending letters (day 1 with photo, day 2 with photo) and one printed letter (day 3).
    const letter1 = await http()
      .post(`/api/public-camp-letters/${token}/letters`)
      .set(publicHeaders())
      .send({ ...LETTER_BODY, targetDeliveryDate: '2027-07-05', writerEmail: 'teta@example.com' });
    const cookie = writerCookieOf(letter1.headers['set-cookie']);
    await http()
      .post(`/api/public-camp-letters/${token}/letters/${letter1.body.id}/photo`)
      .set(publicHeaders(cookie))
      .attach('file', RGBA_PNG, 'fotka1.png');

    const letter2 = await http()
      .post(`/api/public-camp-letters/${token}/letters`)
      .set(publicHeaders(cookie))
      .send({ ...LETTER_BODY, targetDeliveryDate: '2027-07-06', writerEmail: 'teta@example.com' });
    await http()
      .post(`/api/public-camp-letters/${token}/letters/${letter2.body.id}/photo`)
      .set(publicHeaders(cookie))
      .attach('file', BASELINE_JPEG, 'fotka2.jpg');

    const letter3 = await http()
      .post(`/api/public-camp-letters/${token}/letters`)
      .set(publicHeaders(cookie))
      .send({ ...LETTER_BODY, targetDeliveryDate: '2027-07-07', writerEmail: 'teta@example.com' });
    await query(`UPDATE camp_letters SET status = 'printed', printed_at = now() WHERE id = $1`, [letter3.body.id]);

    expect(files().objects.size).toBe(baselineObjects + 2);

    // 1-click Guardian cancel of letter 1 frees 2027-07-05 and deletes its photo.
    const cancelOne = await http()
      .delete(`/api/portal/participants/${participantId}/share-link-letters/${letter1.body.id}`)
      .set(guardian1);
    expect(cancelOne.status).toBe(204);
    await jobs().drain();
    expect(files().objects.size).toBe(baselineObjects + 1);

    const guardianTookSlot1 = await http()
      .post(`/api/portal/participants/${participantId}/camp-letters`)
      .set(guardian1)
      .send({ ...LETTER_BODY, targetDeliveryDate: '2027-07-05' });
    expect(guardianTookSlot1.status).toBe(201);

    // Revoking the share link deletes remaining pending letter2 (and its photo), frees 2027-07-06,
    // and keeps printed letter3 intact.
    const revoked = await http()
      .delete(`/api/portal/participants/${participantId}/letter-share-links/${shareLinkId}`)
      .set(guardian1);
    expect(revoked.status).toBe(200);
    expect(revoked.body).toEqual({ deletedPendingLetters: 1 });
    await jobs().drain();
    expect(files().objects.size).toBe(baselineObjects);

    // Guardian can now book 2027-07-06.
    const guardianTookSlot2 = await http()
      .post(`/api/portal/participants/${participantId}/camp-letters`)
      .set(guardian1)
      .send({ ...LETTER_BODY, targetDeliveryDate: '2027-07-06' });
    expect(guardianTookSlot2.status).toBe(201);

    // Printed letter3 remains in DB; revoked share link now returns 410.
    const remaining = await query<{ id: string }>(`SELECT id FROM camp_letters WHERE id = $1`, [letter3.body.id]);
    expect(remaining).toHaveLength(1);

    const afterRevoke = await http().get(`/api/public-camp-letters/${token}`).set(publicHeaders());
    expect(afterRevoke.status).toBe(410);
    expect(afterRevoke.body).toMatchObject({ code: 'camp_letter_share_link_closed' });
  });

  it('exposes zero sensitive Registration data on share links and closes them after Turnus.endDate or when disabled', async () => {
    const createdLink = await http()
      .post(`/api/portal/participants/${participantId}/letter-share-links`)
      .set(guardian1)
      .send();
    const token = createdLink.body.token as string;

    const view = await http().get(`/api/public-camp-letters/${token}`).set(publicHeaders());
    expect(view.status).toBe(200);
    expect(Object.keys(view.body).sort()).toEqual([
      'camp',
      'dailyLimit',
      'ownLetters',
      'participant',
      'takenDates',
      'turnus',
    ]);
    expect(view.body.participant).toEqual({ firstName: 'Ema' });
    expect(JSON.stringify(view.body)).not.toContain('Testovací');
    expect(JSON.stringify(view.body)).not.toContain(GUARDIAN_1_EMAIL);
    expect(JSON.stringify(view.body)).not.toContain('6500');

    // Disabled campLettersShareLinksEnabled -> 410.
    await setCampSettings({ campLettersShareLinksEnabled: false });
    const disabled = await http().get(`/api/public-camp-letters/${token}`).set(publicHeaders());
    expect(disabled.status).toBe(410);
    expect(disabled.body).toMatchObject({ code: 'camp_letter_share_link_closed' });

    // Re-enable, then advance past Turnus.endDate -> 410.
    await setCampSettings({ campLettersShareLinksEnabled: true });
    clock().set(new Date('2027-07-17T22:00:00Z'));
    const expired = await http().get(`/api/public-camp-letters/${token}`).set(publicHeaders());
    expect(expired.status).toBe(410);
    expect(expired.body).toMatchObject({ code: 'camp_letter_share_link_closed' });
  });

  it('encrypts letter payloads and photos at rest, audits without leaking emails/text, scrubs everything on Erasure, and enforces tenant isolation', async () => {
    const shareLink = await http()
      .post(`/api/portal/participants/${participantId}/letter-share-links`)
      .set(guardian1)
      .send();
    const shareLinkId = shareLink.body.id as string;
    const token = shareLink.body.token as string;

    const secretText = 'Velmi tajná zpráva pro Emičku 98765';
    const relativeLetter = await http().post(`/api/public-camp-letters/${token}/letters`).set(publicHeaders()).send({
      targetDeliveryDate: '2027-07-08',
      recipientTitle: 'Milá Emo',
      body: secretText,
      senderName: 'Děda Karel',
      writerEmail: 'deda.karel@example.com',
    });
    expect(relativeLetter.status).toBe(201);
    const cookie = writerCookieOf(relativeLetter.headers['set-cookie']);

    await http()
      .post(`/api/public-camp-letters/${token}/letters/${relativeLetter.body.id}/photo`)
      .set(publicHeaders(cookie))
      .attach('file', RGBA_PNG, 'babicka.png');

    // 1. Encryption at rest: raw DB payload and raw FileStorage object contain no plaintext.
    const [rawLetter] = await query<{ encrypted_payload: Buffer; photo_file_id: string }>(
      `SELECT encrypted_payload, photo_file_id FROM camp_letters WHERE id = $1`,
      [relativeLetter.body.id],
    );
    expect(rawLetter?.encrypted_payload.toString('utf8')).not.toContain(secretText);
    expect(rawLetter?.encrypted_payload.toString('utf8')).not.toContain('Milá Emo');
    expect(rawLetter?.encrypted_payload.toString('utf8')).not.toContain('Děda Karel');

    expect(files().objects.size).toBe(baselineObjects + 1);
    const storedBytes = files().objects.get(`${organisationId}/${rawLetter?.photo_file_id}`);
    expect(storedBytes).toBeDefined();
    expect(storedBytes?.equals(RGBA_PNG)).toBe(false);

    // 2. Audit entries: share_link actor kind + targetType='participant' + zero writer_email or text leaked.
    const auditBefore = await query<{
      actor_kind: string;
      actor_identity: string | null;
      action: string;
      target_type: string;
      target_id: string;
      changes: Record<string, unknown> | null;
      encrypted_fields: string[];
    }>(
      `SELECT actor_kind, actor_identity, action, target_type, target_id, changes, encrypted_fields
       FROM audit_entries
       WHERE target_id = $1 AND action LIKE 'camp_letter%'
       ORDER BY occurred_at, id`,
      [participantId],
    );
    expect(
      auditBefore.map((row) => ({ action: row.action, actorKind: row.actor_kind, targetType: row.target_type })),
    ).toEqual([
      { action: 'camp_letter_share_link.create', actorKind: 'guardian', targetType: 'participant' },
      { action: 'camp_letter.create', actorKind: 'share_link', targetType: 'participant' },
      { action: 'camp_letter.photo_upload', actorKind: 'share_link', targetType: 'participant' },
    ]);
    expect(auditBefore[1]?.actor_identity).toBe(shareLinkId);
    expect(auditBefore[1]?.encrypted_fields).toEqual(['payload']);
    expect(JSON.stringify(auditBefore)).not.toContain('deda.karel@example.com');
    expect(JSON.stringify(auditBefore)).not.toContain(secretText);

    // 3. Tenant isolation: Organisation B cannot reach Organisation A's letters or share link token.
    const orgB = await createOrganisation(app());
    const orgBHost = await organisationHost(app(), orgB);
    const orgBGuardian = (await createGuardianSession(app(), orgB, GUARDIAN_1_EMAIL)).headers;

    await expectIsolated(async () => {
      const r1 = await http().get(`/api/portal/registrations/${registrationId}/camp-letters`).set(orgBGuardian);
      expect(r1.status).toBe(404);
      const r2 = await http()
        .get(`/api/public-camp-letters/${token}`)
        .set({ Host: orgBHost, [ACCESS_HEADERS.csrf]: '1' });
      expect(r2.status).toBe(404);
      return r1;
    });

    // 4. Erasure deletes letters, photos, share links, and scrubs all camp_letter* audit entries.
    const erased = await http().post(`/api/registrations/${registrationId}/erase`).set(ownerHeaders).send();
    expect(erased.status).toBe(204);
    await jobs().drain();

    expect(await query(`SELECT id FROM camp_letters WHERE participant_id = $1`, [participantId])).toEqual([]);
    expect(await query(`SELECT id FROM camp_letter_share_links WHERE participant_id = $1`, [participantId])).toEqual(
      [],
    );
    expect(files().objects.size).toBe(0);

    const auditAfter = await query<{
      actor_kind: string;
      actor_identity: string | null;
      ip_address: string | null;
      changes: Record<string, unknown> | null;
      encrypted_fields: string[];
    }>(
      `SELECT actor_kind, actor_identity, ip_address, changes, encrypted_fields
       FROM audit_entries
       WHERE target_id = $1 AND action LIKE 'camp_letter%'`,
      [participantId],
    );
    expect(auditAfter.length).toBeGreaterThanOrEqual(3);

    for (const row of auditAfter) {
      expect(row.actor_identity).toBeNull();
      expect(row.ip_address).toBeNull();
      expect(row.changes).toBeNull();
      expect(row.encrypted_fields).toEqual([]);
    }
  });

  it('allows editing a share-link letter without re-sending writerEmail and clears pending letters + photos on Turnus move', async () => {
    const shareLink = await http()
      .post(`/api/portal/participants/${participantId}/letter-share-links`)
      .set(guardian1)
      .send();
    const token = shareLink.body.token as string;

    const created = await http()
      .post(`/api/public-camp-letters/${token}/letters`)
      .set(publicHeaders())
      .send({ ...LETTER_BODY, targetDeliveryDate: '2027-07-05', writerEmail: 'babicka@example.com' });
    expect(created.status).toBe(201);
    const cookie = writerCookieOf(created.headers['set-cookie']);

    // Edit without re-sending writerEmail: body updates and original writer_email stays recorded.
    const edited = await http()
      .put(`/api/public-camp-letters/${token}/letters/${created.body.id}`)
      .set(publicHeaders(cookie))
      .send({
        targetDeliveryDate: '2027-07-06',
        recipientTitle: 'Milá Emo',
        body: 'Upravený text od babičky.',
        senderName: 'Babička',
      });
    expect(edited.status).toBe(200);
    expect(edited.body).toMatchObject({ targetDeliveryDate: '2027-07-06', body: 'Upravený text od babičky.' });
    expect(
      await query<{ writer_email: string }>(`SELECT writer_email FROM camp_letters WHERE id = $1`, [created.body.id]),
    ).toEqual([{ writer_email: 'babicka@example.com' }]);

    // Attach a photo to the pending letter, and create a printed letter on another day.
    await http()
      .post(`/api/public-camp-letters/${token}/letters/${created.body.id}/photo`)
      .set(publicHeaders(cookie))
      .attach('file', BASELINE_JPEG, 'dopis.jpg');
    expect(files().objects.size).toBe(baselineObjects + 1);

    const printed = await http()
      .post(`/api/portal/participants/${participantId}/camp-letters`)
      .set(guardian1)
      .send({ ...LETTER_BODY, targetDeliveryDate: '2027-07-07' });
    await query(`UPDATE camp_letters SET status = 'printed', printed_at = now() WHERE id = $1`, [printed.body.id]);

    // Move the Registration to a second Turnus of the same Camp: pending letter + photo go away, printed stays.
    const secondTurnus = await http().post(`/api/camps/${campId}/turnusy`).set(ownerHeaders).send({
      name: '2. turnus',
      startDate: '2027-07-18',
      endDate: '2027-07-31',
      place: 'Jizerské hory',
      capacity: 40,
      minAge: 6,
      maxAge: 15,
      websiteUrl: null,
      opensAt: '2027-01-01T00:00',
      closesAt: null,
      closedManually: false,
      basePrice: 6500,
      earlyBirdPrice: null,
      earlyBirdLastDay: null,
      deposit: 2000,
      depositDueDays: 14,
      balanceDueDate: '2027-06-15',
    });
    expect(secondTurnus.status).toBe(201);

    const moved = await http()
      .post(`/api/registrations/${registrationId}/move`)
      .set(ownerHeaders)
      .send({ turnusId: secondTurnus.body.id });
    expect(moved.status).toBe(201);
    await jobs().drain();

    expect(await query<{ id: string }>(`SELECT id FROM camp_letters WHERE id = $1`, [created.body.id])).toEqual([]);
    expect(await query<{ id: string }>(`SELECT id FROM camp_letters WHERE id = $1`, [printed.body.id])).toHaveLength(1);
    expect(files().objects.size).toBe(baselineObjects);
  });
});

describe('camp letters configurable daily limit', () => {
  const { app, http, clock } = useTestApp({
    env: { CAMP_LETTERS_DAILY_LIMIT_PER_PARTICIPANT: '2' },
  });

  it('honours CAMP_LETTERS_DAILY_LIMIT_PER_PARTICIPANT from environment config', async () => {
    clock().set(new Date('2027-07-04T08:00:00Z'));

    const organisationId = await createOrganisation(app());
    const campId = await createCamp(app(), organisationId, 'Tábor Limit', 'tabor-limit');
    await app()
      .get(UnitOfWork)
      .run(organisationId, () =>
        app()
          .get(CampService)
          .update({ kind: 'system' }, campId, { modules: { campLetters: true } }),
      );

    const submitted = await submitRegistration(app(), organisationId, campId, { secondGuardian: true });
    const [participant] = await app()
      .get(UnitOfWork)
      .run(organisationId, () => app().get(RegistrationRepository).listParticipants(submitted.id));
    const participantId = (participant as { id: string }).id;
    const g1 = (await createGuardianSession(app(), organisationId, GUARDIAN_1_EMAIL)).headers;
    const g2 = (await createGuardianSession(app(), organisationId, GUARDIAN_2_EMAIL)).headers;

    expect(
      (await http().post(`/api/portal/participants/${participantId}/camp-letters`).set(g1).send(LETTER_BODY)).status,
    ).toBe(201);
    expect(
      (await http().post(`/api/portal/participants/${participantId}/camp-letters`).set(g2).send(LETTER_BODY)).status,
    ).toBe(201);
    const third = await http().post(`/api/portal/participants/${participantId}/camp-letters`).set(g1).send(LETTER_BODY);
    expect(third.status).toBe(409);
    expect(third.body).toMatchObject({ code: 'camp_letter_daily_limit' });
  });
});
