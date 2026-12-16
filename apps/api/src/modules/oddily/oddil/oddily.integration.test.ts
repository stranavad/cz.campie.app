import { beforeEach, describe, expect, it } from 'vitest';

import type { Permissions } from '@repo/schema/admins';
import type { OddilBoard } from '@repo/schema/oddily';

import {
  createAdmin,
  createCamp,
  createGuardianSession,
  createOrganisation,
  OPEN_TURNUS,
  submitRegistration,
  type RequestHeaders,
} from '../../../testing/fixtures.ts';
import { withClient } from '../../../testing/services/postgres.ts';
import { useTestApp } from '../../../testing/test-app.ts';

const PHOTO_ITEM = '0190a2b4-0000-7000-8000-0000000000aa';
const RULES_ITEM = '0190a2b4-0000-7000-8000-0000000000bb';

const ODDILY_READ_ONLY: Permissions = {
  registrations: 'none',
  campSettings: 'none',
  health: 'none',
  oddily: 'read',
  vedouci: 'none',
};

describe('oddily', () => {
  const { app, http, clock, database, jobs, expectIsolated, expectPermission } = useTestApp();

  let organisationId: string;
  let campId: string;
  let turnusId: string;
  let owner: RequestHeaders;
  let oddilyReader: RequestHeaders;
  let regAId: string;
  let regBId: string;
  let regCId: string;
  let participantA: string;
  let participantB: string;
  let participantC: string;

  const query = <T>(sql: string, values: unknown[] = []) =>
    withClient(database().ownerUrl, async (client) => (await client.query(sql, values)).rows as T[]);

  beforeEach(async () => {
    clock().set(new Date('2027-04-10T10:00:00Z'));
    organisationId = await createOrganisation(app());
    campId = await createCamp(app(), organisationId, 'Letní tábor', 'letni-tabor');
    owner = (await createAdmin(app(), { memberOf: [organisationId], owner: true })).headers(organisationId);
    oddilyReader = (await createAdmin(app(), { memberOf: [organisationId], permissions: ODDILY_READ_ONLY })).headers(
      organisationId,
    );

    // Enable oddily + consents + healthRecord and publish a form with gender, campFriend and healthNote.
    await http()
      .patch(`/api/camps/${campId}`)
      .set(owner)
      .send({ modules: { oddily: true, consents: true, healthRecord: true } })
      .expect(200);

    const form = (await http().get(`/api/camps/${campId}/registration-form`).set(owner)).body as {
      draft: { standard: { key: string; state: string }[]; custom: unknown[] };
      maxParticipants: number;
      declarations: { id: string; text: string; mandatory: boolean; url: string | null; file: { id: string } | null }[];
    };
    await http()
      .put(`/api/camps/${campId}/registration-form/draft`)
      .set(owner)
      .send({
        definition: {
          ...form.draft,
          standard: form.draft.standard.map((field) =>
            field.key === 'gender' || field.key === 'campFriend' || field.key === 'healthNote'
              ? { key: field.key, state: 'optional' }
              : field,
          ),
        },
        maxParticipants: form.maxParticipants,
        declarations: [],
      })
      .expect(200);
    await http().post(`/api/camps/${campId}/registration-form/versions`).set(owner).expect(201);

    const turnusResponse = await http()
      .post(`/api/camps/${campId}/turnusy`)
      .set(owner)
      .send({ ...OPEN_TURNUS, startDate: '2027-07-04', endDate: '2027-07-17' })
      .expect(201);
    turnusId = (turnusResponse.body as { id: string }).id;

    ({ id: regAId } = await submitRegistration(app(), organisationId, campId, {
      turnusId,
      children: [
        {
          firstName: 'Adam',
          lastName: 'Novák',
          birthDate: '2017-07-04',
          gender: 'boy',
          campFriend: 'Bára Svobodová',
          healthNote: 'Silná alergie na arašídy - EpiPen',
        },
      ],
    }));
    ({ id: regBId } = await submitRegistration(app(), organisationId, campId, {
      turnusId,
      children: [
        {
          firstName: 'Bára',
          lastName: 'Svobodová',
          birthDate: '2017-07-05',
          gender: 'girl',
        },
      ],
    }));
    ({ id: regCId } = await submitRegistration(app(), organisationId, campId, {
      turnusId,
      children: [
        {
          firstName: 'Cyril',
          lastName: 'Dvořák',
          birthDate: '2016-01-10',
        },
      ],
    }));

    const rows = await query<{ id: string; registration_id: string }>(
      'SELECT id, registration_id FROM participants WHERE registration_id = ANY($1::uuid[])',
      [[regAId, regBId, regCId]],
    );
    participantA = rows.find((r) => r.registration_id === regAId)?.id ?? '';
    participantB = rows.find((r) => r.registration_id === regBId)?.id ?? '';
    participantC = rows.find((r) => r.registration_id === regCId)?.id ?? '';
    await jobs().drain();
  });

  it('returns ordered Oddíly, Registered Participants with zero health data, and non-clinical Consent flags', async () => {
    // Publish a withdrawable Consent with a yes_no photo item.
    const consentResponse = await http()
      .post(`/api/camps/${campId}/consents`)
      .set(owner)
      .send({
        title: 'Souhlas s fotografováním',
        introduction: '',
        items: [
          { id: RULES_ITEM, kind: 'must_agree', text: 'Souhlasím s řádem.' },
          { id: PHOTO_ITEM, kind: 'yes_no', text: 'Souhlasím s focením.' },
        ],
        withdrawable: true,
        fileId: null,
      })
      .expect(201);
    const consentId = (consentResponse.body as { id: string }).id;
    const versionId = (consentResponse.body as { versions: { id: string }[] }).versions[0]?.id ?? '';

    // Sign for A (all yes), sign for B (declined photo = false), leave C unsigned.
    const guardian = (await createGuardianSession(app(), organisationId, 'jana.testovaci@example.com')).headers;
    await http()
      .post(`/api/portal/registrations/${regAId}/participants/${participantA}/consents/${consentId}/signatures`)
      .set(guardian)
      .send({
        consentVersionId: versionId,
        answers: { [RULES_ITEM]: true, [PHOTO_ITEM]: true },
        signerName: 'Jana Testovací',
        signerPlace: 'Testov',
      })
      .expect(201);
    await http()
      .post(`/api/portal/registrations/${regBId}/participants/${participantB}/consents/${consentId}/signatures`)
      .set(guardian)
      .send({
        consentVersionId: versionId,
        answers: { [RULES_ITEM]: true, [PHOTO_ITEM]: false },
        signerName: 'Jana Testovací',
        signerPlace: 'Testov',
      })
      .expect(201);

    // Oddíly-only reader (registrations: none, health: none) fetches the board.
    const response = await http().get(`/api/turnusy/${turnusId}/oddily`).set(oddilyReader).expect(200);
    const board = response.body as OddilBoard;

    expect(board.turnusId).toBe(turnusId);
    expect(board.genderFieldEnabled).toBe(true);
    expect(board.oddily).toEqual([]);
    expect(board.participants).toEqual([
      {
        id: participantC,
        registrationId: regCId,
        firstName: 'Cyril',
        lastName: 'Dvořák',
        gender: null,
        ageOnStart: 11,
        oddilId: null,
        campFriend: null,
        campFriendHandled: false,
        note: '',
        friendIds: [],
        hasDeclinedOrMissingConsent: true, // unsigned
      },
      {
        id: participantA,
        registrationId: regAId,
        firstName: 'Adam',
        lastName: 'Novák',
        gender: 'boy',
        ageOnStart: 10,
        oddilId: null,
        campFriend: 'Bára Svobodová',
        campFriendHandled: false,
        note: '',
        friendIds: [],
        hasDeclinedOrMissingConsent: false, // signed with all yes
      },
      {
        id: participantB,
        registrationId: regBId,
        firstName: 'Bára',
        lastName: 'Svobodová',
        gender: 'girl',
        ageOnStart: 9,
        oddilId: null,
        campFriend: null,
        campFriendHandled: false,
        note: '',
        friendIds: [],
        hasDeclinedOrMissingConsent: true, // declined yes_no photo item
      },
    ]);

    // Privacy boundary: zero health data leaks into the response.
    const rawBody = JSON.stringify(board);
    expect(rawBody).not.toContain('arašídy');
    expect(rawBody).not.toContain('EpiPen');
    expect(rawBody).not.toContain('healthNote');

    // Withdrawing A's Consent flips hasDeclinedOrMissingConsent to true.
    await http()
      .post(`/api/portal/registrations/${regAId}/participants/${participantA}/consents/${consentId}/withdrawal`)
      .set(guardian)
      .expect(201);

    const afterWithdraw = (await http().get(`/api/turnusy/${turnusId}/oddily`).set(oddilyReader).expect(200))
      .body as OddilBoard;
    expect(afterWithdraw.participants.find((p) => p.id === participantA)?.hasDeclinedOrMissingConsent).toBe(true);
  });

  it('creates, renames, reorders and deletes Oddíly, returning deleted Oddíl members to Unassigned', async () => {
    const first = (
      await http().post(`/api/turnusy/${turnusId}/oddily`).set(owner).send({ name: '1. oddíl - Lišky' }).expect(201)
    ).body as { id: string; name: string; position: number };
    const second = (
      await http().post(`/api/turnusy/${turnusId}/oddily`).set(owner).send({ name: '2. oddíl - Medvědi' }).expect(201)
    ).body as { id: string; name: string; position: number };

    expect(first).toMatchObject({ name: '1. oddíl - Lišky', position: 0 });
    expect(second).toMatchObject({ name: '2. oddíl - Medvědi', position: 1 });

    // Rename
    const renamed = (
      await http()
        .patch(`/api/turnusy/${turnusId}/oddily/${first.id}`)
        .set(owner)
        .send({ name: '1. oddíl - Rysi' })
        .expect(200)
    ).body as { id: string; name: string };
    expect(renamed.name).toBe('1. oddíl - Rysi');

    // Reorder validation rejects mismatched/duplicate ids
    const mismatch = await http()
      .put(`/api/turnusy/${turnusId}/oddily/reorder`)
      .set(owner)
      .send({ oddilIds: [second.id] })
      .expect(400);
    expect(mismatch.body).toMatchObject({ code: 'oddil_reorder_mismatch' });

    // Valid reorder
    const reordered = (
      await http()
        .put(`/api/turnusy/${turnusId}/oddily/reorder`)
        .set(owner)
        .send({ oddilIds: [second.id, first.id] })
        .expect(200)
    ).body as { id: string; position: number }[];
    expect(reordered.map(({ id, position }) => ({ id, position }))).toEqual([
      { id: second.id, position: 0 },
      { id: first.id, position: 1 },
    ]);

    // Assign Participant A to first Oddíl, then delete that Oddíl -> A returns to Unassigned
    await http()
      .put(`/api/turnusy/${turnusId}/oddily/participants/${participantA}/assignment`)
      .set(owner)
      .send({ oddilId: first.id })
      .expect(200);

    const beforeDelete = (await http().get(`/api/turnusy/${turnusId}/oddily`).set(owner).expect(200))
      .body as OddilBoard;
    expect(beforeDelete.participants.find((p) => p.id === participantA)?.oddilId).toBe(first.id);

    await http().delete(`/api/turnusy/${turnusId}/oddily/${first.id}`).set(owner).expect(204);

    const afterDelete = (await http().get(`/api/turnusy/${turnusId}/oddily`).set(owner).expect(200)).body as OddilBoard;
    expect(afterDelete.oddily.map(({ id }) => id)).toEqual([second.id]);
    expect(afterDelete.participants.find((p) => p.id === participantA)?.oddilId).toBeNull();

    // Verify audit actions recorded
    const actions = await query<{ action: string }>(
      `SELECT action FROM audit_entries WHERE action LIKE 'oddil.%' ORDER BY occurred_at, id`,
    );
    expect(actions.map(({ action }) => action)).toEqual([
      'oddil.create',
      'oddil.create',
      'oddil.update',
      'oddil.reorder',
      'oddil.assign_participant',
      'oddil.remove',
    ]);
  });

  it('handles symmetric Friend preferences, includeFriends moves, Cancelled hiding, and Turnus move cleanup', async () => {
    const oddil = (
      await http().post(`/api/turnusy/${turnusId}/oddily`).set(owner).send({ name: '1. oddíl' }).expect(201)
    ).body as { id: string };

    // Self-linking rejected
    const selfLink = await http()
      .put(`/api/turnusy/${turnusId}/oddily/participants/${participantA}/friends`)
      .set(owner)
      .send({ friendIds: [participantA] })
      .expect(400);
    expect(selfLink.body).toMatchObject({ code: 'oddil_friend_invalid' });

    // Link A <-> B symmetrically
    await http()
      .put(`/api/turnusy/${turnusId}/oddily/participants/${participantA}/friends`)
      .set(owner)
      .send({ friendIds: [participantB] })
      .expect(200);

    const boardLinked = (await http().get(`/api/turnusy/${turnusId}/oddily`).set(owner).expect(200)).body as OddilBoard;
    expect(boardLinked.participants.find((p) => p.id === participantA)?.friendIds).toEqual([participantB]);
    expect(boardLinked.participants.find((p) => p.id === participantB)?.friendIds).toEqual([participantA]);

    // Stored once in canonical order
    const [storedPair] = await query<{ participant_id: string; friend_participant_id: string }>(
      'SELECT participant_id, friend_participant_id FROM friend_preferences',
    );
    expect(storedPair).toBeDefined();
    expect(storedPair !== undefined && storedPair.participant_id < storedPair.friend_participant_id).toBe(true);

    // Move A with includeFriends: true moves both A and B together
    const moved = (
      await http()
        .put(`/api/turnusy/${turnusId}/oddily/participants/${participantA}/assignment`)
        .set(owner)
        .send({ oddilId: oddil.id, includeFriends: true })
        .expect(200)
    ).body as { movedParticipantIds: string[]; oddilId: string | null };
    expect(moved.oddilId).toBe(oddil.id);
    expect(new Set(moved.movedParticipantIds)).toEqual(new Set([participantA, participantB]));

    // Cancel B -> B disappears from board & A's active friendIds, historical row kept, saving A's friends works
    await http().post(`/api/registrations/${regBId}/participants/${participantB}/cancel`).set(owner).expect(200);

    const boardAfterCancel = (await http().get(`/api/turnusy/${turnusId}/oddily`).set(owner).expect(200))
      .body as OddilBoard;
    expect(boardAfterCancel.participants.map(({ id }) => id)).not.toContain(participantB);
    expect(boardAfterCancel.participants.find((p) => p.id === participantA)?.friendIds).toEqual([]);
    expect(await query('SELECT id FROM friend_preferences')).toHaveLength(1);

    // Saving A's friends with stale Cancelled B alongside C drops B silently (no stale-friend 400)
    // and keeps the historical cancelled edge intact.
    const relinked = await http()
      .put(`/api/turnusy/${turnusId}/oddily/participants/${participantA}/friends`)
      .set(owner)
      .send({ friendIds: [participantB, participantC] })
      .expect(200);
    expect(relinked.body).toEqual({ participantId: participantA, friendIds: [participantC] });

    const boardAfterRelink = (await http().get(`/api/turnusy/${turnusId}/oddily`).set(owner).expect(200))
      .body as OddilBoard;
    expect(boardAfterRelink.participants.find((p) => p.id === participantA)?.friendIds).toEqual([participantC]);
    expect(boardAfterRelink.participants.find((p) => p.id === participantC)?.friendIds).toEqual([participantA]);
    // Both the historical (A, B) edge and the new (A, C) edge exist in the table.
    expect(await query('SELECT id FROM friend_preferences')).toHaveLength(2);

    // Move A's Registration to another Turnus -> clears A's Oddíl assignment and friend edges
    const turnus2 = (
      await http()
        .post(`/api/camps/${campId}/turnusy`)
        .set(owner)
        .send({ ...OPEN_TURNUS, name: 'Turnus 2', startDate: '2027-07-18', endDate: '2027-07-31' })
        .expect(201)
    ).body as { id: string };

    // Linking a Participant from another Turnus is rejected with oddil_friend_invalid.
    const { id: otherTurnusRegId } = await submitRegistration(app(), organisationId, campId, {
      turnusId: turnus2.id,
      children: [{ firstName: 'Dana', lastName: 'Malá', birthDate: '2017-03-01', gender: 'girl' }],
    });
    const [otherTurnusParticipant] = await query<{ id: string }>(
      'SELECT id FROM participants WHERE registration_id = $1',
      [otherTurnusRegId],
    );
    const crossTurnus = await http()
      .put(`/api/turnusy/${turnusId}/oddily/participants/${participantA}/friends`)
      .set(owner)
      .send({ friendIds: [otherTurnusParticipant?.id] })
      .expect(400);
    expect(crossTurnus.body).toMatchObject({ code: 'oddil_friend_invalid' });

    await http().post(`/api/registrations/${regAId}/move`).set(owner).send({ turnusId: turnus2.id }).expect(201);

    expect(await query('SELECT id FROM oddil_assignments WHERE participant_id = $1', [participantA])).toEqual([]);
    expect(
      await query('SELECT id FROM friend_preferences WHERE participant_id = $1 OR friend_participant_id = $1', [
        participantA,
      ]),
    ).toEqual([]);
    expect(
      await query<{ changes: Record<string, unknown> }>(
        `SELECT changes FROM audit_entries WHERE target_id = $1 AND action = 'registration.move'`,
        [regAId],
      ),
    ).toEqual([
      expect.objectContaining({
        changes: expect.objectContaining({ oddilCleared: { old: false, new: true } }),
      }),
    ]);

    const turnus1Board = (await http().get(`/api/turnusy/${turnusId}/oddily`).set(owner).expect(200))
      .body as OddilBoard;
    expect(turnus1Board.participants.find((p) => p.id === participantC)?.friendIds).toEqual([]);

    const turnus2Board = (await http().get(`/api/turnusy/${turnus2.id}/oddily`).set(owner).expect(200))
      .body as OddilBoard;
    expect(turnus2Board.participants).toContainEqual(
      expect.objectContaining({ id: participantA, oddilId: null, friendIds: [] }),
    );
  });

  it('updates Oddíl note and campFriendHandled without writing raw note or friend text into audit diffs', async () => {
    const secretNote = 'Citlivá organizační poznámka: stydlivější, chce klidného vedoucího';

    const saved = (
      await http()
        .put(`/api/turnusy/${turnusId}/oddily/participants/${participantA}/note`)
        .set(owner)
        .send({ note: secretNote, campFriendHandled: true })
        .expect(200)
    ).body as { participantId: string; note: string; campFriendHandled: boolean };

    expect(saved).toEqual({ participantId: participantA, note: secretNote, campFriendHandled: true });

    await http()
      .put(`/api/turnusy/${turnusId}/oddily/participants/${participantA}/friends`)
      .set(owner)
      .send({ friendIds: [participantB] })
      .expect(200);

    const audits = await query<{ action: string; target_type: string; target_id: string; changes: unknown }>(
      `SELECT action, target_type, target_id, changes FROM audit_entries
       WHERE action IN ('oddil.update_note', 'oddil.update_friends') ORDER BY occurred_at, id`,
    );

    expect(audits).toEqual([
      {
        action: 'oddil.update_note',
        target_type: 'participant',
        target_id: participantA,
        changes: {
          hasNote: { old: false, new: true },
          campFriendHandled: { old: false, new: true },
        },
      },
      {
        action: 'oddil.update_friends',
        target_type: 'participant',
        target_id: participantA,
        changes: {
          friendCount: { old: 0, new: 1 },
        },
      },
    ]);
    expect(JSON.stringify(audits)).not.toContain(secretNote);
    expect(JSON.stringify(audits)).not.toContain(participantB);
  });

  it('erases oddil_assignments, friend_preferences and oddil_notes and scrubs participant oddil.* audit entries', async () => {
    const oddil = (
      await http().post(`/api/turnusy/${turnusId}/oddily`).set(owner).send({ name: '1. oddíl' }).expect(201)
    ).body as { id: string };

    await http()
      .put(`/api/turnusy/${turnusId}/oddily/participants/${participantA}/assignment`)
      .set(owner)
      .send({ oddilId: oddil.id })
      .expect(200);
    await http()
      .put(`/api/turnusy/${turnusId}/oddily/participants/${participantA}/friends`)
      .set(owner)
      .send({ friendIds: [participantB] })
      .expect(200);
    await http()
      .put(`/api/turnusy/${turnusId}/oddily/participants/${participantA}/note`)
      .set(owner)
      .send({ note: 'Poznámka ke smazání', campFriendHandled: true })
      .expect(200);

    // Erase Registration A
    await http().post(`/api/registrations/${regAId}/erase`).set(owner).expect(204);
    await jobs().drain();

    expect(await query('SELECT id FROM oddil_assignments WHERE participant_id = $1', [participantA])).toEqual([]);
    expect(
      await query('SELECT id FROM friend_preferences WHERE participant_id = $1 OR friend_participant_id = $1', [
        participantA,
      ]),
    ).toEqual([]);
    expect(await query('SELECT id FROM oddil_notes WHERE participant_id = $1', [participantA])).toEqual([]);

    const scrubbed = await query<{ action: string; changes: unknown; ip_address: string | null }>(
      `SELECT action, changes, ip_address FROM audit_entries
       WHERE target_id = $1 AND action LIKE 'oddil.%' ORDER BY occurred_at, id`,
      [participantA],
    );
    expect(scrubbed).toHaveLength(3);
    for (const row of scrubbed) {
      expect(row.changes).toBeNull();
      expect(row.ip_address).toBeNull();
    }
  });

  it('enforces oddily: read and oddily: write permissions on every route', async () => {
    const oddil = (
      await http().post(`/api/turnusy/${turnusId}/oddily`).set(owner).send({ name: '1. oddíl' }).expect(201)
    ).body as { id: string };

    await expectPermission(['oddily', 'read'], organisationId, (headers) =>
      http().get(`/api/turnusy/${turnusId}/oddily`).set(headers),
    );
    await expectPermission(['oddily', 'write'], organisationId, (headers) =>
      http().post(`/api/turnusy/${turnusId}/oddily`).set(headers).send({ name: 'Další oddíl' }),
    );
    await expectPermission(['oddily', 'write'], organisationId, (headers) =>
      http().patch(`/api/turnusy/${turnusId}/oddily/${oddil.id}`).set(headers).send({ name: 'Přejmenovaný' }),
    );
    await expectPermission(['oddily', 'write'], organisationId, (headers) =>
      http().put(`/api/turnusy/${turnusId}/oddily/participants/${participantA}/assignment`).set(headers).send({
        oddilId: oddil.id,
      }),
    );
    await expectPermission(['oddily', 'write'], organisationId, (headers) =>
      http()
        .put(`/api/turnusy/${turnusId}/oddily/participants/${participantA}/friends`)
        .set(headers)
        .send({
          friendIds: [participantB],
        }),
    );
    await expectPermission(['oddily', 'write'], organisationId, (headers) =>
      http().put(`/api/turnusy/${turnusId}/oddily/participants/${participantA}/note`).set(headers).send({
        note: 'Poznámka',
      }),
    );

    const reorderable = (
      await http().post(`/api/turnusy/${turnusId}/oddily`).set(owner).send({ name: 'Ke smazání' }).expect(201)
    ).body as { id: string };
    const allIds = (
      (await http().get(`/api/turnusy/${turnusId}/oddily`).set(owner).expect(200)).body as OddilBoard
    ).oddily.map(({ id }) => id);

    await expectPermission(['oddily', 'write'], organisationId, (headers) =>
      http().put(`/api/turnusy/${turnusId}/oddily/reorder`).set(headers).send({ oddilIds: allIds }),
    );
    await expectPermission(['oddily', 'write'], organisationId, (headers) =>
      http().delete(`/api/turnusy/${turnusId}/oddily/${reorderable.id}`).set(headers),
    );
  });

  it("keeps another Organisation's admins away from every Oddíly route", async () => {
    const oddil = (
      await http().post(`/api/turnusy/${turnusId}/oddily`).set(owner).send({ name: '1. oddíl' }).expect(201)
    ).body as { id: string };

    const otherOrgId = await createOrganisation(app());
    const otherOwner = (await createAdmin(app(), { memberOf: [otherOrgId], owner: true })).headers(otherOrgId);

    await expectIsolated(() => http().get(`/api/turnusy/${turnusId}/oddily`).set(otherOwner));
    await expectIsolated(() =>
      http().post(`/api/turnusy/${turnusId}/oddily`).set(otherOwner).send({ name: 'Cizí oddíl' }),
    );
    await expectIsolated(() =>
      http().patch(`/api/turnusy/${turnusId}/oddily/${oddil.id}`).set(otherOwner).send({ name: 'Cizí název' }),
    );
    await expectIsolated(() =>
      http()
        .put(`/api/turnusy/${turnusId}/oddily/reorder`)
        .set(otherOwner)
        .send({ oddilIds: [oddil.id] }),
    );
    await expectIsolated(() => http().delete(`/api/turnusy/${turnusId}/oddily/${oddil.id}`).set(otherOwner));
    await expectIsolated(() =>
      http()
        .put(`/api/turnusy/${turnusId}/oddily/participants/${participantA}/assignment`)
        .set(otherOwner)
        .send({ oddilId: oddil.id }),
    );
    await expectIsolated(() =>
      http()
        .put(`/api/turnusy/${turnusId}/oddily/participants/${participantA}/friends`)
        .set(otherOwner)
        .send({ friendIds: [participantB] }),
    );
    await expectIsolated(() =>
      http()
        .put(`/api/turnusy/${turnusId}/oddily/participants/${participantA}/note`)
        .set(otherOwner)
        .send({ note: 'Cizí poznámka' }),
    );
  });
});
