import { beforeEach, describe, expect, it } from 'vitest';

import type {
  AttendanceConfirmation,
  BulkIssueAttendanceConfirmationsResponse,
  GeneratedPdfJob,
  TurnusAttendanceConfirmations,
} from '@repo/schema/documents';
import type { GuardianRegistration } from '@repo/schema/portal';
import type { RegistrationDetail } from '@repo/schema/registrations';
import { ACCESS_HEADERS } from '@repo/schema/shared';

import {
  createAdmin,
  createCamp,
  createGuardianSession,
  createOrganisation,
  submitRegistration,
  type RequestHeaders,
} from '../../../testing/fixtures.ts';
import { createOperator } from '../../../testing/operator.ts';
import { withClient } from '../../../testing/services/postgres.ts';
import { useTestApp } from '../../../testing/test-app.ts';

const VALID_INVOICE = {
  companyName: 'Zkušební firma s.r.o.',
  ico: '27082440',
  dic: 'CZ27082440',
  street: 'Hlavní 10',
  city: 'Praha',
  postcode: '110 00',
  email: 'fakturace@example.com',
  note: null,
  invoicedOn: null,
  invoiceNumber: null,
};

describe('Confirmation documents (Potvrzení o přihlášení and admin Potvrzení o účasti)', () => {
  const testApp = useTestApp();
  const { app, http, clock, database, jobs, mail, pdfs, expectIsolated, expectPermission } = testApp;

  let organisationId: string;
  let campId: string;
  let turnusId: string;
  let owner: RequestHeaders;
  let guardian: RequestHeaders;
  let registrationId: string;
  let participantId: string;

  const query = <T>(sql: string, values: unknown[] = []) =>
    withClient(database().ownerUrl, async (client) => (await client.query(sql, values)).rows as T[]);

  const setCampSettings = async (patch: Record<string, unknown>) => {
    await http().patch(`/api/camps/${campId}`).set(owner).send(patch).expect(200);
  };

  const recordPayment = async (regId: string, amount: number, payer: 'guardian' | 'company' = 'guardian') => {
    await http()
      .post(`/api/registrations/${regId}/payments`)
      .set(owner)
      .send({ kind: 'payment', amount, paidOn: '2027-06-05', payer, note: '' })
      .expect(201);
  };

  const setInvoiceRequest = async (regId: string, amount: number) => {
    await http()
      .put(`/api/registrations/${regId}/invoice-request`)
      .set(owner)
      .send({ ...VALID_INVOICE, amount })
      .expect(200);
  };

  beforeEach(async () => {
    clock().set(new Date('2027-06-10T10:00:00Z'));
    organisationId = await createOrganisation(app());
    campId = await createCamp(app(), organisationId, 'Lesní tábor', 'lesni-tabor');
    owner = (await createAdmin(app(), { memberOf: [organisationId], owner: true })).headers(organisationId);
    await setCampSettings({ modules: { generatedDocuments: true, invoiceRequests: true } });

    const submitted = await submitRegistration(app(), organisationId, campId, {
      secondGuardian: true,
    });
    registrationId = submitted.id;
    const rows = await query<{ id: string }>(
      'SELECT id FROM participants WHERE registration_id = $1 ORDER BY position',
      [registrationId],
    );
    participantId = rows[0]?.id ?? '';
    turnusId =
      (await query<{ turnus_id: string }>('SELECT turnus_id FROM registrations WHERE id = $1', [registrationId]))[0]
        ?.turnus_id ?? '';
    guardian = (await createGuardianSession(app(), organisationId, 'jana.testovaci@example.com')).headers;

    await jobs().drain();
    pdfs().rendered.length = 0;
    mail().sent.length = 0;
  });

  it('unlocks Potvrzení o přihlášení once the Guardian share is paid (even with unpaid company invoice) and enforces all 403 gates', async () => {
    const portalUrl = `/api/portal/registrations/${registrationId}/participants/${participantId}/confirmations/registration_confirmation`;

    // 1. Unpaid -> 403 registration_confirmation_unpaid
    const unpaid = await http().post(portalUrl).set(guardian);
    expect(unpaid.status).toBe(403);
    expect(unpaid.body).toMatchObject({ code: 'registration_confirmation_unpaid' });

    // 2. Partial Invoice request (2 000 Kč company, 4 500 Kč guardian of 6 500 Kč total):
    //    Guardian pays 4 500 Kč while company has NOT paid -> unlocks immediately!
    await setInvoiceRequest(registrationId, 2000);
    await recordPayment(registrationId, 4500, 'guardian');

    const requested = await http().post(portalUrl).set(guardian);
    expect(requested.status).toBe(201);
    const createdJob = requested.body as GeneratedPdfJob;
    expect(createdJob).toMatchObject({ kind: 'registration_confirmation', status: 'pending', file: null });
    // Rendered asynchronously via BullMQ, never on the HTTP request.
    expect(pdfs().rendered).toHaveLength(0);

    await jobs().drain();
    expect(pdfs().rendered).toHaveLength(1);

    const polled = await http()
      .get(`/api/portal/registrations/${registrationId}/pdf-jobs/${createdJob.id}`)
      .set(guardian)
      .expect(200);
    const readyJob = polled.body as GeneratedPdfJob;
    expect(readyJob.status).toBe('ready');
    expect(readyJob.file?.url).toContain('/api/downloads/');
    expect((await http().get(readyJob.file?.url ?? '')).status).toBe(200);

    const html = pdfs().rendered[0] ?? '';
    // Honest registration + payment wording (no false attendance claim), legal identity + statutoryRepresentative,
    // "Vystaveno dne" without declension, Guardian share only + company invoice note.
    expect(html).toContain('Potvrzení o přihlášení a platbě');
    expect(html).toContain('je přihlášen na termín');
    expect(html).not.toContain('se zúčastnil');
    expect(html).toContain('Jana Testovací');
    expect(html).toContain('Vystaveno dne');
    expect(html).toContain('4\u00a0500 Kč');
    expect(html).toContain('Zkušební firma s.r.o.');
    expect(html).toContain('2\u00a0000 Kč');

    // 3. Camp switches guardianRegistrationConfirmationEnabled off -> 403 registration_confirmation_disabled
    //    Also verify an already-queued guardian job fails cleanly if the toggle is switched off before it runs.
    pdfs().rendered.length = 0;
    const queuedBeforeOff = (await http().post(portalUrl).set(guardian).expect(201)).body as GeneratedPdfJob;
    await setCampSettings({ guardianRegistrationConfirmationEnabled: false });
    await jobs().drain();
    expect(pdfs().rendered).toHaveLength(0);
    expect(
      (
        (await http().get(`/api/portal/registrations/${registrationId}/pdf-jobs/${queuedBeforeOff.id}`).set(guardian))
          .body as GeneratedPdfJob
      ).status,
    ).toBe('failed');

    const portalWhileOff = (await http().get(`/api/portal/registrations/${registrationId}`).set(guardian).expect(200))
      .body as GuardianRegistration;
    expect(portalWhileOff.camp.registrationConfirmationEnabled).toBe(false);

    const disabled = await http().post(portalUrl).set(guardian);
    expect(disabled.status).toBe(403);
    expect(disabled.body).toMatchObject({ code: 'registration_confirmation_disabled' });

    // Re-enable toggle; 100% invoiced to company -> 403 registration_confirmation_zero_share
    await setCampSettings({ guardianRegistrationConfirmationEnabled: true });
    await setInvoiceRequest(registrationId, 6500);
    const zeroShare = await http().post(portalUrl).set(guardian);
    expect(zeroShare.status).toBe(403);
    expect(zeroShare.body).toMatchObject({ code: 'registration_confirmation_zero_share' });

    // 4. Cancelled Participant -> 403 participant_cancelled
    await setInvoiceRequest(registrationId, 2000);
    await http()
      .post(`/api/registrations/${registrationId}/cancel`)
      .set(owner)
      .send({ participantIds: [participantId] })
      .expect(200);
    const cancelled = await http().post(portalUrl).set(guardian);
    expect(cancelled.status).toBe(403);
    expect(cancelled.body).toMatchObject({ code: 'participant_cancelled' });
  });

  it('issues, edits, emails to both Guardians, and revokes Potvrzení o účasti with immediate PDF updates and note-free audit diffs', async () => {
    const guardianPdfUrl = `/api/portal/registrations/${registrationId}/participants/${participantId}/confirmations/attendance_confirmation`;

    // Before issuance -> 403 attendance_confirmation_not_issued
    const beforeIssue = await http().post(guardianPdfUrl).set(guardian);
    expect(beforeIssue.status).toBe(403);
    expect(beforeIssue.body).toMatchObject({ code: 'attendance_confirmation_not_issued' });

    // Admin issues with custom 1-week dates, custom amount and custom note
    const secretNote = 'Odjel o týden dříve z rodinných důvodů.';
    const issued = await http()
      .put(`/api/participants/${participantId}/attendance-confirmation`)
      .set(owner)
      .send({
        fromDate: '2027-07-04',
        toDate: '2027-07-11',
        amountCzk: 3250,
        note: secretNote,
      })
      .expect(200);
    const created = issued.body as AttendanceConfirmation;
    expect(created).toMatchObject({
      participantId,
      fromDate: '2027-07-04',
      toDate: '2027-07-11',
      amountCzk: 3250,
      note: secretNote,
    });

    // Audit entry targets Participant and NEVER stores plaintext `note`
    const auditRows = await query<{ action: string; target_type: string; target_id: string; changes: unknown }>(
      `SELECT action, target_type, target_id, changes FROM audit_entries WHERE action = 'attendance_confirmation.upsert'`,
    );
    expect(auditRows).toHaveLength(1);
    expect(auditRows[0]).toMatchObject({
      action: 'attendance_confirmation.upsert',
      target_type: 'participant',
      target_id: participantId,
    });
    expect(JSON.stringify(auditRows[0]?.changes)).not.toContain(secretNote);
    expect(JSON.stringify(auditRows[0]?.changes)).toContain('hasNote');

    // Visible on both admin RegistrationDetail and GuardianRegistration
    const adminDetail = (await http().get(`/api/registrations/${registrationId}`).set(owner).expect(200))
      .body as RegistrationDetail;
    expect(adminDetail.participants[0]?.attendanceConfirmation).toMatchObject({
      fromDate: '2027-07-04',
      toDate: '2027-07-11',
      amountCzk: 3250,
      note: secretNote,
    });
    const portalDetail = (await http().get(`/api/portal/registrations/${registrationId}`).set(guardian).expect(200))
      .body as GuardianRegistration;
    expect(portalDetail.participants[0]?.attendanceConfirmation).toMatchObject({
      fromDate: '2027-07-04',
      toDate: '2027-07-11',
      amountCzk: 3250,
    });

    // Guardian downloads PDF asynchronously
    const job1 = (await http().post(guardianPdfUrl).set(guardian).expect(201)).body as GeneratedPdfJob;
    await jobs().drain();
    const html1 = pdfs().rendered[0] ?? '';
    expect(html1).toContain('Potvrzení o účasti');
    expect(html1).toContain('4. 7. 2027 - 11. 7. 2027');
    expect(html1).toContain('3\u00a0250 Kč');
    expect(html1).toContain(secretNote);
    expect(html1).toContain('Vystaveno dne');
    expect(
      (
        (await http().get(`/api/portal/registrations/${registrationId}/pdf-jobs/${job1.id}`).set(guardian))
          .body as GeneratedPdfJob
      ).status,
    ).toBe('ready');

    // Editing updates the generated PDF immediately (e.g., omitting amount for 100% company invoice case)
    await http()
      .put(`/api/participants/${participantId}/attendance-confirmation`)
      .set(owner)
      .send({
        fromDate: '2027-07-04',
        toDate: '2027-07-17',
        amountCzk: null,
        note: null,
      })
      .expect(200);

    pdfs().rendered.length = 0;
    await http().post(guardianPdfUrl).set(guardian).expect(201);
    await jobs().drain();
    const html2 = pdfs().rendered[0] ?? '';
    expect(html2).toContain('4. 7. 2027 - 17. 7. 2027');
    expect(html2).not.toContain('Uhrazená částka');
    expect(html2).not.toContain(secretNote);

    // 1-click "Poslat rodičům e-mailem" sends PDF attachment to BOTH legal Guardians
    await http().post(`/api/participants/${participantId}/attendance-confirmation/email`).set(owner).expect(204);
    await jobs().drain();
    expect(mail().sent).toHaveLength(2);
    expect(
      mail()
        .sent.map((message) => message.to[0])
        .sort(),
    ).toEqual(['jana.testovaci@example.com', 'petr.testovaci@example.com']);
    for (const message of mail().sent) {
      expect(message.attachments).toEqual([
        expect.objectContaining({
          contentType: 'application/pdf',
          filename: expect.stringContaining('potvrzeni-ucasti-'),
        }),
      ]);
    }

    // Camp switching attendance_confirmation email off returns 409
    await http()
      .put(`/api/camps/${campId}/email-texts/attendance_confirmation`)
      .set(owner)
      .send({ subject: 'Potvrzení', text: 'V příloze.', enabled: false })
      .expect(200);
    const emailOff = await http().post(`/api/participants/${participantId}/attendance-confirmation/email`).set(owner);
    expect(emailOff.status).toBe(409);
    expect(emailOff.body).toMatchObject({ code: 'attendance_confirmation_email_disabled' });

    // Revoking hides it from Guardian again
    await http().delete(`/api/participants/${participantId}/attendance-confirmation`).set(owner).expect(204);
    expect((await http().post(guardianPdfUrl).set(guardian)).status).toBe(403);
    expect(
      await query(`SELECT id FROM audit_entries WHERE action = 'attendance_confirmation.delete' AND target_id = $1`, [
        participantId,
      ]),
    ).toHaveLength(1);
  });

  it('bulk-issues Potvrzení o účasti for selected Registered Participants, skipping Cancelled and unselected ones, with audit entries', async () => {
    // Second registration with 2 siblings on the same Turnus: cancel one of them, leave one active
    const second = await submitRegistration(app(), organisationId, campId, {
      turnusId,
      children: [
        { firstName: 'Adam', lastName: 'Druhý', birthDate: '2016-05-01' },
        { firstName: 'Bára', lastName: 'Druhá', birthDate: '2018-06-02' },
      ],
    });
    const secondRows = await query<{ id: string }>(
      'SELECT id FROM participants WHERE registration_id = $1 ORDER BY position',
      [second.id],
    );
    const activeSiblingId = secondRows[0]?.id ?? '';
    const cancelledSiblingId = secondRows[1]?.id ?? '';

    // Third registration: active on the same Turnus, left unselected by admin
    const third = await submitRegistration(app(), organisationId, campId, {
      turnusId,
      children: [{ firstName: 'Cyril', lastName: 'Třetí', birthDate: '2017-01-10' }],
    });
    const unselectedId =
      (await query<{ id: string }>('SELECT id FROM participants WHERE registration_id = $1', [third.id]))[0]?.id ?? '';

    await http()
      .post(`/api/registrations/${second.id}/participants/${cancelledSiblingId}/cancel`)
      .set(owner)
      .expect(200);
    // Partial invoice on first registration (2 000 Kč of 6 500 Kč -> 4 500 Kč guardian share) and guardian pays it.
    // Second registration stays UNPAID to verify bulk issuance never certifies unpaid amounts.
    await setInvoiceRequest(registrationId, 2000);
    await recordPayment(registrationId, 4500, 'guardian');

    // Hand-issue a custom 1-week confirmation on fourth registration to verify bulk skips already-issued rows.
    const fourth = await submitRegistration(app(), organisationId, campId, {
      turnusId,
      children: [{ firstName: 'Dana', lastName: 'Čtvrtá', birthDate: '2017-03-15' }],
    });
    const customIssuedId =
      (await query<{ id: string }>('SELECT id FROM participants WHERE registration_id = $1', [fourth.id]))[0]?.id ?? '';
    await recordPayment(fourth.id, 6500, 'guardian');
    await http()
      .put(`/api/participants/${customIssuedId}/attendance-confirmation`)
      .set(owner)
      .send({ fromDate: '2027-07-04', toDate: '2027-07-10', amountCzk: 3000, note: 'Zkrácený pobyt' })
      .expect(200);

    // List overview excludes Cancelled sibling and reports guardianPaidInFull per participant
    const listRes = await http().get(`/api/turnusy/${turnusId}/attendance-confirmations`).set(owner).expect(200);
    const overview = listRes.body as TurnusAttendanceConfirmations;
    const listedIds = overview.participants.map(({ participantId: id }) => id);
    expect(listedIds).toContain(participantId);
    expect(listedIds).toContain(activeSiblingId);
    expect(listedIds).toContain(unselectedId);
    expect(listedIds).toContain(customIssuedId);
    expect(listedIds).not.toContain(cancelledSiblingId);
    expect(overview.participants.find((p) => p.participantId === participantId)).toMatchObject({
      calculatedGuardianShareCzk: 4500,
      guardianPaidInFull: true,
    });
    expect(overview.participants.find((p) => p.participantId === activeSiblingId)).toMatchObject({
      guardianPaidInFull: false,
    });

    // Bulk issue selects paid participantId, unpaid activeSiblingId, already-issued customIssuedId, and cancelledSiblingId:
    // skips cancelled, unselected, and already-issued customIssuedId; omits amount (null) on unpaid activeSiblingId.
    const bulkRes = await http()
      .post(`/api/turnusy/${turnusId}/attendance-confirmations/bulk`)
      .set(owner)
      .send({ participantIds: [participantId, activeSiblingId, customIssuedId, cancelledSiblingId] })
      .expect(200);
    const bulk = bulkRes.body as BulkIssueAttendanceConfirmationsResponse;
    expect(bulk.issued).toBe(2);
    expect(bulk.confirmations.map((c) => c.participantId).sort()).toEqual([participantId, activeSiblingId].sort());
    expect(bulk.confirmations.find((c) => c.participantId === participantId)?.amountCzk).toBe(4500);
    expect(bulk.confirmations.find((c) => c.participantId === activeSiblingId)?.amountCzk).toBeNull();

    // Hand-edited confirmation on customIssuedId remained untouched
    const afterBulkDetail = (await http().get(`/api/registrations/${fourth.id}`).set(owner).expect(200))
      .body as RegistrationDetail;
    expect(afterBulkDetail.participants[0]?.attendanceConfirmation).toMatchObject({
      fromDate: '2027-07-04',
      toDate: '2027-07-10',
      amountCzk: 3000,
      note: 'Zkrácený pobyt',
    });

    // Explicit overwrite: true allows re-issuing an existing row when intentionally requested
    const overwriteRes = await http()
      .post(`/api/turnusy/${turnusId}/attendance-confirmations/bulk`)
      .set(owner)
      .send({ participantIds: [customIssuedId], overwrite: true })
      .expect(200);
    expect((overwriteRes.body as BulkIssueAttendanceConfirmationsResponse).confirmations[0]).toMatchObject({
      participantId: customIssuedId,
      amountCzk: 6500,
      note: 'Zkrácený pobyt',
    });

    // Unselected & cancelled have no rows; audit entries written for the 2 newly issued Participants
    expect(
      await query('SELECT participant_id FROM attendance_confirmations WHERE participant_id = ANY($1)', [
        [unselectedId, cancelledSiblingId],
      ]),
    ).toEqual([]);
    expect(
      await query(
        `SELECT target_id FROM audit_entries WHERE action = 'attendance_confirmation.upsert' AND target_id = ANY($1)`,
        [[participantId, activeSiblingId]],
      ),
    ).toHaveLength(2);
  });

  it('enforces permissions, tenant isolation, and family isolation across all confirmation endpoints', async () => {
    await recordPayment(registrationId, 6500, 'guardian');
    await http()
      .put(`/api/participants/${participantId}/attendance-confirmation`)
      .set(owner)
      .send({ fromDate: '2027-07-04', toDate: '2027-07-17', amountCzk: 6500, note: null })
      .expect(200);

    // Registrations: read CAN download both PDFs and list Turnus confirmations
    await expectPermission(['registrations', 'read'], organisationId, (headers) =>
      http().post(`/api/participants/${participantId}/confirmations/registration_confirmation`).set(headers),
    );
    await expectPermission(['registrations', 'read'], organisationId, (headers) =>
      http().post(`/api/participants/${participantId}/confirmations/attendance_confirmation`).set(headers),
    );
    await expectPermission(['registrations', 'read'], organisationId, (headers) =>
      http().get(`/api/turnusy/${turnusId}/attendance-confirmations`).set(headers),
    );

    // Registrations: read gets 403 on issuing/editing/bulk/emailing/deleting
    await expectPermission(['registrations', 'write'], organisationId, (headers) =>
      http()
        .put(`/api/participants/${participantId}/attendance-confirmation`)
        .set(headers)
        .send({ fromDate: '2027-07-04', toDate: '2027-07-17', amountCzk: 6500, note: null }),
    );
    await expectPermission(['registrations', 'write'], organisationId, (headers) =>
      http()
        .post(`/api/turnusy/${turnusId}/attendance-confirmations/bulk`)
        .set(headers)
        .send({ participantIds: [participantId] }),
    );
    await expectPermission(['registrations', 'write'], organisationId, (headers) =>
      http().post(`/api/participants/${participantId}/attendance-confirmation/email`).set(headers),
    );

    const readOnly = (
      await createAdmin(app(), {
        memberOf: [organisationId],
        permissions: { registrations: 'read', health: 'write' },
      })
    ).headers(organisationId);
    expect(
      (await http().delete(`/api/participants/${participantId}/attendance-confirmation`).set(readOnly)).status,
    ).toBe(403);

    // Tenant isolation on admin endpoints
    const otherOrganisationId = await createOrganisation(app(), { subdomain: 'druha' });
    const otherOwner = (await createAdmin(app(), { memberOf: [otherOrganisationId], owner: true })).headers(
      otherOrganisationId,
    );

    await expectIsolated(() =>
      http().post(`/api/participants/${participantId}/confirmations/registration_confirmation`).set(otherOwner),
    );
    await expectIsolated(() =>
      http()
        .put(`/api/participants/${participantId}/attendance-confirmation`)
        .set(otherOwner)
        .send({ fromDate: '2027-07-04', toDate: '2027-07-17', amountCzk: 6500, note: null }),
    );
    await expectIsolated(() =>
      http()
        .post(`/api/turnusy/${turnusId}/attendance-confirmations/bulk`)
        .set(otherOwner)
        .send({ participantIds: [participantId] }),
    );
    await expectIsolated(() => http().get(`/api/turnusy/${turnusId}/attendance-confirmations`).set(otherOwner));
    await expectIsolated(() =>
      http().delete(`/api/participants/${participantId}/attendance-confirmation`).set(otherOwner),
    );
    await expectIsolated(() =>
      http().post(`/api/participants/${participantId}/attendance-confirmation/email`).set(otherOwner),
    );

    // Family isolation: another guardian in the same Organisation gets 404
    const otherGuardian = (await createGuardianSession(app(), organisationId, 'cizi.rodic@example.com')).headers;
    expect(
      (
        await http()
          .post(
            `/api/portal/registrations/${registrationId}/participants/${participantId}/confirmations/registration_confirmation`,
          )
          .set(otherGuardian)
      ).status,
    ).toBe(404);
    expect(
      (
        await http()
          .post(
            `/api/portal/registrations/${registrationId}/participants/${participantId}/confirmations/attendance_confirmation`,
          )
          .set(otherGuardian)
      ).status,
    ).toBe(404);

    // Support access: Platform operator under a read-only grant can list Turnus confirmations,
    // gets 403 permission_denied on write-permission routes, and 403 support_read_only on read-permission POST routes.
    const operator = (await createOperator(testApp)).headers;
    const asOperator = { ...operator, [ACCESS_HEADERS.organisation]: organisationId };
    await http().post('/api/support-access').set(owner).send({ hours: 2 }).expect(201);
    await http().post('/api/support-access/enter').set(asOperator).expect(204);

    expect((await http().get(`/api/turnusy/${turnusId}/attendance-confirmations`).set(asOperator)).status).toBe(200);
    for (const response of [
      await http()
        .put(`/api/participants/${participantId}/attendance-confirmation`)
        .set(asOperator)
        .send({ fromDate: '2027-07-04', toDate: '2027-07-17', amountCzk: 6500, note: null }),
      await http().delete(`/api/participants/${participantId}/attendance-confirmation`).set(asOperator),
      await http()
        .post(`/api/turnusy/${turnusId}/attendance-confirmations/bulk`)
        .set(asOperator)
        .send({ participantIds: [participantId] }),
      await http().post(`/api/participants/${participantId}/attendance-confirmation/email`).set(asOperator),
    ]) {
      expect(response.status).toBe(403);
      expect(response.body).toMatchObject({ code: 'permission_denied' });
    }
    const readPermPost = await http()
      .post(`/api/participants/${participantId}/confirmations/attendance_confirmation`)
      .set(asOperator);
    expect(readPermPost.status).toBe(403);
    expect(readPermPost.body).toMatchObject({ code: 'support_read_only' });
  });

  it('deletes attendance_confirmations and scrubs all attendance_confirmation.* audit entries on Registration Erasure', async () => {
    await http()
      .put(`/api/participants/${participantId}/attendance-confirmation`)
      .set(owner)
      .send({ fromDate: '2027-07-04', toDate: '2027-07-17', amountCzk: 6500, note: 'Poznámka ke smazání' })
      .expect(200);
    await http().post(`/api/participants/${participantId}/attendance-confirmation/email`).set(owner).expect(204);
    await http()
      .post(`/api/participants/${participantId}/confirmations/attendance_confirmation`)
      .set(owner)
      .expect(201);
    await jobs().drain();

    expect(
      await query('SELECT id FROM attendance_confirmations WHERE participant_id = $1', [participantId]),
    ).toHaveLength(1);

    await http().post(`/api/registrations/${registrationId}/erase`).set(owner).expect(204);

    // Confirmation row and generated PDF jobs deleted
    expect(await query('SELECT id FROM attendance_confirmations WHERE participant_id = $1', [participantId])).toEqual(
      [],
    );
    expect(await query('SELECT id FROM generated_pdf_jobs WHERE participant_id = $1', [participantId])).toEqual([]);

    // All attendance_confirmation.* audit entries scrubbed (changes & ip_address NULL)
    const scrubbed = await query<{ action: string; changes: unknown; ip_address: string | null }>(
      `SELECT action, changes, ip_address FROM audit_entries WHERE action LIKE 'attendance_confirmation.%' AND target_id = $1`,
      [participantId],
    );
    expect(scrubbed.length).toBeGreaterThanOrEqual(2);
    for (const entry of scrubbed) {
      expect(entry.changes).toBeNull();
      expect(entry.ip_address).toBeNull();
    }
  });
});
