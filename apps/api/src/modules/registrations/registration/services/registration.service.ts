import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createElement } from 'react';

import {
  ageProblem,
  REGISTRATION_FIELD_CATALOGUE,
  turnusAvailability,
  type DiscountCodeStatus,
  type TurnusAvailability,
} from '@repo/schema/camps';
import {
  checkSubmission,
  CORE_FIELDS,
  isEmpty,
  sensitiveKeys,
  surchargesOf,
  type Answers,
  type CoreFieldKey,
  type Submission,
} from '@repo/schema/form-engine';
import { dueDatesOf, priceRegistration, type DueDates, type RegistrationPrice } from '@repo/schema/pricing';
import type {
  AdminRegistrationErrorCode,
  CreateRegistrationBody,
  GetSubmittedPrihlaskyBody,
  InvoiceRequestBody,
  NewRegistrationPrice,
  RegistrationSource,
  SubmissionErrorCode,
  SubmissionFieldErrorCode,
  SubmitRegistrationBody,
  SubmittedPrihlasky,
  SubmittedRegistration,
} from '@repo/schema/registrations';
import { pragueDateOf, type FieldError } from '@repo/schema/shared';

import type { AdminAccess } from '../../../../core/access/admin-access.ts';
import type { ApiKeyScope } from '../../../../core/access/request-scope.ts';
import type { Actor } from '../../../../core/audit/actor.ts';
import { AuditService } from '../../../../core/audit/audit.service.ts';
import type { Env } from '../../../../core/config/env.schema.ts';
import { lockTimedOut } from '../../../../core/database/lock-timeout.ts';
import { UnitOfWork } from '../../../../core/database/unit-of-work.ts';
import { EncryptionService } from '../../../../core/encryption/encryption.service.ts';
import { FileService } from '../../../../core/files/file.service.ts';
import { JobQueue } from '../../../../core/jobs/job-queue.ts';
import { Clock } from '../../../../core/ports/clock/clock.port.ts';
import { RateLimiter, type RateLimit, type RequestLimit } from '../../../../core/rate-limits/rate-limiter.ts';
import type { CampEntity } from '../../../../repositories/camps/camp/camp.entity.ts';
import { CampRepository } from '../../../../repositories/camps/camp/camp.repository.ts';
import type { DiscountCodeEntity } from '../../../../repositories/camps/discount-code/discount-code.entity.ts';
import type { RegistrationFormVersionEntity } from '../../../../repositories/camps/registration-form/registration-form.entity.ts';
import { RegistrationFormRepository } from '../../../../repositories/camps/registration-form/registration-form.repository.ts';
import type { TurnusEntity } from '../../../../repositories/camps/turnus/turnus.entity.ts';
import { TurnusRepository } from '../../../../repositories/camps/turnus/turnus.repository.ts';
import { InvoiceRequestRepository } from '../../../../repositories/registrations/invoice-request/invoice-request.repository.ts';
import type { RegistrationEntity } from '../../../../repositories/registrations/registration/registration.entity.ts';
import {
  RegistrationRepository,
  type CreateRegistration,
  type GuardianFields,
  type ParticipantFields,
} from '../../../../repositories/registrations/registration/registration.repository.ts';
import { CampEmailService } from '../../../camps/camp-email/services/camp-email.service.ts';
import { DiscountCodeService } from '../../../camps/discount-code/services/discount-code.service.ts';
import { WebhookDispatchService } from '../../../organisations/webhooks/services/webhook-dispatch.service.ts';
import { changedSensitive, ensureHealthWritable, sealAnswers } from '../../answers/sealed-answers.helper.ts';
import { InvoiceRequestNotice } from '../../invoice-request/invoice-request-notice.email.tsx';
import { LedgerService } from '../../ledger/services/ledger.service.ts';
import { generatePrihlaskyJob } from '../../prihlaska/generate-prihlasky.job.ts';
import { notifyTeamJob } from '../notify-team.job.ts';
import { openedBySubmittedKey } from '../submitted-key.ts';
import { VariableSymbols } from './variable-symbols.ts';

// A clash of eight random digits among an Organisation's Registrations is rare; this many in a row means
// something else is wrong.
const VARIABLE_SYMBOL_ATTEMPTS = 10;

// The ledger note of a Deposit an admin took in cash with a new Registration.
const CASH_DEPOSIT_NOTE = 'Záloha v hotovosti';

// What the error response carries at most, as its schema allows.
const MAX_FIELD_ERRORS = 500;

const CORE_KEYS: ReadonlySet<string> = new Set(CORE_FIELDS.map(({ key }) => key));

const REFUSED_AVAILABILITY: Readonly<Record<Exclude<TurnusAvailability, 'open'>, SubmissionErrorCode>> = {
  not_yet_open: 'turnus_not_yet_open',
  closed_by_window: 'turnus_window_closed',
  closed_manually: 'turnus_closed_manually',
  full: 'turnus_full',
};

