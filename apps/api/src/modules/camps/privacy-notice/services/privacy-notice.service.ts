import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import {
  CURRENT_PRIVACY_NOTICE_VERSION,
  privacyNoticeTopics,
  type PrivacyNotice,
  type PrivacyNoticeVersion,
} from '@repo/schema/camps';
import type { FormDefinition } from '@repo/schema/form-engine';

import type { Env } from '../../../../core/config/env.schema.ts';
import { UnitOfWork } from '../../../../core/database/unit-of-work.ts';
import type { CampEntity } from '../../../../repositories/camps/camp/camp.entity.ts';
import { CampRepository } from '../../../../repositories/camps/camp/camp.repository.ts';
import type { RegistrationFormVersionEntity } from '../../../../repositories/camps/registration-form/registration-form.entity.ts';
import { RegistrationFormRepository } from '../../../../repositories/camps/registration-form/registration-form.repository.ts';
import { OrganisationRepository } from '../../../../repositories/organisations/organisation/organisation.repository.ts';
import { PaymentGatewayAccountRepository } from '../../../../repositories/organisations/payment-gateway-account/payment-gateway-account.repository.ts';
import { campContactOf } from '../../camp/camp-contact.ts';
import { RegistrationFormService } from '../../registration-form/services/registration-form.service.ts';

// The platform's own information for guardians on the processing of personal data, filled in from the
// Organisation's settings and what the Camp asks. A Camp uses it once its Organisation confirmed it on the
// personal data declaration and published the form. Permission (Camp settings) is the route's.
@Injectable()
export class PrivacyNoticeService {
  private readonly scheme: string;
  private readonly domain: string;

  constructor(
    private readonly camps: CampRepository,
    private readonly forms: RegistrationFormRepository,
    private readonly registrationForms: RegistrationFormService,
    private readonly organisations: OrganisationRepository,
    private readonly gatewayAccounts: PaymentGatewayAccountRepository,
    private readonly unitOfWork: UnitOfWork,
    config: ConfigService<Env, true>,
  ) {
    this.scheme = config.get('PLATFORM_SCHEME', { infer: true });
    this.domain = config.get('PLATFORM_DOMAIN', { infer: true });
  }

  /**
   * Show the current notice as a Camp's saved draft fills it in, for an admin to confirm.
   * @param campId Camp id
   * @throws {NotFoundException} when the current text is a draft this deployment does not offer
   */
  public async preview(campId: string): Promise<PrivacyNotice> {
    const camp = await this.camps.getByIdOrThrow(campId);

    if (!this.registrationForms.offersPrivacyNotice(CURRENT_PRIVACY_NOTICE_VERSION)) {
      throw new NotFoundException();
    }

    return this.fill(camp, CURRENT_PRIVACY_NOTICE_VERSION, await this.registrationForms.getDraftDefinition(campId));
  }

  /**
   * Get the notice of a Camp, by its slug or a former one, as its published form fills it in.
   * @param slug the slug from the address
   * @throws {NotFoundException} when the Camp is unknown or its published form does not use the notice
   */
  public async getPublic(slug: string): Promise<PrivacyNotice> {
    const camp = await this.camps.getBySlug(slug.toLowerCase());
    const latest = camp === null ? null : await this.forms.getLatestVersion(camp.id);
    const version = confirmedVersion(latest);

    if (camp === null || latest === null || version === null) {
      throw new NotFoundException();
    }

    return this.fill(camp, version, latest.definition);
  }

  /**
   * Tell whether a Camp's published form uses the notice.
   * @param campId Camp id
   */
  public async isUsed(campId: string): Promise<boolean> {
    return confirmedVersion(await this.forms.getLatestVersion(campId)) !== null;
  }

  /**
   * Get the path of a Camp's notice on its Organisation's subdomain, or null while it does not use one.
   * @param camp the Camp
   */
  public async pathOf(camp: CampEntity): Promise<string | null> {
    return (await this.isUsed(camp.id)) ? noticePath(camp) : null;
  }

  /**
   * Get the full address a Camp's notice has, whether or not it is in use.
   * @param campId Camp id
   */
  public async urlOf(campId: string): Promise<string> {
    const camp = await this.camps.getByIdOrThrow(campId);
    const organisation = await this.organisations.getByIdOrThrow(this.unitOfWork.organisationId);

    return `${this.scheme}://${organisation.subdomain}.${this.domain}${noticePath(camp)}`;
  }

  /**
   * Fill in the notice for a Camp.
   * @param camp the Camp
   * @param version the text's version
   * @param definition the questions its form asks
   */
  private async fill(
    camp: CampEntity,
    version: PrivacyNoticeVersion,
    definition: FormDefinition,
  ): Promise<PrivacyNotice> {
    const organisation = await this.organisations.getByIdOrThrow(this.unitOfWork.organisationId);

    return {
      version,
      campName: camp.name,
      controller: {
        legalName: organisation.legalName,
        ico: organisation.ico,
        address: organisation.address,
        ...campContactOf(camp, organisation),
      },
      topics: privacyNoticeTopics({
        definition,
        modules: camp.modules,
        cardPayments: (await this.gatewayAccounts.get()) !== null,
      }),
    };
  }
}

function confirmedVersion(form: RegistrationFormVersionEntity | null): PrivacyNoticeVersion | null {
  return form?.declarations.find(({ privacyNotice }) => privacyNotice !== undefined)?.privacyNotice ?? null;
}

function noticePath(camp: CampEntity): string {
  return `/${camp.slug}/osobni-udaje`;
}
