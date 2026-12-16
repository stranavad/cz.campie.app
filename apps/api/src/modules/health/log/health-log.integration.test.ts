import { beforeEach, describe, expect, it } from 'vitest';

import {
  createAdmin,
  createCamp,
  createGuardianSession,
  createOrganisation,
  submitRegistration,
  type RequestHeaders,
} from '../../../testing/fixtures.ts';
import { withClient } from '../../../testing/services/postgres.ts';
import { useTestApp } from '../../../testing/test-app.ts';

const JANA = 'jana.testovaci@example.com';
const PETR = 'petr.testovaci@example.com';
const ACCESS_EMAIL = 'babicka.testovaci@example.com';
const OTHER_GUARDIAN = 'cizi.rodic@example.com';

describe('Camp health log (append-only incidents, Ticks and Guardian portal sharing)', () => {
  const { app, http, clock, database, jobs, mail, expectIsolated, expectPermission } = useTestApp();

  let organisationId: string;
  let campId: string;
  let owner: RequestHeaders;
  let healthReader: RequestHeaders;
  let healthWriter: RequestHeaders;
  let regReaderNoHealth: RequestHeaders;
  let registrationId: string;
  let turnusId: string;
  let childIds: string[];
  let asJana: RequestHeaders;

  const query = <T>(sql: string, values: unknown[] = []) =>
    withClient(database().ownerUrl, async (client) => (await client.query(sql, values)).rows as T[]);

  async function enableCampHealthLog(targetCampId = campId, enabled = true) {
    const camp = (await http().get(`/api/camps/${targetCampId}`).set(owner)).body as { modules: object };

    await http()
      .patch(`/api/camps/${targetCampId}`)
      .set(owner)
      .send({ modules: { ...camp.modules, campHealthLog: enabled } })
      .expect(200);
  }

  beforeEach(async () => {
    clock().set(new Date('2027-07-05T10:00:00Z'));
    organisationId = await createOrganisation(app(), { status: 'approved' });
    campId = await createCamp(app(), organisationId, 'Letní tábor', 'letni-tabor');
    owner = (await createAdmin(app(), { memberOf: [organisationId], owner: true })).headers(organisationId);
    healthReader = (
      await createAdmin(app(), {
        memberOf: [organisationId],
        permissions: {
          registrations: 'none',
          campSettings: 'none',
          health: 'read',
          oddily: 'none',
          vedouci: 'none',
        },
      })
    ).headers(organisationId);
    healthWriter = (
      await createAdmin(app(), {
        memberOf: [organisationId],
        permissions: {
          registrations: 'none',
          campSettings: 'none',
          health: 'write',
          oddily: 'none',
          vedouci: 'none',
        },
      })
    ).headers(organisationId);
    regReaderNoHealth = (
      await createAdmin(app(), {
        memberOf: [organisationId],
        permissions: {
          registrations: 'read',
          campSettings: 'none',
          health: 'none',
          oddily: 'none',
          vedouci: 'none',
        },
      })
    ).headers(organisationId);

    await enableCampHealthLog(campId, true);

    const submitted = await submitRegistration(app(), organisationId, campId, {
      turnus: { startDate: '2027-07-04', endDate: '2027-07-17' },
      secondGuardian: true,
      children: [
        { firstName: 'Ema', lastName: 'Testovací', birthDate: '2016-05-01' },
        { firstName: 'Tomáš', lastName: 'Testovací', birthDate: '2018-03-14' },
      ],
    });

    registrationId = submitted.id;
    const [regRow] = await query<{ turnus_id: string }>(`SELECT turnus_id FROM registrations WHERE id = $1`, [
      registrationId,
    ]);
    turnusId = regRow?.turnus_id ?? '';
    const participantRows = await query<{ id: string }>(
      `SELECT id FROM participants WHERE registration_id = $1 ORDER BY position`,
      [registrationId],
    );
    childIds = participantRows.map(({ id }) => id);
    await jobs().drain();
    mail().sent.length = 0;

    asJana = (await createGuardianSession(app(), organisationId, JANA)).headers;
  });

  it('stores all clinical text strictly as ciphertext, enforces DB append-only privileges and preserves immutable revisions', async () => {
    const secretDescV1 = 'TajnyPopisV1-odrene-koleno';
    const secretProcV1 = 'TajnyZakrokV1-dezinfekce-Betadine';
    const secretSignerV1 = 'MUDr. TajnyZdravotnikV1';
    const secretGuardianV1 = 'TajneZneniProRodiceV1-vse-v-poradku';
    const secretDescV2 = 'TajnyPopisV2-opravena-strana-leve-koleno';
    const secretCancelReason = 'TajnyDuvodStorna-zapsano-jinemu-diteti';
    const secretTickNote = 'TajnaPoznamkaKliste-cerveny-okraj';
    const secretTickCancel = 'TajnyDuvodStornaKliste-duplicita';

    const created = await http()
      .post(`/api/turnusy/${turnusId}/health-incidents`)
      .set(healthWriter)
      .send({
        participantId: childIds[0],
        occurredAt: '2027-07-05T09:30:00Z',
        description: secretDescV1,
        procedure: secretProcV1,
        signature: secretSignerV1,
        guardianDescription: secretGuardianV1,
        visibleToGuardians: true,
        notifyGuardians: false,
      })
      .expect(201);

    const incidentId = created.body.id as string;

    expect(created.body).toMatchObject({
      kind: 'incident',
      turnusId,
      participantId: childIds[0],
      description: secretDescV1,
      procedure: secretProcV1,
      signature: secretSignerV1,
      guardianDescription: secretGuardianV1,
      visibleToGuardians: true,
      revisionCount: 1,
      cancelledAt: null,
      cancelReason: null,
    });

    // Correcting appends revision 2 while keeping revision 1 intact
    clock().advance(5 * 60 * 1000);
    const corrected = await http()
      .patch(`/api/health-incidents/${incidentId}`)
      .set(healthWriter)
      .send({
        occurredAt: '2027-07-05T09:35:00Z',
        description: secretDescV2,
        procedure: secretProcV1,
        signature: secretSignerV1,
        guardianDescription: secretGuardianV1,
        visibleToGuardians: true,
        notifyGuardians: false,
      })
      .expect(200);

    expect(corrected.body).toMatchObject({
      id: incidentId,
      description: secretDescV2,
      revisionCount: 2,
    });

    // health:read sees both revision 1 and revision 2 in order
    const revisions = await http().get(`/api/health-incidents/${incidentId}/revisions`).set(healthReader).expect(200);

    expect(revisions.body).toHaveLength(2);
    expect(revisions.body[0]).toMatchObject({
      revisionNumber: 1,
      occurredAt: '2027-07-05T09:30:00.000Z',
      description: secretDescV1,
    });
    expect(revisions.body[1]).toMatchObject({
      revisionNumber: 2,
      occurredAt: '2027-07-05T09:35:00.000Z',
      description: secretDescV2,
    });

    // Soft-cancel incident with encrypted reason; cannot correct or re-cancel afterwards
    const cancelledIncident = await http()
      .post(`/api/health-incidents/${incidentId}/cancel`)
      .set(healthWriter)
      .send({ reason: secretCancelReason })
      .expect(200);

    expect(cancelledIncident.body.cancelledAt).not.toBeNull();
    expect(cancelledIncident.body.cancelReason).toBe(secretCancelReason);

    expect(
      (
        await http().patch(`/api/health-incidents/${incidentId}`).set(healthWriter).send({
          occurredAt: '2027-07-05T09:35:00Z',
          description: 'Pozdni oprava',
          procedure: 'Nic',
          signature: 'Zdravotnik',
          visibleToGuardians: false,
        })
      ).body,
    ).toMatchObject({ code: 'health_incident_cancelled' });

    expect(
      (
        await http()
          .post(`/api/health-incidents/${incidentId}/cancel`)
          .set(healthWriter)
          .send({ reason: 'Druhe storno' })
      ).body,
    ).toMatchObject({ code: 'health_incident_cancelled' });

    // Create and cancel a Tick with encrypted note and cancel reason
    const tick = await http()
      .post(`/api/turnusy/${turnusId}/ticks`)
      .set(healthWriter)
      .send({
        participantId: childIds[0],
        side: 'front',
        xPct: 33.5,
        yPct: 48.2,
        removalStatus: 'removed_whole',
        foundAt: '2027-07-05T10:00:00Z',
        note: secretTickNote,
      })
      .expect(201);

    const tickId = tick.body.id as string;

    await http().post(`/api/ticks/${tickId}/cancel`).set(healthWriter).send({ reason: secretTickCancel }).expect(200);

    expect(
      (await http().post(`/api/ticks/${tickId}/cancel`).set(healthWriter).send({ reason: 'Znovu' })).body,
    ).toMatchObject({ code: 'health_tick_cancelled' });

    // Verify all clinical text is stored strictly as ciphertext in PostgreSQL
    const [incidentRow] = await query<{ encrypted_cancel_reason: Buffer }>(
      `SELECT encrypted_cancel_reason FROM health_incidents WHERE id = $1`,
      [incidentId],
    );
    const revisionRows = await query<{ encrypted_payload: Buffer }>(
      `SELECT encrypted_payload FROM health_incident_revisions WHERE incident_id = $1`,
      [incidentId],
    );
    const [tickRow] = await query<{ encrypted_note: Buffer; encrypted_cancel_reason: Buffer }>(
      `SELECT encrypted_note, encrypted_cancel_reason FROM participant_ticks WHERE id = $1`,
      [tickId],
    );

    const allCiphertext = [
      incidentRow?.encrypted_cancel_reason.toString('utf8') ?? '',
      ...revisionRows.map((row) => row.encrypted_payload.toString('utf8')),
      tickRow?.encrypted_note.toString('utf8') ?? '',
      tickRow?.encrypted_cancel_reason.toString('utf8') ?? '',
    ].join('|');

    for (const secret of [
      secretDescV1,
      secretProcV1,
      secretSignerV1,
      secretGuardianV1,
      secretDescV2,
      secretCancelReason,
      secretTickNote,
      secretTickCancel,
    ]) {
      expect(allCiphertext).not.toContain(secret);
    }

    // Verify DB-level append-only privileges for campie_app role
    await withClient(database().appUrl, async (client) => {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.organisation_id', $1, true)`, [organisationId]);

      const expectPermissionDenied = async (sqlText: string, params: unknown[] = []) => {
        await client.query('SAVEPOINT sp');
        await expect(client.query(sqlText, params)).rejects.toMatchObject({ code: '42501' });
        await client.query('ROLLBACK TO SAVEPOINT sp');
      };

      await expectPermissionDenied(`DELETE FROM health_incidents WHERE id = $1`, [incidentId]);
      await expectPermissionDenied(`DELETE FROM health_incident_revisions WHERE incident_id = $1`, [incidentId]);
      await expectPermissionDenied(`DELETE FROM participant_ticks WHERE id = $1`, [tickId]);
      await expectPermissionDenied(
        `UPDATE health_incident_revisions SET encrypted_payload = $1 WHERE incident_id = $2`,
        [Buffer.from('tamper'), incidentId],
      );
      await expectPermissionDenied(`UPDATE participant_ticks SET side = 'back' WHERE id = $1`, [tickId]);
      await expectPermissionDenied(`UPDATE participant_ticks SET sequence_number = 99 WHERE id = $1`, [tickId]);
      await expectPermissionDenied(
        `UPDATE health_incidents SET cancelled_at = NULL, cancelled_by_admin_id = NULL, encrypted_cancel_reason = NULL WHERE id = $1`,
        [incidentId],
      );
      await expectPermissionDenied(`UPDATE health_incidents SET visible_to_guardians = false WHERE id = $1`, [
        incidentId,
      ]);
      await expectPermissionDenied(
        `UPDATE participant_ticks SET cancelled_at = NULL, cancelled_by_admin_id = NULL, encrypted_cancel_reason = NULL WHERE id = $1`,
        [tickId],
      );
      await expectPermissionDenied(`TRUNCATE health_incidents, health_incident_revisions, participant_ticks`);

      await client.query('ROLLBACK');
    });
  });

  it('keeps non-shifting Tick sequence numbers across soft cancellations, hides cancelled incidents from Guardians, and snapshots turnus_id across moves', async () => {
    // Create Tick #1 and Tick #2 for child 0, then cancel Tick #1, then create Tick #3
    const tick1 = await http()
      .post(`/api/turnusy/${turnusId}/ticks`)
      .set(healthWriter)
      .send({
        participantId: childIds[0],
        side: 'front',
        xPct: 20,
        yPct: 30,
        removalStatus: 'removed_whole',
        foundAt: '2027-07-05T08:00:00Z',
      })
      .expect(201);

    const tick2 = await http()
      .post(`/api/turnusy/${turnusId}/ticks`)
      .set(healthWriter)
      .send({
        participantId: childIds[0],
        side: 'back',
        xPct: 60,
        yPct: 70,
        removalStatus: 'head_left',
        foundAt: '2027-07-05T09:00:00Z',
      })
      .expect(201);

    expect(tick1.body.sequenceNumber).toBe(1);
    expect(tick2.body.sequenceNumber).toBe(2);

    await http()
      .post(`/api/ticks/${tick1.body.id}/cancel`)
      .set(healthWriter)
      .send({ reason: 'Duplicitní záznam' })
      .expect(200);

    const tick3 = await http()
      .post(`/api/turnusy/${turnusId}/ticks`)
      .set(healthWriter)
      .send({
        participantId: childIds[0],
        side: 'front',
        xPct: 45,
        yPct: 55,
        removalStatus: 'to_doctor',
        foundAt: '2027-07-05T10:30:00Z',
      })
      .expect(201);

    expect(tick3.body.sequenceNumber).toBe(3);

    // Create a shared Health incident, verify Guardian sees it, then soft-cancel and verify immediate disappearance
    const incident = await http()
      .post(`/api/turnusy/${turnusId}/health-incidents`)
      .set(healthWriter)
      .send({
        participantId: childIds[0],
        occurredAt: '2027-07-05T09:30:00Z',
        description: 'Interní detail',
        procedure: 'Ošetřeno',
        signature: 'Zdravotník',
        guardianDescription: 'Krátké ošetření drobnější oděrky.',
        visibleToGuardians: true,
      })
      .expect(201);

    const beforeCancelPortal = await http()
      .get(`/api/portal/registrations/${registrationId}/health-incidents`)
      .set(asJana)
      .expect(200);

    expect(beforeCancelPortal.body).toHaveLength(1);

    // Default timeline hides cancelled Tick #1, sorts newest-first (Tick #3, Incident, Tick #2)
    const defaultLog = await http().get(`/api/turnusy/${turnusId}/health-log`).set(healthReader).expect(200);

    expect(defaultLog.body.entries.map((entry: { id: string }) => entry.id)).toEqual([
      tick3.body.id,
      incident.body.id,
      tick2.body.id,
    ]);
    expect(defaultLog.body.entries.find((entry: { id: string }) => entry.id === tick2.body.id)?.sequenceNumber).toBe(2);

    // includeCancelled=true includes Tick #1 with its cancelReason
    const withCancelled = await http()
      .get(`/api/turnusy/${turnusId}/health-log?includeCancelled=true&participantId=${childIds[0]}`)
      .set(healthReader)
      .expect(200);

    expect(withCancelled.body.entries).toHaveLength(4);
    expect(withCancelled.body.entries.find((entry: { id: string }) => entry.id === tick1.body.id)).toMatchObject({
      sequenceNumber: 1,
      cancelReason: 'Duplicitní záznam',
    });

    // Cancel the shared incident -> immediately hidden from Guardians
    await http()
      .post(`/api/health-incidents/${incident.body.id}/cancel`)
      .set(healthWriter)
      .send({ reason: 'Zapsáno omylem' })
      .expect(200);

    const afterCancelPortal = await http()
      .get(`/api/portal/registrations/${registrationId}/health-incidents`)
      .set(asJana)
      .expect(200);

    expect(afterCancelPortal.body).toEqual([]);

    // Move Registration to a second Turnus: earlier log entries stay strictly on the original turnus_id
    const secondTurnus = await http()
      .post(`/api/camps/${campId}/turnusy`)
      .set(owner)
      .send({
        name: 'Turnus 2',
        startDate: '2027-07-18',
        endDate: '2027-07-31',
        place: 'Les',
        capacity: 40,
        minAge: null,
        maxAge: null,
        opensAt: null,
        closesAt: null,
        closedManually: false,
        websiteUrl: null,
        basePrice: 6000,
        earlyBirdPrice: null,
        earlyBirdLastDay: null,
        deposit: null,
        depositDueDays: 14,
        balanceDueDate: null,
      })
      .expect(201);

    await http()
      .post(`/api/registrations/${registrationId}/move`)
      .set(owner)
      .send({ turnusId: secondTurnus.body.id })
      .expect(201);

    const originalTurnusLog = await http().get(`/api/turnusy/${turnusId}/health-log`).set(healthReader).expect(200);
    const newTurnusLog = await http()
      .get(`/api/turnusy/${secondTurnus.body.id}/health-log`)
      .set(healthReader)
      .expect(200);

    expect(originalTurnusLog.body.entries.map((entry: { id: string }) => entry.id)).toEqual([
      tick3.body.id,
      tick2.body.id,
    ]);
    expect(newTurnusLog.body.entries).toEqual([]);

    // Even after every Registration moved out, deleting the original Turnus is refused (409) so snapshotted
    // clinical records can never be silently cascade-deleted
    const removeTurnus = await http().delete(`/api/turnusy/${turnusId}`).set(owner);

    expect(removeTurnus.status).toBe(409);
    expect(removeTurnus.body).toMatchObject({ code: 'turnus_has_health_log' });

    const logAfterRefusedDelete = await http()
      .get(`/api/turnusy/${turnusId}/health-log?includeCancelled=true`)
      .set(healthReader)
      .expect(200);

    expect(logAfterRefusedDelete.body.entries).toHaveLength(4);
  });

  it('sends opt-in calm portal-link email with zero clinical text to both Guardians only when notifyGuardians is true', async () => {
    const internalText = 'DIAGNOZA-TAJNA-ALERGICKA-REAKCE';
    const procedureText = 'ZAKROK-TAJNY-FENISTIL-KAPKY';
    const guardianText = 'TEXT-PRO-RODICE-TAJNY-ODRENINA';

    // notifyGuardians: false sends no email
    await http()
      .post(`/api/turnusy/${turnusId}/health-incidents`)
      .set(healthWriter)
      .send({
        participantId: childIds[0],
        occurredAt: '2027-07-05T11:00:00Z',
        description: internalText,
        procedure: procedureText,
        signature: 'Zdravotník',
        guardianDescription: guardianText,
        visibleToGuardians: true,
        notifyGuardians: false,
      })
      .expect(201);

    await jobs().drain();
    expect(mail().sent).toEqual([]);

    // notifyGuardians: true with visibleToGuardians: false is rejected
    expect(
      (
        await http().post(`/api/turnusy/${turnusId}/health-incidents`).set(healthWriter).send({
          participantId: childIds[0],
          occurredAt: '2027-07-05T11:15:00Z',
          description: internalText,
          procedure: procedureText,
          signature: 'Zdravotník',
          guardianDescription: guardianText,
          visibleToGuardians: false,
          notifyGuardians: true,
        })
      ).status,
    ).toBe(400);

    // Add an access email to ensure it NEVER receives health incident emails
    await http()
      .post(`/api/registrations/${registrationId}/access-emails`)
      .set(owner)
      .send({ email: ACCESS_EMAIL })
      .expect(201);

    // notifyGuardians: true with visibleToGuardians: true emails both legal Guardians with zero clinical text
    const notified = await http()
      .post(`/api/turnusy/${turnusId}/health-incidents`)
      .set(healthWriter)
      .send({
        participantId: childIds[0],
        occurredAt: '2027-07-05T11:30:00Z',
        description: internalText,
        procedure: procedureText,
        signature: 'Zdravotník',
        guardianDescription: guardianText,
        visibleToGuardians: true,
        notifyGuardians: true,
      })
      .expect(201);

    expect(notified.body.notifiedGuardiansAt).not.toBeNull();

    await jobs().drain();
    expect(mail().sent).toHaveLength(2);
    expect(
      mail()
        .sent.flatMap(({ to }) => to)
        .sort(),
    ).toEqual([JANA, PETR]);

    for (const message of mail().sent) {
      const serialized = `${message.subject}\n${message.text}\n${message.html}`;

      expect(serialized).toContain(`/portal/${registrationId}`);
      expect(serialized).not.toContain(internalText);
      expect(serialized).not.toContain(procedureText);
      expect(serialized).not.toContain(guardianText);
      expect(serialized).not.toContain('Zdravotník');
    }

    // Switching off health_incident_shared in Camp email texts refuses notifyGuardians: true (400),
    // while notifyGuardians: false still saves normally
    mail().sent.length = 0;
    await http()
      .put(`/api/camps/${campId}/email-texts/health_incident_shared`)
      .set(owner)
      .send({
        subject: 'Záznam pro {{deti}}',
        text: 'Podrobnosti v portálu.',
        enabled: false,
      })
      .expect(200);

    const refusedWhenEmailOff = await http().post(`/api/turnusy/${turnusId}/health-incidents`).set(healthWriter).send({
      participantId: childIds[0],
      occurredAt: '2027-07-05T12:00:00Z',
      description: 'Drobné škrábnutí',
      procedure: 'Náplast',
      signature: 'Zdravotník',
      guardianDescription: 'Drobné škrábnutí, zalepeno.',
      visibleToGuardians: true,
      notifyGuardians: true,
    });

    expect(refusedWhenEmailOff.status).toBe(400);
    expect(refusedWhenEmailOff.body).toMatchObject({ code: 'health_incident_notification_unavailable' });

    await http()
      .post(`/api/turnusy/${turnusId}/health-incidents`)
      .set(healthWriter)
      .send({
        participantId: childIds[0],
        occurredAt: '2027-07-05T12:00:00Z',
        description: 'Drobné škrábnutí',
        procedure: 'Náplast',
        signature: 'Zdravotník',
        guardianDescription: 'Drobné škrábnutí, zalepeno.',
        visibleToGuardians: true,
        notifyGuardians: false,
      })
      .expect(201);

    // Re-enable email, then switch off campHealthLog module -> notifyGuardians: true is also refused (400)
    await http().delete(`/api/camps/${campId}/email-texts/health_incident_shared`).set(owner).expect(200);
    await enableCampHealthLog(campId, false);

    const refusedWhenModuleOff = await http().post(`/api/turnusy/${turnusId}/health-incidents`).set(healthWriter).send({
      participantId: childIds[0],
      occurredAt: '2027-07-05T12:15:00Z',
      description: 'Drobné škrábnutí 2',
      procedure: 'Náplast',
      signature: 'Zdravotník',
      guardianDescription: 'Drobné škrábnutí, zalepeno.',
      visibleToGuardians: true,
      notifyGuardians: true,
    });

    expect(refusedWhenModuleOff.status).toBe(400);
    expect(refusedWhenModuleOff.body).toMatchObject({ code: 'health_incident_notification_unavailable' });

    // Even if a notification is enqueued while campHealthLog is on and the module is switched off before the
    // worker runs, no email is sent
    await enableCampHealthLog(campId, true);
    await http()
      .post(`/api/turnusy/${turnusId}/health-incidents`)
      .set(healthWriter)
      .send({
        participantId: childIds[0],
        occurredAt: '2027-07-05T12:30:00Z',
        description: 'Drobné škrábnutí 3',
        procedure: 'Náplast',
        signature: 'Zdravotník',
        guardianDescription: 'Drobné škrábnutí, zalepeno.',
        visibleToGuardians: true,
        notifyGuardians: true,
      })
      .expect(201);
    await enableCampHealthLog(campId, false);
    await jobs().drain();
    expect(mail().sent).toEqual([]);
  });

  it('exposes strictly shared non-cancelled incidents to legal Guardians, never Ticks or internal wording, and isolates families and Organisations', async () => {
    // 1. Internal-only incident (must NOT appear in portal)
    await http()
      .post(`/api/turnusy/${turnusId}/health-incidents`)
      .set(healthWriter)
      .send({
        participantId: childIds[0],
        occurredAt: '2027-07-05T08:00:00Z',
        description: 'Interni nezdilena poznamka',
        procedure: 'Interni postup',
        signature: 'Interni podpis',
        guardianDescription: 'Nemelo by se zobrazit',
        visibleToGuardians: false,
      })
      .expect(201);

    // 2. Shared incident, then corrected -> portal shows latest guardianDescription only
    const shared = await http()
      .post(`/api/turnusy/${turnusId}/health-incidents`)
      .set(healthWriter)
      .send({
        participantId: childIds[0],
        occurredAt: '2027-07-05T09:00:00Z',
        description: 'Interni tajny popis',
        procedure: 'Interni tajny postup',
        signature: 'Interni tajny podpis',
        guardianDescription: 'Prvni verze pro rodice',
        visibleToGuardians: true,
      })
      .expect(201);

    await http()
      .patch(`/api/health-incidents/${shared.body.id}`)
      .set(healthWriter)
      .send({
        occurredAt: '2027-07-05T09:05:00Z',
        description: 'Interni tajny popis v2',
        procedure: 'Interni tajny postup v2',
        signature: 'Interni tajny podpis',
        guardianDescription: 'Aktualizovana verze pro rodice',
        visibleToGuardians: true,
      })
      .expect(200);

    // 3. Tick (must NEVER appear in portal)
    await http()
      .post(`/api/turnusy/${turnusId}/ticks`)
      .set(healthWriter)
      .send({
        participantId: childIds[0],
        side: 'back',
        xPct: 50,
        yPct: 50,
        removalStatus: 'removed_whole',
        foundAt: '2027-07-05T09:30:00Z',
        note: 'Kliste tajne',
      })
      .expect(201);

    // Legal guardian sees strictly { id, participantId, occurredAt, guardianDescription }
    const portalResponse = await http()
      .get(`/api/portal/registrations/${registrationId}/health-incidents`)
      .set(asJana)
      .expect(200);

    expect(portalResponse.body).toEqual([
      {
        id: shared.body.id,
        participantId: childIds[0],
        occurredAt: '2027-07-05T09:05:00.000Z',
        guardianDescription: 'Aktualizovana verze pro rodice',
      },
    ]);
    expect(Object.keys(portalResponse.body[0]).sort()).toEqual([
      'guardianDescription',
      'id',
      'occurredAt',
      'participantId',
    ]);

    // Access email gets 403 health_log_guardian_only
    await http()
      .post(`/api/registrations/${registrationId}/access-emails`)
      .set(owner)
      .send({ email: ACCESS_EMAIL })
      .expect(201);
    const asAccess = (await createGuardianSession(app(), organisationId, ACCESS_EMAIL)).headers;
    const accessRefused = await http()
      .get(`/api/portal/registrations/${registrationId}/health-incidents`)
      .set(asAccess);

    expect(accessRefused.status).toBe(403);
    expect(accessRefused.body).toMatchObject({ code: 'health_log_guardian_only' });

    // Another family in the same Organisation gets 404
    await submitRegistration(app(), organisationId, campId, {
      turnusId,
      answers: { guardianEmail: OTHER_GUARDIAN },
      children: [{ firstName: 'Lukáš', lastName: 'Cizí', birthDate: '2016-01-01' }],
    });
    const asOtherFamily = (await createGuardianSession(app(), organisationId, OTHER_GUARDIAN)).headers;

    expect(
      (await http().get(`/api/portal/registrations/${registrationId}/health-incidents`).set(asOtherFamily)).status,
    ).toBe(404);

    // Another Organisation's guardian gets 404 (RLS isolation)
    const otherOrgId = await createOrganisation(app(), { status: 'approved' });
    const asOtherOrgGuardian = (await createGuardianSession(app(), otherOrgId, JANA)).headers;

    expect(
      (await http().get(`/api/portal/registrations/${registrationId}/health-incidents`).set(asOtherOrgGuardian)).status,
    ).toBe(404);

    // Switching campHealthLog off hides shared incidents in portal
    await enableCampHealthLog(campId, false);
    const whenDisabled = await http()
      .get(`/api/portal/registrations/${registrationId}/health-incidents`)
      .set(asJana)
      .expect(200);

    expect(whenDisabled.body).toEqual([]);
  });

  it('enforces health read/write permissions, audits all reads and writes cleanly, isolates tenants and wipes + scrubs on Erasure', async () => {
    const createdIncident = await http()
      .post(`/api/turnusy/${turnusId}/health-incidents`)
      .set(healthWriter)
      .send({
        participantId: childIds[0],
        occurredAt: '2027-07-05T10:00:00Z',
        description: 'Tajna bolest bricha',
        procedure: 'Caj a odpocinek',
        signature: 'Zdravotnik',
        guardianDescription: 'Mirna bolest bricha, uz je lepe.',
        visibleToGuardians: true,
      })
      .expect(201);

    const incidentId = createdIncident.body.id as string;

    const createdTick = await http()
      .post(`/api/turnusy/${turnusId}/ticks`)
      .set(healthWriter)
      .send({
        participantId: childIds[0],
        side: 'front',
        xPct: 50,
        yPct: 40,
        removalStatus: 'removed_whole',
        foundAt: '2027-07-05T10:15:00Z',
        note: 'Tajna poznamka ke klisteti',
      })
      .expect(201);

    const tickId = createdTick.body.id as string;

    // Permission checks on read & write routes
    await expectPermission(['health', 'read'], organisationId, (headers) =>
      http().get(`/api/turnusy/${turnusId}/health-log`).set(headers),
    );
    await expectPermission(['health', 'read'], organisationId, (headers) =>
      http().get(`/api/health-incidents/${incidentId}/revisions`).set(headers),
    );
    await expectPermission(['health', 'write'], organisationId, (headers) =>
      http().post(`/api/turnusy/${turnusId}/health-incidents`).set(headers).send({
        participantId: childIds[0],
        occurredAt: '2027-07-05T10:20:00Z',
        description: 'Test',
        procedure: 'Test',
        signature: 'Test',
      }),
    );
    await expectPermission(['health', 'write'], organisationId, (headers) =>
      http().patch(`/api/health-incidents/${incidentId}`).set(headers).send({
        occurredAt: '2027-07-05T10:00:00Z',
        description: 'Opraveno',
        procedure: 'Caj',
        signature: 'Zdravotnik',
        visibleToGuardians: false,
      }),
    );
    await expectPermission(['health', 'write'], organisationId, (headers) =>
      http().post(`/api/turnusy/${turnusId}/ticks`).set(headers).send({
        participantId: childIds[0],
        side: 'back',
        xPct: 25,
        yPct: 25,
        removalStatus: 'removed_whole',
        foundAt: '2027-07-05T10:25:00Z',
      }),
    );

    // Tenant isolation on admin routes
    const otherOrgId = await createOrganisation(app(), { status: 'approved' });
    const otherOwner = (await createAdmin(app(), { memberOf: [otherOrgId], owner: true })).headers(otherOrgId);

    await expectIsolated(() => http().get(`/api/turnusy/${turnusId}/health-log`).set(otherOwner));
    await expectIsolated(() => http().get(`/api/health-incidents/${incidentId}/revisions`).set(otherOwner));
    await expectIsolated(() =>
      http().post(`/api/health-incidents/${incidentId}/cancel`).set(otherOwner).send({ reason: 'Cizi storno' }),
    );
    await expectIsolated(() =>
      http().post(`/api/ticks/${tickId}/cancel`).set(otherOwner).send({ reason: 'Cizi storno' }),
    );

    // Audit check: health_log.* actions exist, never log clinical plaintext, and are hidden from health:none
    const auditRows = await query<{ action: string; target_type: string; target_id: string; changes: unknown }>(
      `SELECT action, target_type, target_id, changes FROM audit_entries WHERE action LIKE 'health_log.%' ORDER BY id`,
    );

    expect(auditRows.map(({ action }) => action)).toEqual(
      expect.arrayContaining([
        'health_log.incident_create',
        'health_log.tick_create',
        'health_log.view',
        'health_log.incident_correct',
      ]),
    );
    expect(JSON.stringify(auditRows)).not.toContain('Tajna bolest bricha');
    expect(JSON.stringify(auditRows)).not.toContain('Tajna poznamka ke klisteti');

    const historyNoHealth = await http()
      .get(`/api/registrations/${registrationId}/history`)
      .set(regReaderNoHealth)
      .expect(200);
    const historyOwner = await http().get(`/api/registrations/${registrationId}/history`).set(owner).expect(200);

    expect((historyNoHealth.body as { action: string }[]).some(({ action }) => action.startsWith('health_log.'))).toBe(
      false,
    );
    expect(
      (historyOwner.body as { action: string }[]).some(({ action }) => action === 'health_log.incident_create'),
    ).toBe(true);

    // Erasure wipes all health_incident_revisions, health_incidents and participant_ticks via erase_registration_protected()
    // and scrubs all Participant-targeted health_log.* audit entries, leaving other Registrations' logs intact
    const otherReg = await submitRegistration(app(), organisationId, campId, {
      turnusId,
      answers: { guardianEmail: OTHER_GUARDIAN },
      children: [{ firstName: 'Lukáš', lastName: 'Cizí', birthDate: '2016-01-01' }],
    });
    const [otherChild] = await query<{ id: string }>(`SELECT id FROM participants WHERE registration_id = $1`, [
      otherReg.id,
    ]);
    const otherChildId = otherChild?.id ?? '';

    const otherIncident = await http()
      .post(`/api/turnusy/${turnusId}/health-incidents`)
      .set(healthWriter)
      .send({
        participantId: otherChildId,
        occurredAt: '2027-07-05T10:30:00Z',
        description: 'Jina rodina zustava',
        procedure: 'Naplast',
        signature: 'Zdravotnik',
      })
      .expect(201);

    await expectPermission(['health', 'write'], organisationId, (headers) =>
      http().post(`/api/health-incidents/${incidentId}/cancel`).set(headers).send({ reason: 'Test storno' }),
    );
    await expectPermission(['health', 'write'], organisationId, (headers) =>
      http().post(`/api/ticks/${tickId}/cancel`).set(headers).send({ reason: 'Test storno' }),
    );

    const erasedRevisionIds = (
      await query<{ id: string }>(
        `SELECT r.id FROM health_incident_revisions r JOIN health_incidents i ON i.id = r.incident_id WHERE i.participant_id = ANY($1)`,
        [childIds],
      )
    ).map(({ id }) => id);

    expect(erasedRevisionIds.length).toBeGreaterThan(0);

    await http().post(`/api/registrations/${registrationId}/erase`).set(owner).expect(204);

    expect(await query(`SELECT id FROM health_incidents WHERE participant_id = ANY($1)`, [childIds])).toEqual([]);
    expect(await query(`SELECT id FROM health_incident_revisions WHERE id = ANY($1)`, [erasedRevisionIds])).toEqual([]);
    expect(await query(`SELECT id FROM participant_ticks WHERE participant_id = ANY($1)`, [childIds])).toEqual([]);
    expect(await query(`SELECT id FROM health_incidents WHERE id = $1`, [otherIncident.body.id])).toHaveLength(1);

    const scrubbedAudit = await query<{
      action: string;
      changes: unknown;
      encrypted_fields: string[];
      ip_address: string | null;
    }>(
      `SELECT action, changes, encrypted_fields, ip_address FROM audit_entries WHERE target_id = ANY($1) AND action LIKE 'health_log.%'`,
      [childIds],
    );

    expect(scrubbedAudit.length).toBeGreaterThan(0);

    for (const row of scrubbedAudit) {
      expect(row.changes).toBeNull();
      expect(row.encrypted_fields).toEqual([]);
      expect(row.ip_address).toBeNull();
    }
  });

  it('deduplicates retried incident and Tick creates by client id and rejects stale incident corrections', async () => {
    const incidentId = '0196e1a2-7b3c-7d4e-8f5a-1234567890ab';
    const tickId = '0196e1a2-7b3c-7d4e-8f5a-1234567890ac';

    const incidentBody = {
      id: incidentId,
      participantId: childIds[0],
      occurredAt: '2027-07-05T11:00:00Z',
      description: 'Odřené koleno na hřišti',
      procedure: 'Vyčištěno, přelepeno',
      signature: 'MUDr. Jana Zdravotnice',
      guardianDescription: 'Drobné odření kolene, ošetřeno na ošetřovně.',
      visibleToGuardians: true,
      notifyGuardians: true,
    };

    const firstIncident = await http()
      .post(`/api/turnusy/${turnusId}/health-incidents`)
      .set(healthWriter)
      .send(incidentBody)
      .expect(201);

    const retryIncident = await http()
      .post(`/api/turnusy/${turnusId}/health-incidents`)
      .set(healthWriter)
      .send(incidentBody)
      .expect(201);

    expect(retryIncident.body.id).toBe(incidentId);
    expect(retryIncident.body).toEqual(firstIncident.body);

    // Only one row, one revision, one create audit entry, and one round of guardian emails (2 guardians)
    expect(await query(`SELECT id FROM health_incidents WHERE id = $1`, [incidentId])).toHaveLength(1);
    expect(await query(`SELECT id FROM health_incident_revisions WHERE incident_id = $1`, [incidentId])).toHaveLength(
      1,
    );
    expect(
      await query(`SELECT id FROM audit_entries WHERE action = 'health_log.incident_create' AND target_id = $1`, [
        childIds[0],
      ]),
    ).toHaveLength(1);

    await jobs().drain();
    expect(mail().sent).toHaveLength(2);

    // Reusing the same id for a different Participant fails with 409 health_log_id_conflict
    const wrongParticipant = await http()
      .post(`/api/turnusy/${turnusId}/health-incidents`)
      .set(healthWriter)
      .send({ ...incidentBody, participantId: childIds[1] })
      .expect(409);

    expect(wrongParticipant.body.code).toBe('health_log_id_conflict');

    // Reusing the same id from another Organisation fails with 409 without leaking the original row
    const otherOrgId = await createOrganisation(app(), { status: 'approved' });
    const otherCampId = await createCamp(app(), otherOrgId, 'Druhý tábor', 'druhy-tabor');
    const otherOwner = (await createAdmin(app(), { memberOf: [otherOrgId], owner: true })).headers(otherOrgId);
    const otherSubmitted = await submitRegistration(app(), otherOrgId, otherCampId, {
      answers: { guardianEmail: OTHER_GUARDIAN },
      children: [{ firstName: 'Karel', lastName: 'Jiny', birthDate: '2016-05-01' }],
    });
    const [otherParticipant] = await query<{ id: string }>(`SELECT id FROM participants WHERE registration_id = $1`, [
      otherSubmitted.id,
    ]);
    const [otherRegRow] = await query<{ turnus_id: string }>(`SELECT turnus_id FROM registrations WHERE id = $1`, [
      otherSubmitted.id,
    ]);

    const crossOrgConflict = await http()
      .post(`/api/turnusy/${otherRegRow?.turnus_id}/health-incidents`)
      .set(otherOwner)
      .send({
        ...incidentBody,
        participantId: otherParticipant?.id,
        visibleToGuardians: false,
        guardianDescription: null,
        notifyGuardians: false,
      })
      .expect(409);

    expect(crossOrgConflict.body.code).toBe('health_log_id_conflict');

    // Retrying a Tick create with the same client id returns the same Tick and sequence number without duplicating
    const tickBody = {
      id: tickId,
      participantId: childIds[0],
      side: 'front',
      xPct: 42.5,
      yPct: 68.25,
      removalStatus: 'removed_whole',
      foundAt: '2027-07-05T11:30:00Z',
      note: 'Vytaženo celé pinzetou',
    };

    const firstTick = await http().post(`/api/turnusy/${turnusId}/ticks`).set(healthWriter).send(tickBody).expect(201);

    const retryTick = await http().post(`/api/turnusy/${turnusId}/ticks`).set(healthWriter).send(tickBody).expect(201);

    expect(retryTick.body).toEqual(firstTick.body);
    expect(retryTick.body.sequenceNumber).toBe(1);
    expect(await query(`SELECT id FROM participant_ticks WHERE participant_id = $1`, [childIds[0]])).toHaveLength(1);

    // Optimistic concurrency on corrections: revision 1 -> 2 succeeds, then stale expectedRevisionNumber=1 returns 409
    const corrected = await http()
      .patch(`/api/health-incidents/${incidentId}`)
      .set(healthWriter)
      .send({
        expectedRevisionNumber: 1,
        occurredAt: '2027-07-05T11:00:00Z',
        description: 'Odřené pravé koleno na hřišti',
        procedure: 'Vyčištěno, přelepeno náplastí',
        signature: 'MUDr. Jana Zdravotnice',
        guardianDescription: 'Drobné odření kolene, ošetřeno na ošetřovně.',
        visibleToGuardians: true,
        notifyGuardians: false,
      })
      .expect(200);

    expect(corrected.body.revisionCount).toBe(2);

    const stale = await http()
      .patch(`/api/health-incidents/${incidentId}`)
      .set(healthWriter)
      .send({
        expectedRevisionNumber: 1,
        occurredAt: '2027-07-05T11:00:00Z',
        description: 'Zastaralý přepis',
        procedure: 'Zastaralý postup',
        signature: 'MUDr. Jana Zdravotnice',
        guardianDescription: 'Zastaralé',
        visibleToGuardians: true,
        notifyGuardians: false,
      })
      .expect(409);

    expect(stale.body.code).toBe('health_incident_stale');
    expect(await query(`SELECT id FROM health_incident_revisions WHERE incident_id = $1`, [incidentId])).toHaveLength(
      2,
    );
  });
});