// What a guardian's and an admin's Registration share: the answers, the payment choice, the code and the
// declarations.
type AnswersBody = Omit<SubmitRegistrationBody, 'invoiceRequest'>;

interface Place {
  readonly camp: CampEntity;
  readonly form: RegistrationFormVersionEntity;
  readonly turnus: TurnusEntity;
}

/**
 * Refuse a submission with the reasons at its fields, as many as the error response carries.
 * @param errors the reasons
 */
function invalid(errors: readonly FieldError[]): BadRequestException {
  const code: SubmissionErrorCode = 'submission_invalid';

  return new BadRequestException({
    code,
    message: 'The submission does not fit the form',
    fields: errors.slice(0, MAX_FIELD_ERRORS),
  });
}

// Registrations: the public submission that places children in a Turnus.
@Injectable()
export class RegistrationService {
  private readonly logger = new Logger(RegistrationService.name);
  private readonly limit: RequestLimit;
  private readonly prihlaskyLimit: RequestLimit;
  private readonly apiKeySubmissionLimit: RateLimit;
  private readonly apiKeyPrihlaskyLimit: RateLimit;
  private readonly scheme: string;
  private readonly domain: string;

  constructor(
    private readonly registrations: RegistrationRepository,
    private readonly camps: CampRepository,
    private readonly turnusy: TurnusRepository,
    private readonly forms: RegistrationFormRepository,
    private readonly discountCodes: DiscountCodeService,
    private readonly campEmails: CampEmailService,
    private readonly ledger: LedgerService,
    private readonly invoiceRequests: InvoiceRequestRepository,
    private readonly variableSymbols: VariableSymbols,
    private readonly rateLimiter: RateLimiter,
    private readonly unitOfWork: UnitOfWork,
    private readonly jobs: JobQueue,
    private readonly audit: AuditService,
    private readonly encryption: EncryptionService,
    private readonly files: FileService,
    private readonly webhooks: WebhookDispatchService,
    private readonly clock: Clock,
    config: ConfigService<Env, true>,
  ) {
    const limits = config.get('requestLimits', { infer: true });

    this.limit = limits.submission;
    this.prihlaskyLimit = limits.submittedPrihlasky;
    this.apiKeySubmissionLimit = limits.apiKeySubmission;
    this.apiKeyPrihlaskyLimit = limits.apiKeySubmittedPrihlasky;
    this.scheme = config.get('PLATFORM_SCHEME', { infer: true });
    this.domain = config.get('PLATFORM_DOMAIN', { infer: true });
  }

  /**
   * Submit a Registration to a Turnus of a Camp under its latest published form, taking the children's
   * places. The answers, age limits, declarations and code are checked again first, without locks; then
   * the Turnus row stays locked until the unit of work ends, so placements in it run one at a time, and
   * the code's row too, so its limit holds. A second submission with the same idempotency key returns the
   * first Registration. Counts against the submission limit of the address, and of the Organisation once
   * the answers check out, so a flood of nonsense cannot lock the Organisation's families out. An Invoice
   * request needs the Camp to offer one and asks at most the total.
   * @param slug the Camp's slug or a former one
   * @param body the Turnus, the answers, the payment choice, the code, the declarations and the Invoice request
   * @param ipAddress where the request comes from
   * @throws {BadRequestException} submission_invalid with the reasons in `fields`
   */
  public async submit(slug: string, body: SubmitRegistrationBody, ipAddress: string): Promise<SubmittedRegistration> {
    await this.rateLimiter.admitAddress(this.limit, ipAddress);

    return this.submitGuardian(slug, body, ipAddress, 'public');
  }

  /**
   * Submit a Registration through the versioned external API v1: enforces per-guardian IP, per-API-key
   * and per-Organisation ceilings, stores `source: 'api'`, records forwarded `X-Client-Ip` on declarations
   * and the Audit entry, and attaches the API key reference to audit metadata.
   * @param slug the Camp's slug or a former one
   * @param body the submission payload
   * @param apiKey authenticated API key context
   */
  public async submitExternal(
    slug: string,
    body: SubmitRegistrationBody,
    apiKey: ApiKeyScope,
  ): Promise<SubmittedRegistration> {
    await this.rateLimiter.admitAddress(this.limit, apiKey.clientIp);
    await this.rateLimiter.admitTarget(
      { ip: this.apiKeySubmissionLimit, target: this.apiKeySubmissionLimit },
      apiKey.id,
    );

    return this.submitGuardian(slug, body, apiKey.clientIp, 'api', { id: apiKey.id, name: apiKey.name });
  }

