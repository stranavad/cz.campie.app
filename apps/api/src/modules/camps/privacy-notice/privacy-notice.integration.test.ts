import { beforeEach, describe, expect, it } from 'vitest';

import { bootApp, PRODUCTION_ENV, restoreEnv } from '../../../testing/boot-app.ts';
import {
  createAdmin,
  createCamp,
  createGuardianSession,
  createOrganisation,
  organisationHost,
  submitRegistration,
  type RequestHeaders,
} from '../../../testing/fixtures.ts';
import { useTestApp } from '../../../testing/test-app.ts';
import { RegistrationFormService } from '../registration-form/services/registration-form.service.ts';

const GDPR_ID = '00000000-0000-7000-8000-00000000d001';
const DEFINITION = { standard: [{ key: 'birthNumber', state: 'optional' }], custom: [] };

describe('privacy notice', () => {
  const { app, http, jobs, mail, expectIsolated, expectPermission } = useTestApp();

  let organisationId: string;
  let campId: string;
  let owner: RequestHeaders;
  let host: string;

  beforeEach(async () => {
    organisationId = await createOrganisation(app(), { status: 'approved' });
    campId = await createCamp(app(), organisationId, 'Letní tábor', 'letni-tabor');
    owner = (await createAdmin(app(), { memberOf: [organisationId], owner: true })).headers(organisationId);
    host = await organisationHost(app(), organisationId);
  });

  const preview = (headers: RequestHeaders) => http().get(`/api/camps/${campId}/privacy-notice`).set(headers);
  const publicNotice = (on = host) => http().get('/api/public-camps/letni-tabor/privacy-notice').set({ Host: on });
  const saveDraft = (declaration: object) =>
    http()
      .put(`/api/camps/${campId}/registration-form/draft`)
      .set(owner)
      .send({
        definition: DEFINITION,
        maxParticipants: 4,
        declarations: [
          { id: GDPR_ID, text: 'Beru na vědomí.', mandatory: true, url: null, fileId: null, ...declaration },
        ],
      });
  const publish = () => http().post(`/api/camps/${campId}/registration-form/versions`).set(owner).expect(201);

  it('is public only once the Organisation confirmed it and published the form, and until it stops using it', async () => {
    await publish();
    expect((await publicNotice()).status).toBe(404);

    await saveDraft({ privacyNotice: '0.1' }).expect(200);
    expect((await publicNotice()).status).toBe(404);

    await publish();
    const shown = await publicNotice().expect(200);
    const settings = (await http().get('/api/organisation-settings').set(owner)).body;

    expect(shown.body).toEqual({
      version: '0.1',
      campName: 'Letní tábor',
      controller: {
        legalName: expect.any(String),
        ico: expect.any(String),
        address: expect.any(String),
        contactEmail: expect.any(String),
        contactPhone: expect.any(String),
      },
      topics: ['birthNumber'],
    });
    expect(settings).toMatchObject(shown.body.controller);

    await saveDraft({ url: 'https://tabor.example.com/gdpr' }).expect(200);
    await publish();
    expect((await publicNotice()).status).toBe(404);
  });

  it('shows admins the notice of the saved draft before they confirm it', async () => {
    expect((await preview(owner)).body.topics).toEqual(['health', 'birthNumber']);

    await saveDraft({}).expect(200);

    expect((await preview(owner)).body.topics).toEqual(['birthNumber']);
  });

  it('refuses the notice beside a document of the Organisation or on another declaration', async () => {
    expect((await saveDraft({ privacyNotice: '0.1', url: 'https://tabor.example.com/gdpr' })).status).toBe(400);
    expect((await saveDraft({ privacyNotice: '0.1', id: '0190a2b4-0000-7000-8000-0000000000d1' })).status).toBe(400);
  });

  it('leads guardians to it from the confirmation email, and only while the form uses it', async () => {
    const confirmation = async () => {
      mail().sent.length = 0;
      await submitRegistration(app(), organisationId, campId);
      await jobs().drain();

      return mail().sent.find(({ subject }) => subject.startsWith('Potvrzení přihlášky'))?.html;
    };

    await publish();
    expect(await confirmation()).not.toContain('/osobni-udaje');

    await saveDraft({ privacyNotice: '0.1' }).expect(200);
    await publish();
    expect(await confirmation()).toContain('/letni-tabor/osobni-udaje');
  });

  it('leads to it from the portal and the external API', async () => {
    await saveDraft({ privacyNotice: '0.1' }).expect(200);
    await publish();
    await submitRegistration(app(), organisationId, campId);
    const guardian = (await createGuardianSession(app(), organisationId, 'jana.testovaci@example.com')).headers;
    const key = await http()
      .post('/api/organisation/api-keys')
      .set(owner)
      .send({ name: 'Web tábora', allowedReturnOrigins: [] })
      .expect(201);
    const external = await http()
      .get('/api/v1/camps/letni-tabor/registration-form')
      .set({ Authorization: `Bearer ${key.body.secret}` })
      .expect(200);

    expect((await http().get('/api/portal/registrations').set(guardian)).body.registrations[0].camp).toMatchObject({
      privacyNoticePath: '/letni-tabor/osobni-udaje',
    });
    expect(external.body.declarations[0].url).toMatch(/^https?:\/\/[^/]+\/letni-tabor\/osobni-udaje$/);
  });

  it('is never offered in production while its text is a draft', async () => {
    const production = await bootApp({ env: PRODUCTION_ENV });

    expect(production.get(RegistrationFormService).offersPrivacyNotice('0.1')).toBe(false);
    expect(app().get(RegistrationFormService).offersPrivacyNotice('0.1')).toBe(true);

    await production.close();
    restoreEnv();
  });

  it('asks for Camp settings and stays within the Organisation', async () => {
    await saveDraft({ privacyNotice: '0.1' }).expect(200);
    await publish();
    const otherId = await createOrganisation(app(), { status: 'approved' });
    const other = (await createAdmin(app(), { memberOf: [otherId], owner: true })).headers(otherId);

    await expectPermission(['campSettings', 'read'], organisationId, (headers) => preview(headers));
    await expectIsolated(() => preview(other));
    await expectIsolated(async () => publicNotice(await organisationHost(app(), otherId)));
  });
});
