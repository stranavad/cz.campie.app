import { Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { EMAIL_TYPES, type EmailType } from '@repo/schema/emails';

import { UnitOfWork } from '../../../core/database/unit-of-work.ts';
import { JobQueue } from '../../../core/jobs/job-queue.ts';
import { defineJob, JobHandler } from '../../../core/jobs/job.ts';
import {
  createAdmin,
  createCamp,
  createOrganisation,
  submitRegistration,
  type RequestHeaders,
} from '../../../testing/fixtures.ts';
import { withClient } from '../../../testing/services/postgres.ts';
import { snapshot } from '../../../testing/tenant-isolation.ts';
import { useTestApp } from '../../../testing/test-app.ts';
import { CampEmailService } from './services/camp-email.service.ts';

// Stands in for the features that will send a Camp's emails from a job.
const campEmailJob = defineJob({
  name: 'test.camp-email',
  scope: 'organisation',
  payload: z.object({ campId: z.uuid(), type: z.enum(EMAIL_TYPES) }),
});

@Injectable()
class CampEmailHandler extends JobHandler<typeof campEmailJob> {
  public readonly job = campEmailJob;

  // A test provider sits outside the Camps module, so it looks the service up rather than importing it.
  constructor(private readonly moduleRef: ModuleRef) {
    super();
  }

  public async handle({ campId, type }: z.output<typeof campEmailJob.payload>): Promise<void> {
    await this.moduleRef.get(CampEmailService, { strict: false }).send(campId, type, {
      values: { deti: 'Ema Testovací', turnus: 'Turnus 1', variabilni_symbol: '27123456' },
      to: ['jana.testovaci@example.com'],
      actionHref: 'https://pokus.campie.test/prihlaseni/abc',
    });
  }
}

const OWN = { subject: 'Máme přihlášku {{deti}}', text: 'Ahoj,\n\ndíky za přihlášku na {{turnus}}.', enabled: true };

type Admin = Awaited<ReturnType<typeof createAdmin>>;

describe('camp emails', () => {
  const { app, http, mail, jobs, database, expectIsolated, expectPermission } = useTestApp({
    providers: [CampEmailHandler],
  });

  let organisationId: string;
  let campId: string;
  let owner: Admin;

  beforeEach(async () => {
    organisationId = await createOrganisation(app());
    campId = await createCamp(app(), organisationId, 'Letní tábor');
    owner = await createAdmin(app(), { memberOf: [organisationId], owner: true });
  });

  const query = <T>(sql: string, values: unknown[] = []) =>
    withClient(database().ownerUrl, async (client) => (await client.query(sql, values)).rows as T[]);
  const list = (headers: RequestHeaders) => http().get(`/api/camps/${campId}/email-texts`).set(headers);
  const save = (headers: RequestHeaders, type: string, body: object = OWN) =>
    http().put(`/api/camps/${campId}/email-texts/${type}`).set(headers).send(body);
  const sendNow = async (type: EmailType) => {
    await app()
      .get(UnitOfWork)
      .run(organisationId, async () => app().get(JobQueue).enqueue(campEmailJob, { campId, type }));
    await jobs().drain();
  };

  it('lists every email type available for the Camp with the platform default wording, sent', async () => {
    const response = await list(owner.headers(organisationId));

    expect(response.body.map(({ type }: { type: string }) => type)).toEqual(
      EMAIL_TYPES.filter((type) => type !== 'health_record_reopened' && type !== 'health_incident_shared'),
    );
    expect(response.body[0]).toMatchObject({
      type: 'registration_confirmation',
      subject: 'Potvrzení přihlášky na {{tabor}}',
      enabled: true,
      customised: false,
      canSwitchOff: true,
    });
    expect(response.body.find(({ type }: { type: string }) => type === 'login_link')).toMatchObject({
      canSwitchOff: false,
    });
  });

  it('exposes and edits health_record_reopened only when the Camp enables the healthRecord module', async () => {
    const headers = owner.headers(organisationId);

    // With healthRecord module off: omitted from list and refused on edit/reset/preview/test
    expect((await save(headers, 'health_record_reopened', OWN)).status).toBe(404);
    expect((await http().delete(`/api/camps/${campId}/email-texts/health_record_reopened`).set(headers)).status).toBe(
      404,
    );
    expect(
      (
        await http()
          .post(`/api/camps/${campId}/email-texts/health_record_reopened/preview`)
          .set(headers)
          .send({ subject: 'Znovu otevřeno', text: 'Doplňte.' })
      ).status,
    ).toBe(404);
    expect(
      (
        await http()
          .post(`/api/camps/${campId}/email-texts/health_record_reopened/test`)
          .set(headers)
          .send({ subject: 'Znovu otevřeno', text: 'Doplňte.' })
      ).status,
    ).toBe(404);

    // Enable healthRecord module on the Camp
    const camp = (await http().get(`/api/camps/${campId}`).set(headers)).body as { modules: object };
    await http()
      .patch(`/api/camps/${campId}`)
      .set(headers)
      .send({ modules: { ...camp.modules, healthRecord: true } })
      .expect(200);

    const enabledList = await list(headers).expect(200);
    expect(enabledList.body.map(({ type }: { type: string }) => type)).toEqual(
      EMAIL_TYPES.filter((type) => type !== 'health_incident_shared'),
    );

    const updated = await save(headers, 'health_record_reopened', {
      subject: 'Doplňte zdravotní list pro {{deti}}',
      text: 'Znovu otevřeno pro {{turnus}}.',
      enabled: true,
    }).expect(200);
    expect(updated.body).toMatchObject({ type: 'health_record_reopened', customised: true });
  });

  it('exposes and edits health_incident_shared only when the Camp enables the campHealthLog module', async () => {
    const headers = owner.headers(organisationId);

    expect((await save(headers, 'health_incident_shared', OWN)).status).toBe(404);
    expect((await http().delete(`/api/camps/${campId}/email-texts/health_incident_shared`).set(headers)).status).toBe(
      404,
    );

    const camp = (await http().get(`/api/camps/${campId}`).set(headers)).body as { modules: object };
    await http()
      .patch(`/api/camps/${campId}`)
      .set(headers)
      .send({ modules: { ...camp.modules, healthRecord: true, campHealthLog: true } })
      .expect(200);

    const enabledList = await list(headers).expect(200);
    expect(enabledList.body.map(({ type }: { type: string }) => type)).toEqual([...EMAIL_TYPES]);

    const updated = await save(headers, 'health_incident_shared', {
      subject: 'Nová zpráva ze zdravotnického deníku pro {{deti}}',
      text: 'Podrobnosti k {{turnus}} najdete v portálu.',
      enabled: true,
    }).expect(200);
    expect(updated.body).toMatchObject({ type: 'health_incident_shared', customised: true });
  });

  it("sends a Camp's own wording with placeholders filled, and the defaults again after a reset, audited", async () => {
    expect((await save(owner.headers(organisationId), 'registration_confirmation')).body).toMatchObject({
      ...OWN,
      customised: true,
    });

    await sendNow('registration_confirmation');
    expect(mail().sent).toMatchObject([
      { subject: 'Máme přihlášku Ema Testovací', from: '"Letní tábor" <info@posta.campie.test>' },
    ]);
    expect(mail().sent[0]?.text).toContain('díky za přihlášku na Turnus 1');

    const reset = await http()
      .delete(`/api/camps/${campId}/email-texts/registration_confirmation`)
      .set(owner.headers(organisationId));
    expect(reset.body).toMatchObject({ customised: false, subject: 'Potvrzení přihlášky na {{tabor}}' });
    expect(
      await query('SELECT action FROM audit_entries WHERE action LIKE $1 ORDER BY id', ['camp_email_text.%']),
    ).toEqual([{ action: 'camp_email_text.update' }, { action: 'camp_email_text.remove' }]);
  });

  it('skips an email type the Camp switched off, and sends the others', async () => {
    await save(owner.headers(organisationId), 'cancellation', { ...OWN, enabled: false });

    await sendNow('cancellation');
    await sendNow('registration_confirmation');

    expect(mail().sent.map(({ subject }) => subject)).toEqual(['Potvrzení přihlášky na Letní tábor']);
  });

  it("fills in the Camp's name and contact itself, as the default cancellation text asks", async () => {
    await sendNow('cancellation');

    expect(mail().sent[0]?.text).toContain('napište nám na kontakt-');
    expect(mail().sent[0]?.text).not.toContain('{{');
  });

  it("sends the Camp's team notification to its recipients, and nothing while it names none", async () => {
    await sendNow('new_registration_notification');
    expect(mail().sent).toEqual([]);

    await http()
      .patch(`/api/camps/${campId}`)
      .set(owner.headers(organisationId))
      .send({ notificationEmails: ['hlavni@tabor.example.com'] });
    await sendNow('new_registration_notification');

    expect(mail().sent).toMatchObject([{ to: ['hlavni@tabor.example.com'], subject: 'Nová přihláška na Turnus 1' }]);
  });

  it('keeps a subject on one line', async () => {
    const refused = await save(owner.headers(organisationId), 'cancellation', {
      ...OWN,
      subject: 'Ahoj\nBcc: x@example.com',
    });

    expect(refused.status).toBe(400);
  });

  it('sends the login link from the auth stream and never lets it be switched off', async () => {
    const refused = await save(owner.headers(organisationId), 'login_link', {
      subject: 'Přihlášení do {{tabor}}',
      text: 'Odkaz najdete níže.',
      enabled: false,
    });

    expect(refused.status).toBe(400);
    expect(refused.body).toMatchObject({ code: 'email_type_required' });

    await sendNow('login_link');
    expect(mail().sent).toMatchObject([{ from: '"Letní tábor" <prihlaseni@auth.campie.test>' }]);
  });

  it.each([
    { text: 'Ahoj {{jmeno}}' },
    { text: 'Zbývá zaplatit {{castka}' },
    { text: 'Ahoj {{deti}} {{castka}}' },
    { subject: 'Souhlas za {{castka}}' },
  ])('refuses a subject or text with a placeholder the type does not offer: %o', async (change) => {
    const before = await snapshot(database().ownerUrl);
    const refused = await save(owner.headers(organisationId), 'consent_copy', { ...OWN, ...change });

    expect(refused.status).toBe(400);
    expect(refused.body).toMatchObject({ code: 'email_placeholders_unknown' });
    expect(await snapshot(database().ownerUrl)).toEqual(before);
  });

  it('previews a draft wording with made-up data and the Camp as sender', async () => {
    const response = await http()
      .post(`/api/camps/${campId}/email-texts/registration_confirmation/preview`)
      .set(owner.headers(organisationId))
      .send({ subject: 'Přihláška {{deti}}', text: 'Dobrý den, <b>{{turnus}}</b>' });

    expect(response.status).toBe(200);
    expect(response.body.subject).toBe('Přihláška Ema Testovací, Jan Testovací');
    expect(response.body.html).toContain('Letní tábor');
    expect(response.body.html).toContain('&lt;b&gt;Turnus 1');
    expect(mail().sent).toEqual([]);
  });

  it("includes the Camp's real name, contact and Organisation bank account in confirmation previews for Owners only", async () => {
    await http()
      .patch('/api/organisation-settings')
      .set(owner.headers(organisationId))
      .send({ bankAccount: '35-1000000005/0300' })
      .expect(200);
    await http()
      .patch(`/api/camps/${campId}`)
      .set(owner.headers(organisationId))
      .send({ name: 'Tábor Březová', contactEmail: 'info@brezova.example.com' })
      .expect(200);

    const draft = { subject: 'Potvrzení na {{tabor}}', text: 'Dotazy na {{kontakt}}.' };
    const ownerResponse = await http()
      .post(`/api/camps/${campId}/email-texts/registration_confirmation/preview`)
      .set(owner.headers(organisationId))
      .send(draft)
      .expect(200);

    expect(ownerResponse.body.subject).toBe('Potvrzení na Tábor Březová');
    expect(ownerResponse.body.html).toContain('Tábor Březová');
    expect(ownerResponse.body.html).toContain('info@brezova.example.com');
    expect(ownerResponse.body.html).toContain('35-1000000005/0300');
    expect(ownerResponse.body.html).toContain('data:image/png;base64,');

    const editor = await createAdmin(app(), {
      memberOf: [organisationId],
      permissions: {
        registrations: 'none',
        campSettings: 'write',
        health: 'none',
        oddily: 'none',
        vedouci: 'none',
      },
    });
    const editorResponse = await http()
      .post(`/api/camps/${campId}/email-texts/registration_confirmation/preview`)
      .set(editor.headers(organisationId))
      .send(draft)
      .expect(200);

    expect(editorResponse.body.html).toContain('Tábor Březová');
    expect(editorResponse.body.html).toContain('info@brezova.example.com');
    expect(editorResponse.body.html).not.toContain('35-1000000005/0300');
    expect(editorResponse.body.html).not.toContain('data:image/png;base64,');

    await http()
      .post(`/api/camps/${campId}/email-texts/registration_confirmation/test`)
      .set(owner.headers(organisationId))
      .send(draft)
      .expect(204);
    await http()
      .post(`/api/camps/${campId}/email-texts/registration_confirmation/test`)
      .set(editor.headers(organisationId))
      .send(draft)
      .expect(204);
    await jobs().drain();

    const ownerMail = mail().sent.find((message) => message.to.includes(owner.email));
    const editorMail = mail().sent.find((message) => message.to.includes(editor.email));

    expect(ownerMail?.html).toContain('35-1000000005/0300');
    expect(editorMail?.html).not.toContain('35-1000000005/0300');
  });

  it('stores notification recipients and the contact-edit lock date on the Camp', async () => {
    const updated = await http()
      .patch(`/api/camps/${campId}`)
      .set(owner.headers(organisationId))
      .send({
        notificationEmails: ['Hlavni@Tabor.example.com', 'pokladna@tabor.example.com'],
        contactEditLockDate: '2027-06-20',
      });

    expect(updated.body).toMatchObject({
      notificationEmails: ['hlavni@tabor.example.com', 'pokladna@tabor.example.com'],
      contactEditLockDate: '2027-06-20',
    });
    expect(
      (
        await http()
          .patch(`/api/camps/${campId}`)
          .set(owner.headers(organisationId))
          .send({ notificationEmails: ['neni-email'] })
      ).status,
    ).toBe(400);
  });

  const sendTest = (headers: RequestHeaders, type: string, body: object) =>
    http().post(`/api/camps/${campId}/email-texts/${type}/test`).set(headers).send(body);

  it("sends a draft to the signed-in admin alone, with made-up data and no real Registration's", async () => {
    const editor = await createAdmin(app(), { memberOf: [organisationId], permissions: { campSettings: 'write' } });
    await http()
      .patch(`/api/camps/${campId}`)
      .set(owner.headers(organisationId))
      .send({ notificationEmails: ['hlavni@tabor.example.com'] });
    const real = await submitRegistration(app(), organisationId, campId, {
      children: [{ firstName: 'Bohdana', lastName: 'Skutečná', birthDate: '2016-05-01' }],
    });
    await jobs().drain();
    mail().sent.length = 0;

    const sent = await sendTest(editor.headers(organisationId), 'registration_confirmation', {
      subject: 'Zkouška {{deti}}',
      text: 'Ahoj,\n\nturnus {{turnus}}, VS {{variabilni_symbol}}.',
      to: ['cizi@example.com'],
      cc: 'cizi@example.com',
      bcc: 'cizi@example.com',
      email: 'cizi@example.com',
      enabled: false,
    });
    expect(sent.status).toBe(204);
    expect(mail().sent).toEqual([]);
    await jobs().drain();

    expect(mail().sent).toMatchObject([
      {
        to: [editor.email],
        subject: 'Zkouška Ema Testovací, Jan Testovací',
        from: '"Letní tábor" <info@posta.campie.test>',
      },
    ]);
    const [message] = mail().sent;
    expect(message?.text).toContain('turnus Turnus 1 (4. 7. - 17. 7.), VS 27123456.');
    expect(JSON.stringify(message)).not.toMatch(new RegExp(`Bohdana|Skutečná|${real.variableSymbol}|cizi@|hlavni@`));
    expect(await query('SELECT FROM camp_email_texts')).toEqual([]);
  });

  it("sends each type on its own stream, the Camp's team notification to the admin too", async () => {
    await http()
      .patch(`/api/camps/${campId}`)
      .set(owner.headers(organisationId))
      .send({ notificationEmails: ['hlavni@tabor.example.com'] });

    await sendTest(owner.headers(organisationId), 'login_link', { subject: 'Přihlášení', text: 'Odkaz níže.' });
    await sendTest(owner.headers(organisationId), 'new_registration_notification', {
      subject: 'Nová přihláška na {{turnus}}',
      text: 'Přišla přihláška.',
    });
    await jobs().drain();

    expect(mail().sent).toMatchObject([
      { to: [owner.email], from: '"Letní tábor" <prihlaseni@auth.campie.test>' },
      {
        to: [owner.email],
        from: '"Letní tábor" <info@posta.campie.test>',
        subject: 'Nová přihláška na Turnus 1 (4. 7. - 17. 7.)',
      },
    ]);
  });

  it.each([
    {
      name: 'a subject with a line break',
      type: 'cancellation',
      body: { subject: 'Ahoj\r\nBcc: cizi@example.com', text: 'x' },
    },
    { name: 'an unknown email type', type: 'newsletter', body: { subject: 'Ahoj', text: 'x' } },
    {
      name: 'a placeholder the type does not offer',
      type: 'consent_copy',
      body: { subject: 'Ahoj', text: '{{castka}}' },
    },
  ])('refuses $name and sends nothing', async ({ type, body }) => {
    const refused = await sendTest(owner.headers(organisationId), type, body);
    await jobs().drain();

    expect(refused.status).toBe(400);
    expect(mail().sent).toEqual([]);
  });

  it('takes Camp settings read to see and preview, write to change', async () => {
    await expectPermission(['campSettings', 'read'], organisationId, (headers) => list(headers));
    await expectPermission(['campSettings', 'read'], organisationId, (headers) =>
      http()
        .post(`/api/camps/${campId}/email-texts/cancellation/preview`)
        .set(headers)
        .send({ subject: 'x', text: 'y' }),
    );
    await expectPermission(['campSettings', 'write'], organisationId, (headers) => save(headers, 'cancellation'));
    await expectPermission(['campSettings', 'write'], organisationId, (headers) =>
      http().delete(`/api/camps/${campId}/email-texts/cancellation`).set(headers),
    );
    await expectPermission(['campSettings', 'write'], organisationId, (headers) =>
      sendTest(headers, 'cancellation', { subject: 'x', text: 'y' }),
    );
  });

  it("keeps another Organisation's admins away from the Camp's emails", async () => {
    const otherId = await createOrganisation(app());
    const asOther = (await createAdmin(app(), { memberOf: [otherId], owner: true })).headers(otherId);

    await expectIsolated(() => list(asOther));
    await expectIsolated(() => save(asOther, 'cancellation'));
    await expectIsolated(() => http().delete(`/api/camps/${campId}/email-texts/cancellation`).set(asOther));
    await expectIsolated(() => sendTest(asOther, 'cancellation', { subject: 'x', text: 'y' }));
    await jobs().drain();
    expect(mail().sent).toEqual([]);
  });
});

describe('test emails, limited', () => {
  const { app, http, jobs, mail } = useTestApp({ env: { TEST_EMAIL_LIMIT_PER_ADMIN: '2' } });

  it('refuses an admin past their limit, and not another admin', async () => {
    const organisationId = await createOrganisation(app());
    const campId = await createCamp(app(), organisationId);
    const sendTest = (headers: RequestHeaders) =>
      http()
        .post(`/api/camps/${campId}/email-texts/cancellation/test`)
        .set(headers)
        .send({ subject: 'Zkouška', text: 'Ahoj.' });
    const first = (await createAdmin(app(), { memberOf: [organisationId], owner: true })).headers(organisationId);
    const second = (await createAdmin(app(), { memberOf: [organisationId], owner: true })).headers(organisationId);

    expect((await sendTest(first)).status).toBe(204);
    expect((await sendTest(first)).status).toBe(204);
    expect((await sendTest(first)).body).toMatchObject({ code: 'requests_throttled' });
    expect((await sendTest(second)).status).toBe(204);
    await jobs().drain();
    expect(mail().sent).toHaveLength(3);
  });
});