  /**
   * Shared guardian submission flow used by both Campie's public form and the external API v1.
   * @param slug the Camp's slug or a former one
   * @param body the Turnus, answers, payment choice, code, declarations and Invoice request
   * @param ipAddress effective guardian IP address
   * @param source whether submitted on Campie's public form or via the external API
   * @param apiKey API key metadata for audit logging on external API submissions
   * @throws {BadRequestException} submission_invalid with the reasons in `fields`
   */
  private async submitGuardian(
    slug: string,
    body: SubmitRegistrationBody,
    ipAddress: string,
    source: 'public' | 'api',
    apiKey?: { readonly id: string; readonly name: string },
  ): Promise<SubmittedRegistration> {
    await this.registrations.lockIdempotencyKey(body.idempotencyKey);
    const earlier = await this.registrations.getByIdempotencyKey(body.idempotencyKey);

    if (earlier !== null) {
      return this.replay(earlier, body.turnusId);
    }

    const now = this.clock.now();
    const { camp, form, turnus } = await this.placeOf(slug, body.turnusId);
    await this.ensureRoom(turnus, body.submission.participants.length, now);
    const { submission, errors } = this.checkAnswers(form, turnus, body, true);

    if (body.invoiceRequest !== null && !camp.modules.includes('invoiceRequests')) {
      errors.push({ path: ['invoiceRequest'], code: 'invoice_request_unavailable' satisfies SubmissionFieldErrorCode });
    }

    if (errors.length > 0) {
      const code = await this.discountCodeOf(camp.id, body.discountCode, { lock: false, pastLimits: false });

      throw invalid(code.error === null ? errors : [...errors, code.error]);
    }

    await this.rateLimiter.admitTarget(this.limit, this.unitOfWork.organisationId);
    const locked = await this.lockTurnus(turnus.id);
    await this.ensureRoom(locked, submission.participants.length, now);
    const { code, error } = await this.discountCodeOf(camp.id, body.discountCode, { lock: true, pastLimits: false });

    if (error !== null) {
      throw invalid([error]);
    }

    const price = priceRegistration({
      priceList: locked,
      siblingDiscount: camp.toSiblingDiscount(),
      participants: surchargesOf(form.definition, submission),
      discountCode: code?.toPricing() ?? null,
      paymentChoice: body.paymentChoice,
      submittedAt: now,
    });

    // The guardian invoices at most what the children cost, by the server's price.
    if (body.invoiceRequest !== null && body.invoiceRequest.amount > price.total) {
      throw invalid([
        {
          path: ['invoiceRequest', 'amount'],
          code: 'invoice_amount_above_total' satisfies SubmissionFieldErrorCode,
          params: { max: price.total },
        },
      ]);
    }

    const actor: Actor = {
      kind: 'guardian',
      identity: requiredTextOf(submission.registration, 'guardianEmail'),
      ipAddress,
    };

    return this.store({ form, turnus: locked }, body, {
      submission,
      price,
      code,
      now,
      ipAddress,
      actor,
      source,
      apiKey,
      sendConfirmation: true,
      invoiceRequest: body.invoiceRequest,
    });
  }

  /**
   * Give the Přihlášky of a Registration straight after its submission, found by the submission's key, as
   * short-lived download links, null for a Participant whose Přihláška is not generated yet. Counts against
   * its own limit of the address and of the Organisation.
   * @param slug the Camp's slug or a former one
   * @param body the submission's key
   * @param ipAddress where the request comes from
   * @throws {NotFoundException} when no Registration of the Camp, not Erased, was submitted with the key in
   * the last day
   */
  public async submittedPrihlasky(
    slug: string,
    { idempotencyKey }: GetSubmittedPrihlaskyBody,
    ipAddress: string,
  ): Promise<SubmittedPrihlasky> {
    await this.rateLimiter.admit(this.prihlaskyLimit, { ipAddress, target: this.unitOfWork.organisationId });

    return this.loadSubmittedPrihlasky(slug, idempotencyKey, false);
  }

  /**
   * Look up submitted Přihlášky for an external API v1 caller, returning absolute signed download URLs
   * on `api.<PLATFORM_DOMAIN>/downloads/{token}`.
   * @param slug the Camp's slug or a former one
   * @param body the submission's idempotency key
   * @param apiKey authenticated API key context
   */
  public async submittedPrihlaskyExternal(
    slug: string,
    { idempotencyKey }: GetSubmittedPrihlaskyBody,
    apiKey: ApiKeyScope,
  ): Promise<SubmittedPrihlasky> {
    await this.rateLimiter.admitWithApiKey(this.prihlaskyLimit, this.apiKeyPrihlaskyLimit, {
      ipAddress: apiKey.clientIp,
      target: this.unitOfWork.organisationId,
      apiKeyId: apiKey.id,
    });

    return this.loadSubmittedPrihlasky(slug, idempotencyKey, true);
  }

