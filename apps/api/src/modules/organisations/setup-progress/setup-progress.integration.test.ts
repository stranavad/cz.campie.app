import { beforeEach, describe, expect, it } from 'vitest';

import { ACCESS_HEADERS } from '@repo/schema/shared';

import { createAdmin, createCamp, createOrganisation, OPEN_TURNUS, signIn } from '../../../testing/fixtures.ts';
import { RGBA_PNG } from '../../../testing/images.ts';
import { useTestApp } from '../../../testing/test-app.ts';

type Admin = Awaited<ReturnType<typeof createAdmin>>;

const SEASONAL_EMPTY = { consents: false, documents: false, members: false };

const SAMPLE_CONSENT = {
  title: 'Provozní souhlasy',
  introduction: 'Souhlasy pro účast na táboře.',
  withdrawable: false,
  fileId: null,
  items: [
    { id: '01900000-0000-7000-8000-000000000001', kind: 'must_agree' as const, text: 'Souhlasím s táborovým řádem.' },
  ],
};

const SAMPLE_DOCUMENT_TYPE = {
  kind: 'requirement' as const,
  name: 'Posudek o zdravotní způsobilosti',
  description: 'Potvrzení od dětského lékaře.',
  dueDate: null,
  health: true,
  turnusIds: [],
};