  /**
   * Load submitted Přihlášky download links for a Registration submitted within the last 24h.
   * @param slug the Camp's slug or a former one
   * @param idempotencyKey the submission's idempotency key
   * @param absoluteApiUrls whether to return absolute URLs on `api.<PLATFORM_DOMAIN>/downloads/{token}`
   * @throws {NotFoundException} when no matching Registration was submitted in the last day
   */
  private async loadSubmittedPrihlasky(
    slug: string,
    idempotencyKey: string,
    absoluteApiUrls: boolean,
  ): Promise<SubmittedPrihlasky> {
    const registration = await this.registrations.getByIdempotencyKey(idempotencyKey);
    const camp = await this.camps.getBySlug(slug.toLowerCase());

    if (
      !openedBySubmittedKey(registration, this.clock.now()) ||
      camp === null ||
      (await this.turnusy.getByIdOrThrow(registration.turnusId)).campId !== camp.id
    ) {
      throw new NotFoundException();
    }

    const participants = await this.registrations.listParticipants(registration.id);
    const links = await this.files.links(participants.flatMap(({ prihlaskaFileId: id }) => (id === null ? [] : [id])));
    const apiOrigin = `${this.scheme}://api.${this.domain}`;

    return {
      participants: participants.map(({ position, prihlaskaFileId }) => {
        const link = prihlaskaFileId === null ? null : (links.get(prihlaskaFileId) ?? null);

        if (link === null || !absoluteApiUrls) {
          return { position, prihlaska: link };
        }

        const path = link.url.startsWith('/api/') ? link.url.slice('/api'.length) : link.url;

        return { position, prihlaska: { url: `${apiOrigin}${path}`, expiresAt: link.expiresAt } };
      }),
    };
  }

  /**
   * Create a Registration for an admin, from a phone call or a paper form: under the Camp's latest form, but
   * outside the Registration window, over capacity and outside age limits, without mandatory declarations,
   * and with a Discount code past its limit or expiry, still counted as a use. The same idempotency key
   * returns the first Registration, and records no second cash Deposit. The admin chooses whether the
   * guardians get the confirmation email, and whether the Deposit was paid in cash, recorded with it as one
   * payment dated today. Health answers need Health write.
   * @param admin the admin
   * @param campId Camp id
   * @param body the Turnus, the answers, the payment choice, the code, the declarations, whether to confirm
   * and whether the Deposit was paid in cash
   * @throws {BadRequestException} submission_invalid with the reasons in `fields`
   * @throws {ConflictException} cash_deposit_unavailable when a cash Deposit is asked without a Deposit to pay
   */
  public async createByAdmin(
    admin: AdminAccess,
    campId: string,
    body: CreateRegistrationBody,
  ): Promise<SubmittedRegistration> {
    const { actor } = admin;

    if (actor.kind === 'system') {
      throw new Error('An admin creates a Registration, never the system');
    }

    await this.registrations.lockIdempotencyKey(body.idempotencyKey);
    const earlier = await this.registrations.getByIdempotencyKey(body.idempotencyKey);

    if (earlier !== null) {
      return this.replay(earlier, body.turnusId);
    }

    const place = await this.adminPlaceOf(campId, body.turnusId);

    ensureHealthWritable(
      admin.health.write,
      [body.submission.registration, ...body.submission.participants].map((answers) =>
        Object.fromEntries(Object.entries(answers).filter(([, value]) => !isEmpty(value))),
      ),
      sensitiveKeys([place.form.definition], REGISTRATION_FIELD_CATALOGUE),
    );

    const { submission, errors, code, codeError, price, now } = await this.priceForAdmin(place, body, true);

    if (errors.length > 0 || codeError !== null) {
      throw invalid(codeError === null ? errors : [...errors, codeError]);
    }

    // What was paid in cash, by the server's price; zero when there is no Deposit to pay, as when paying in
    // full, in a Turnus without one, or with discounts that took the whole price.
    const cashDeposit = body.cashDeposit ? (price.depositTotal ?? 0) : null;

    if (cashDeposit === 0) {
      const reason: AdminRegistrationErrorCode = 'cash_deposit_unavailable';

      throw new ConflictException({ code: reason, message: 'No Deposit to record as paid in cash' });
    }

    const created = await this.store(place, body, {
      submission,
      price,
      code,
      now,
      ipAddress: actor.ipAddress,
      actor,
      source: 'admin',
      sendConfirmation: body.sendConfirmation,
      invoiceRequest: null,
    });

    if (cashDeposit === null) {
      return created;
    }

    await this.ledger.recordPayment(actor, created.id, {
      kind: 'payment',
      amount: cashDeposit,
      paidOn: pragueDateOf(now),
      note: CASH_DEPOSIT_NOTE,
      payer: 'guardian',
    });

    // How to pay the rest once the Deposit is in, as a replay of the same key tells it.
    return { ...created, payment: await this.ledger.paymentInstructionsOf(created.id) };
  }

  /**
   * Price a new admin Registration as `createByAdmin` would price the same body now: its lines, total,
   * Deposit and due dates, also for a closed or full Turnus and a child outside the age limits, saving
   * nothing. Answers still being filled in are priced as far as they go.
   * @param campId Camp id
   * @param body what `createByAdmin` takes
   */
  public async previewByAdmin(campId: string, body: CreateRegistrationBody): Promise<NewRegistrationPrice> {
    const place = await this.adminPlaceOf(campId, body.turnusId);
    const { code, price, now } = await this.priceForAdmin(place, body, false);
    const typed = body.discountCode !== null && body.discountCode.trim() !== '';

    return {
      ...price,
      lines: [...price.lines],
      ...dueDatesFor(place.turnus, now),
      discountCode: typed ? (code === null ? 'not_applied' : 'applied') : null,
    };
  }

  /**
   * Tell a Camp's team of a new Registration, by its notification email.
   * @param registrationId Registration id
   */
  public async notifyTeam(registrationId: string): Promise<void> {
    const registration = await this.registrations.getByIdOrThrow(registrationId);
    const children = await this.registrations.listParticipants(registrationId);
    const turnus = await this.turnusy.getByIdOrThrow(registration.turnusId);
    const invoiceRequest = await this.invoiceRequests.getByRegistration(registrationId);

    await this.campEmails.send(turnus.campId, 'new_registration_notification', {
      values: {
        deti: children.map(({ firstName, lastName }) => `${firstName} ${lastName}`).join(', '),
        turnus: turnus.name,
        variabilni_symbol: registration.variableSymbol,
      },
      to: [],
      details:
        invoiceRequest === null
          ? undefined
          : createElement(InvoiceRequestNotice, {
              companyName: invoiceRequest.companyName,
              amount: invoiceRequest.amount,
            }),
    });
  }

  /**
   * Answer a repeated submission with the Registration its idempotency key created.
   * @param earlier the Registration
   * @param turnusId the Turnus the repeat names
   * @throws {ConflictException} idempotency_key_reused when the key created a Registration in another Turnus
   */
  private async replay(earlier: RegistrationEntity, turnusId: string): Promise<SubmittedRegistration> {
    if (earlier.turnusId !== turnusId) {
      const code: SubmissionErrorCode = 'idempotency_key_reused';

      throw new ConflictException({ code, message: 'The key created a Registration in another Turnus' });
    }

    return {
      id: earlier.id,
      variableSymbol: earlier.variableSymbol,
      total: await this.registrations.totalOf(earlier.id),
      depositTotal: earlier.depositTotal,
      payment: await this.ledger.paymentInstructionsOf(earlier.id),
    };
  }

  /**
   * Find the Camp by its slug, its latest published form, and its Turnus.
   * @param slug the Camp's slug or a former one
   * @param turnusId Turnus id
   * @throws {NotFoundException} when the Camp is unknown, has no published form, or the Turnus is not its
   */
  private async placeOf(slug: string, turnusId: string): Promise<Place> {
    const camp = await this.camps.getBySlug(slug.toLowerCase());
    const form = camp === null ? null : await this.forms.getLatestVersion(camp.id);
    const turnus = camp === null ? null : await this.turnusy.getById(turnusId);

    if (camp === null || form === null || turnus === null || turnus.campId !== camp.id) {
      throw new NotFoundException();
    }

    return { camp, form, turnus };
  }

  /**
   * Find a Camp of the current Organisation, its latest published form, and its Turnus, for an admin.
   * @param campId Camp id
   * @param turnusId Turnus id
   * @throws {NotFoundException} when the Camp is unknown, has no published form, or the Turnus is not its
   */
  private async adminPlaceOf(campId: string, turnusId: string): Promise<Place> {
    const camp = await this.camps.getByIdOrThrow(campId);
    const form = await this.forms.getLatestVersion(camp.id);
    // No lock: an admin's Registration takes a place whatever the capacity.
    const turnus = await this.turnusy.getById(turnusId);

    if (form === null || turnus === null || turnus.campId !== camp.id) {
      throw new NotFoundException();
    }

    return { camp, form, turnus };
  }

  /**
   * Check and price an admin's Registration at this moment, the one way both its preview and its creation
   * price it, so the preview shows what creating stores.
   * @param place the Camp, its latest form and the Turnus
   * @param body the answers, the payment choice and the code
   * @param lockCode whether to hold the code until the unit of work ends, to take a use of it
   */
  private async priceForAdmin(
    { camp, form, turnus }: Place,
    body: AnswersBody,
    lockCode: boolean,
  ): Promise<{
    submission: Submission;
    errors: FieldError[];
    code: DiscountCodeEntity | null;
    codeError: FieldError | null;
    price: RegistrationPrice;
    now: Date;
  }> {
    const { submission, errors } = this.checkAnswers(form, turnus, body, false);
    const { code, error } = await this.discountCodeOf(camp.id, body.discountCode, {
      lock: lockCode,
      pastLimits: true,
    });
    const now = this.clock.now();
    const price = priceRegistration({
      priceList: turnus,
      siblingDiscount: camp.toSiblingDiscount(),
      participants: surchargesOf(form.definition, submission),
      discountCode: code?.toPricing() ?? null,
      paymentChoice: body.paymentChoice,
      submittedAt: now,
    });

    return { submission, errors, code, codeError: error, price, now };
  }