describe('setup progress', () => {
  const { app, http, clock, expectPermission } = useTestApp();

  let organisationId: string;
  let campId: string;
  let owner: Admin;

  beforeEach(async () => {
    organisationId = await createOrganisation(app());
    campId = await createCamp(app(), organisationId, 'Letní tábor');
    owner = await createAdmin(app(), { memberOf: [organisationId], owner: true });
  });

  const progress = async (admin = owner, of = organisationId) =>
    (await http().get('/api/setup-progress').set(admin.headers(of)).expect(200)).body as unknown;

  const setBankAccount = (admin = owner, of = organisationId) =>
    http()
      .patch('/api/organisation-settings')
      .set(admin.headers(of))
      .send({ bankAccount: '35-1000000005/0300' })
      .expect(200);

  const setCampDetails = (body: object, to = campId, admin = owner, of = organisationId) =>
    http().patch(`/api/camps/${to}`).set(admin.headers(of)).send(body).expect(200);

  const uploadCampPhoto = (to = campId, admin = owner, of = organisationId) =>
    http()
      .put(`/api/camps/${to}/photo`)
      .set(admin.headers(of))
      .attach('file', RGBA_PNG, { filename: 'tabor.png', contentType: 'image/png' })
      .expect(200);

  const addTurnus = (to = campId, admin = owner, of = organisationId) =>
    http().post(`/api/camps/${to}/turnusy`).set(admin.headers(of)).send(OPEN_TURNUS).expect(201);

  const publishForm = (campOf = campId, admin = owner, of = organisationId) =>
    http().post(`/api/camps/${campOf}/registration-form/versions`).set(admin.headers(of)).expect(201);

  const completeWizard = (campOf = campId, admin = owner, of = organisationId) =>
    http().post(`/api/camps/${campOf}/complete-setup-wizard`).set(admin.headers(of)).expect(200);

  const addConsent = (campOf = campId, admin = owner, of = organisationId) =>
    http().post(`/api/camps/${campOf}/consents`).set(admin.headers(of)).send(SAMPLE_CONSENT).expect(201);

  const addDocumentType = (campOf = campId, admin = owner, of = organisationId) =>
    http().post(`/api/camps/${campOf}/document-types`).set(admin.headers(of)).send(SAMPLE_DOCUMENT_TYPE).expect(201);

  const inviteColleague = (email: string, admin = owner, of = organisationId) =>
    http()
      .post('/api/invitations')
      .set(admin.headers(of))
      .send({
        email,
        permissions: { registrations: 'write', campSettings: 'read', health: 'none', oddily: 'none', vedouci: 'none' },
      })
      .expect(201);

  it('turns each step, and only that one, as the Organisation gains what it stands for', async () => {
    expect(await progress()).toEqual({
      bankAccount: false,
      campId,
      campDetails: false,
      turnus: false,
      registrationForm: false,
      wizardCompletedAt: null,
      seasonal: SEASONAL_EMPTY,
    });

    await setBankAccount();
    expect(await progress()).toEqual({
      bankAccount: true,
      campId,
      campDetails: false,
      turnus: false,
      registrationForm: false,
      wizardCompletedAt: null,
      seasonal: SEASONAL_EMPTY,
    });

    await setCampDetails({ description: 'Stanový tábor u řeky.' });
    expect(await progress()).toEqual({
      bankAccount: true,
      campId,
      campDetails: true,
      turnus: false,
      registrationForm: false,
      wizardCompletedAt: null,
      seasonal: SEASONAL_EMPTY,
    });

    await addTurnus();
    expect(await progress()).toEqual({
      bankAccount: true,
      campId,
      campDetails: true,
      turnus: true,
      registrationForm: false,
      wizardCompletedAt: null,
      seasonal: SEASONAL_EMPTY,
    });

    await publishForm();
    expect(await progress()).toEqual({
      bankAccount: true,
      campId,
      campDetails: true,
      turnus: true,
      registrationForm: true,
      wizardCompletedAt: null,
      seasonal: SEASONAL_EMPTY,
    });

    const completedAt = new Date(clock().now().getTime() + 60_000);
    clock().set(completedAt);
    await completeWizard();
    expect(await progress()).toEqual({
      bankAccount: true,
      campId,
      campDetails: true,
      turnus: true,
      registrationForm: true,
      wizardCompletedAt: completedAt.toISOString(),
      seasonal: SEASONAL_EMPTY,
    });
  });

  it('tracks seasonal consents, documents and members status from live DB state', async () => {
    // A Consent or Document type while its module is off is not yet live for Guardians.
    await addConsent();
    await addDocumentType();
    expect(await progress()).toMatchObject({ seasonal: { consents: false, documents: false, members: false } });

    await setCampDetails({ modules: { consents: true } });
    expect(await progress()).toMatchObject({ seasonal: { consents: true, documents: false, members: false } });

    await setCampDetails({ modules: { documents: true } });
    expect(await progress()).toMatchObject({ seasonal: { consents: true, documents: true, members: false } });

    // Turning a module back off reflects immediately in seasonal status without deleting data.
    await setCampDetails({ modules: { consents: false } });
    expect(await progress()).toMatchObject({ seasonal: { consents: false, documents: true, members: false } });

    // An active invitation counts for members; once expired without another member it returns to false.
    await inviteColleague('hospodar@example.com');
    expect(await progress()).toMatchObject({ seasonal: { consents: false, documents: true, members: true } });

    clock().set(new Date(clock().now().getTime() + 8 * 24 * 60 * 60 * 1000));
    const freshHeaders = { ...(await signIn(app(), owner.id)), [ACCESS_HEADERS.organisation]: organisationId };
    expect((await http().get('/api/setup-progress').set(freshHeaders).expect(200)).body).toMatchObject({
      seasonal: { consents: false, documents: true, members: false },
    });

    // A second Organisation member marks members complete permanently.
    await createAdmin(app(), { memberOf: [organisationId] });
    expect((await http().get('/api/setup-progress').set(freshHeaders).expect(200)).body).toMatchObject({
      seasonal: { consents: false, documents: true, members: true },
    });
  });

  it('counts a photo or notification email as campDetails too', async () => {
    const photoOrgId = await createOrganisation(app());
    const photoCampId = await createCamp(app(), photoOrgId, 'Tábor s fotkou');
    const photoOwner = await createAdmin(app(), { memberOf: [photoOrgId], owner: true });

    await uploadCampPhoto(photoCampId, photoOwner, photoOrgId);
    expect(await progress(photoOwner, photoOrgId)).toMatchObject({ campId: photoCampId, campDetails: true });

    const emailOrgId = await createOrganisation(app());
    const emailCampId = await createCamp(app(), emailOrgId, 'Tábor s upozorněním');
    const emailOwner = await createAdmin(app(), { memberOf: [emailOrgId], owner: true });

    await setCampDetails({ notificationEmails: ['vedouci@example.com'] }, emailCampId, emailOwner, emailOrgId);
    expect(await progress(emailOwner, emailOrgId)).toMatchObject({ campId: emailCampId, campDetails: true });
  });

  it('allows completing all 5 Wave 1 steps while the Organisation is still pending approval', async () => {
    const pendingId = await createOrganisation(app(), { status: 'pending' });
    const pendingCampId = await createCamp(app(), pendingId, 'Čekající tábor');
    const pendingOwner = await createAdmin(app(), { memberOf: [pendingId], owner: true });

    await setBankAccount(pendingOwner, pendingId);
    await setCampDetails({ notificationEmails: [pendingOwner.email] }, pendingCampId, pendingOwner, pendingId);
    await addTurnus(pendingCampId, pendingOwner, pendingId);
    await publishForm(pendingCampId, pendingOwner, pendingId);
    await completeWizard(pendingCampId, pendingOwner, pendingId);

    expect(await progress(pendingOwner, pendingId)).toEqual({
      bankAccount: true,
      campId: pendingCampId,
      campDetails: true,
      turnus: true,
      registrationForm: true,
      wizardCompletedAt: expect.any(String),
      seasonal: SEASONAL_EMPTY,
    });
  });

  it('describes one Camp, the one closest to taking Registrations, and keeps a completed one selected', async () => {
    const laterCampId = await createCamp(app(), organisationId, 'Zimní tábor');

    // A Turnus here and a form there take no Registration: the older Camp is named, half done.
    await addTurnus(campId);
    await publishForm(laterCampId);
    expect(await progress()).toEqual({
      bankAccount: false,
      campId,
      campDetails: false,
      turnus: true,
      registrationForm: false,
      wizardCompletedAt: null,
      seasonal: SEASONAL_EMPTY,
    });

    await addTurnus(laterCampId);
    expect(await progress()).toEqual({
      bankAccount: false,
      campId: laterCampId,
      campDetails: false,
      turnus: true,
      registrationForm: true,
      wizardCompletedAt: null,
      seasonal: SEASONAL_EMPTY,
    });

    await completeWizard(laterCampId);
    await createCamp(app(), organisationId, 'Další nový tábor');
    expect(await progress()).toMatchObject({ campId: laterCampId, wizardCompletedAt: expect.any(String) });
  });

  it('names no Camp for an Organisation without one', async () => {
    const emptyId = await createOrganisation(app());
    const emptyOwner = await createAdmin(app(), { memberOf: [emptyId], owner: true });

    expect(await progress(emptyOwner, emptyId)).toEqual({
      bankAccount: false,
      campId: null,
      campDetails: false,
      turnus: false,
      registrationForm: false,
      wizardCompletedAt: null,
      seasonal: SEASONAL_EMPTY,
    });
  });

  it('needs Camp settings read', async () => {
    await expectPermission(['campSettings', 'read'], organisationId, (headers) =>
      http().get('/api/setup-progress').set(headers),
    );
  });

  it("never reflects another Organisation's bank account, Camp details, Turnusy, forms, seasonal items or wizard completion", async () => {
    const otherId = await createOrganisation(app());
    const otherCampId = await createCamp(app(), otherId, 'Cizí tábor');
    const otherOwner = await createAdmin(app(), { memberOf: [otherId], owner: true });

    await setBankAccount();
    await setCampDetails({
      description: 'Popis',
      notificationEmails: ['a@example.com'],
      modules: { consents: true, documents: true },
    });
    await addTurnus();
    await publishForm();
    await addConsent();
    await addDocumentType();
    await inviteColleague('kolega@example.com');
    await completeWizard();

    expect(await progress(otherOwner, otherId)).toEqual({
      bankAccount: false,
      campId: otherCampId,
      campDetails: false,
      turnus: false,
      registrationForm: false,
      wizardCompletedAt: null,
      seasonal: SEASONAL_EMPTY,
    });
  });
});