  /**
   * Lock a Turnus for a placement, as it is now.
   * @param id Turnus id
   * @throws {ServiceUnavailableException} turnus_busy when other placements held it for too long
   * @throws {NotFoundException} when it was removed meanwhile
   */
  private async lockTurnus(id: string): Promise<TurnusEntity> {
    let turnus: TurnusEntity | null;

    try {
      turnus = await this.turnusy.lockById(id);
    } catch (error) {
      if (lockTimedOut(error)) {
        const code: SubmissionErrorCode = 'turnus_busy';

        throw new ServiceUnavailableException({ code, message: 'Too many placements at once, try again' });
      }

      throw error;
    }

    if (turnus === null) {
      throw new NotFoundException();
    }

    return turnus;
  }

  /**
   * Make sure a Turnus takes Registrations now and has a place for every child.
   * @param turnus the Turnus
   * @param children how many children the submission places
   * @param now the submission's instant
   * @throws {ConflictException} turnus_not_yet_open, turnus_window_closed, turnus_closed_manually or turnus_full
   */
  private async ensureRoom(turnus: TurnusEntity, children: number, now: Date): Promise<void> {
    const registered = (await this.registrations.countRegistered([turnus.id])).get(turnus.id) ?? 0;
    const availability = turnusAvailability(turnus, registered, now);

    if (availability !== 'open' || registered + children > turnus.capacity) {
      const code: SubmissionErrorCode = availability === 'open' ? 'turnus_full' : REFUSED_AVAILABILITY[availability];

      throw new ConflictException({ code, message: 'The Turnus takes no more Registrations' });
    }
  }

  /**
   * Check the answers against the form and the Camp's limit of children, and for a guardian's submission
   * the Turnus's age limits and the mandatory declarations too.
   * @param form the latest published form
   * @param turnus the Turnus
   * @param body the submission
   * @param byGuardian whether a guardian submits; an admin's Registration skips the ages and declarations
   */
  private checkAnswers(
    form: RegistrationFormVersionEntity,
    turnus: TurnusEntity,
    body: AnswersBody,
    byGuardian: boolean,
  ): { submission: Submission; errors: FieldError[] } {
    const { value, errors: formErrors } = checkSubmission(
      form.definition,
      REGISTRATION_FIELD_CATALOGUE,
      body.submission,
    );
    const errors: FieldError[] = formErrors.map(({ path, code, params }) => ({ path: [...path], code, params }));
    const field = (path: (string | number)[], code: SubmissionFieldErrorCode, params?: Record<string, number>) =>
      errors.push({ path, code, ...(params === undefined ? {} : { params }) });

    if (value.participants.length > form.maxParticipants) {
      field(['participants'], 'participants_too_many', { max: form.maxParticipants });
    }

    if (!byGuardian) {
      return { submission: value, errors };
    }

    value.participants.forEach((answers, index) => {
      const birthDate = answers.birthDate;
      const problem = typeof birthDate === 'string' ? ageProblem(birthDate, turnus) : null;

      if (problem === 'too_young' && turnus.minAge !== null) {
        field(['participants', index, 'birthDate'], 'participant_too_young', { min: turnus.minAge });
      } else if (problem === 'too_old' && turnus.maxAge !== null) {
        field(['participants', index, 'birthDate'], 'participant_too_old', { max: turnus.maxAge });
      }
    });

    for (const declaration of form.declarations) {
      if (declaration.mandatory && !accepted(body, declaration.id)) {
        field(['declarations', declaration.id], 'declaration_required');
      }
    }

    return { submission: value, errors };
  }

  /**
   * Find the code a guardian typed, or why it cannot be used now, at the code field. To take a use, the
   * code stays locked until the unit of work ends.
   * @param campId Camp id
   * @param text the code as typed, or nothing
   * @param how whether to lock the code to take a use next, and whether it applies past its limit or expiry,
   * as for an admin
   */
  private async discountCodeOf(
    campId: string,
    text: string | null,
    { lock, pastLimits }: { lock: boolean; pastLimits: boolean },
  ): Promise<{ code: DiscountCodeEntity | null; error: FieldError | null }> {
    if (text === null || text.trim() === '') {
      return { code: null, error: null };
    }

    const { code, status } = lock
      ? await this.discountCodes.checkForUse(campId, text)
      : await this.discountCodes.check(campId, text);
    const usable: readonly DiscountCodeStatus[] = pastLimits ? ['valid', 'expired', 'exhausted'] : ['valid'];

    if (code !== null && usable.includes(status)) {
      return { code, error: null };
    }

    const reason: SubmissionFieldErrorCode = status === 'valid' ? 'discount_code_unknown' : `discount_code_${status}`;

    return { code: null, error: { path: ['discountCode'], code: reason } };
  }

  /**
   * Store a checked and priced submission: the Registration under a free Variable symbol, its guardians,
   * Participants, price lines, code use, declaration answers and Invoice request; audit it and enqueue what
   * follows.
   * @param place the form and the Turnus, locked
   * @param body the submission
   * @param checked the checked answers, the price, the code, the instant, who submits and from where, whether
   * it came from the public form or an admin, whether the guardians get the confirmation email, and the
   * Invoice request
   */
  private async store(
    { form, turnus }: Omit<Place, 'camp'>,
    body: AnswersBody,
    checked: {
      submission: Submission;
      price: RegistrationPrice;
      code: DiscountCodeEntity | null;
      now: Date;
      ipAddress: string;
      actor: Actor;
      source: RegistrationSource;
      apiKey?: { readonly id: string; readonly name: string };
      sendConfirmation: boolean;
      invoiceRequest: InvoiceRequestBody | null;
    },
  ): Promise<SubmittedRegistration> {
    const { submission, price, code, now, ipAddress, actor, source, apiKey, sendConfirmation, invoiceRequest } =
      checked;
    // The rodné číslo and health data are sealed here and never reach the audit entry but by name.
    const sensitive = sensitiveKeys([form.definition], REGISTRATION_FIELD_CATALOGUE);
    const cipher = await this.encryption.cipher();
    const registration = await this.createWithVariableSymbol({
      turnusId: turnus.id,
      formVersionId: form.id,
      idempotencyKey: body.idempotencyKey,
      paymentChoice: price.depositTotal === null ? 'full' : 'deposit',
      depositTotal: price.depositTotal,
      ...sealAnswers(cipher, withoutCore(submission.registration), sensitive),
      submittedAt: now,
      source,
      // The Turnus's terms as they are now; a later edit of the Turnus moves no Registration's dates.
      ...dueDatesFor(turnus, now),
    });
    const guardians = guardiansOf(submission.registration);
    const children = submission.participants.map((answers) => ({
      ...coreOf(answers),
      ...sealAnswers(cipher, withoutCore(answers), sensitive),
    }));
    const sealedNames = [submission.registration, ...submission.participants].flatMap((answers) =>
      changedSensitive({}, answers, sensitive),
    );
    const declarations = form.declarations.map(({ id }) => ({
      declarationId: id,
      accepted: accepted(body, id),
      answeredAt: now,
      ipAddress,
    }));

    await this.registrations.addGuardians(registration.id, guardians);
    const participants = await this.registrations.addParticipants(registration.id, children);
    await this.registrations.addPriceLines(
      registration.id,
      price.lines,
      participants.map(({ id }) => id),
    );
    await this.registrations.addDeclarationAnswers(registration.id, declarations);

    if (code !== null) {
      await this.discountCodes.recordUse(code.id, registration.id, now);
    }

    const savedInvoiceRequest =
      invoiceRequest === null ? null : await this.invoiceRequests.save(registration.id, invoiceRequest);
    const invoiced = savedInvoiceRequest === null ? null : savedInvoiceRequest.toDto();

    // What was submitted, as the history shows it; the address is the entry's own, not repeated inside.
    await this.audit.record(actor, {
      action: source === 'admin' ? 'registration.create' : 'registration.submit',
      target: { type: 'registration', id: registration.id },
      change: {
        before: null,
        after: {
          variableSymbol: registration.variableSymbol,
          turnusId: registration.turnusId,
          paymentChoice: registration.paymentChoice,
          depositTotal: registration.depositTotal,
          depositDueDate: registration.depositDueDate,
          balanceDueDate: registration.balanceDueDate,
          guardians,
          participants: children.map(({ firstName, lastName, birthDate }) => ({ firstName, lastName, birthDate })),
          priceLines: price.lines,
          declarations: declarations.map(({ declarationId, accepted: ticked }) => ({
            declarationId,
            accepted: ticked,
          })),
          ...(invoiced === null ? {} : { invoiceRequest: invoiced }),
          ...(source === 'api' ? { source, ...(apiKey === undefined ? {} : { apiKey }) } : {}),
          // Only an admin chooses; a guardian's submission is always confirmed.
          ...(source === 'admin' ? { sendConfirmation } : {}),
        },
      },
      encryptedFields: sealedNames,
    });
    this.jobs.enqueue(generatePrihlaskyJob, { registrationId: registration.id, sendConfirmation });
    this.jobs.enqueue(notifyTeamJob, { registrationId: registration.id });

    const webhookActor =
      source === 'api'
        ? ({ kind: 'api', source: 'api' } as const)
        : source === 'admin'
          ? ({ kind: 'admin', source: 'admin' } as const)
          : ({ kind: 'guardian', source: 'public' } as const);

    await this.webhooks.dispatch({
      eventType: 'registration.created',
      campId: turnus.campId,
      registrationId: registration.id,
      targetType: 'registration',
      targetId: registration.id,
      actor: webhookActor,
    });

    if (savedInvoiceRequest !== null) {
      await this.webhooks.dispatch({
        eventType: 'invoice_request.created',
        campId: turnus.campId,
        registrationId: registration.id,
        targetType: 'invoice_request',
        targetId: savedInvoiceRequest.id,
        actor: webhookActor,
      });
    }

    return {
      id: registration.id,
      variableSymbol: registration.variableSymbol,
      total: price.total,
      depositTotal: registration.depositTotal,
      payment: await this.ledger.paymentInstructionsOf(registration.id),
    };
  }

  /**
   * Create a Registration under a Variable symbol no other of the Organisation has, drawing again on a clash.
   * @param input the Registration without its Variable symbol
   * @throws {Error} when every attempt clashed
   */
  private async createWithVariableSymbol(
    input: Omit<CreateRegistration, 'variableSymbol'>,
  ): Promise<RegistrationEntity> {
    for (let attempt = 1; attempt <= VARIABLE_SYMBOL_ATTEMPTS; attempt++) {
      const created = await this.registrations.create({
        ...input,
        variableSymbol: this.variableSymbols.draw(input.submittedAt),
      });

      if (created !== null) {
        return created;
      }

      this.logger.warn(`Variable symbol clash in Organisation ${this.unitOfWork.organisationId}, attempt ${attempt}`);
    }

    throw new Error('No free Variable symbol was drawn');
  }
}

/**
 * Fix a Registration's deposit and balance due dates by its Turnus's terms at its submission.
 * @param turnus the Turnus
 * @param submittedAt the submission's instant
 */
function dueDatesFor(turnus: TurnusEntity, submittedAt: Date): DueDates {
  return dueDatesOf({ submittedAt, depositDueDays: turnus.depositDueDays, balanceDueDate: turnus.balanceDueDate });
}

/**
 * Tell whether the guardian ticked a declaration.
 * @param body the submission
 * @param declarationId the declaration
 */
function accepted(body: AnswersBody, declarationId: string): boolean {
  return body.declarations.some(({ id, accepted: ticked }) => id === declarationId && ticked);
}

/**
 * Keep the answers that are not core fields, which are stored as columns.
 * @param answers checked answers of one scope
 */
function withoutCore(answers: Answers): Answers {
  return Object.fromEntries(Object.entries(answers).filter(([key]) => !CORE_KEYS.has(key)));
}

/**
 * Read a core text answer, present after the check when given.
 * @param answers checked answers
 * @param key the core field
 */
function textOf(answers: Answers, key: CoreFieldKey): string | null {
  const value = answers[key];

  return typeof value === 'string' ? value : null;
}

/**
 * Read a required core text answer, which the check guarantees.
 * @param answers checked answers
 * @param key the core field
 * @throws {Error} when it is missing, which a checked submission never is
 */
function requiredTextOf(answers: Answers, key: CoreFieldKey): string {
  const value = textOf(answers, key);

  if (value === null) {
    throw new Error(`The checked submission has no ${key}`);
  }

  return value;
}

/**
 * Read the guardians from the per-Registration answers: the first, and the second when named.
 * @param answers the checked per-Registration answers
 */
function guardiansOf(answers: Answers): GuardianFields[] {
  const first: GuardianFields = {
    firstName: requiredTextOf(answers, 'guardianFirstName'),
    lastName: requiredTextOf(answers, 'guardianLastName'),
    email: requiredTextOf(answers, 'guardianEmail'),
    phone: textOf(answers, 'guardianPhone'),
  };
  const secondEmail = textOf(answers, 'secondGuardianEmail');

  return secondEmail === null
    ? [first]
    : [
        first,
        {
          firstName: requiredTextOf(answers, 'secondGuardianFirstName'),
          lastName: requiredTextOf(answers, 'secondGuardianLastName'),
          email: secondEmail,
          phone: textOf(answers, 'secondGuardianPhone'),
        },
      ];
}

/**
 * Read a child's core from its checked answers, stored as columns.
 * @param answers the child's checked answers
 */
function coreOf(answers: Answers): Pick<ParticipantFields, 'firstName' | 'lastName' | 'birthDate'> {
  return {
    firstName: requiredTextOf(answers, 'firstName'),
    lastName: requiredTextOf(answers, 'lastName'),
    birthDate: requiredTextOf(answers, 'birthDate'),
  };
}
