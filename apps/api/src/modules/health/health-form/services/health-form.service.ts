import { isDeepStrictEqual } from 'node:util';
import { ConflictException, Injectable } from '@nestjs/common';

import {
  DEFAULT_COMPLETE_BY_DAYS_BEFORE_START,
  DEFAULT_HEALTH_FORM_DEFINITION,
  diffHealthVersions,
  healthFormDefinitionSchema,
  type HealthForm,
  type HealthFormErrorCode,
  type PublishHealthFormResponse,
  type SaveHealthFormDraftBody,
} from '@repo/schema/health';

import type { Actor } from '../../../../core/audit/actor.ts';
import { AuditService } from '../../../../core/audit/audit.service.ts';
import { Clock } from '../../../../core/ports/clock/clock.port.ts';
import { CampRepository } from '../../../../repositories/camps/camp/camp.repository.ts';
import { HealthFormDraftEntity } from '../../../../repositories/health/health-form/health-form.entity.ts';
import { HealthFormRepository } from '../../../../repositories/health/health-form/health-form.repository.ts';

const PRESET_FIELDS = {
  draft: DEFAULT_HEALTH_FORM_DEFINITION,
  completeByDaysBeforeStart: DEFAULT_COMPLETE_BY_DAYS_BEFORE_START,
};

@Injectable()
export class HealthFormService {
  constructor(
    private readonly healthForms: HealthFormRepository,
    private readonly camps: CampRepository,
    private readonly audit: AuditService,
    private readonly clock: Clock,
  ) {}

  /**
   * Get a Camp's Health record configuration for the admin builder: its saved draft (or Domino's preset
   * lazily on first access), latest published version, and publish impact counts.
   * @param campId Camp id
   */
  public async get(campId: string): Promise<HealthForm> {
    await this.camps.getByIdOrThrow(campId);
    const draft = (await this.healthForms.getDraft(campId)) ?? presetDraft(campId);
    const latest = await this.healthForms.getLatestVersion(campId);
    const impact = await this.healthForms.getPublishImpact(campId);

    return draft.toDto(latest, impact);
  }

  /**
   * Replace a Camp's Health record draft and recommended complete-by lead days, audited.
   * @param actor who does it
   * @param campId Camp id
   * @param body the draft definition and lead days
   */
  public async saveDraft(actor: Actor, campId: string, body: SaveHealthFormDraftBody): Promise<HealthForm> {
    await this.camps.getByIdOrThrow(campId);
    const before = (await this.healthForms.getDraft(campId)) ?? presetDraft(campId);
    const after = await this.healthForms.saveDraft(campId, {
      draft: body.definition,
      completeByDaysBeforeStart: body.completeByDaysBeforeStart,
    });

    if (
      !isDeepStrictEqual(before.draft, after.draft) ||
      before.completeByDaysBeforeStart !== after.completeByDaysBeforeStart
    ) {
      await this.audit.record(actor, {
        action: 'health_record_form.update',
        target: { type: 'health_record_form', id: campId },
        change: { before, after },
      });
    }

    const latest = await this.healthForms.getLatestVersion(campId);
    const impact = await this.healthForms.getPublishImpact(campId);

    return after.toDto(latest, impact);
  }

  /**
   * Publish a Camp's Health record draft as its next immutable version, audited, returning the version and
   * impact counts for already-started or completed Health records.
   * @param actor who does it
   * @param campId Camp id
   * @throws {ConflictException} health_form_definition_invalid when the draft no longer satisfies the
   * catalogue; health_form_field_changed when a custom field changed type, scope or sensitivity under its id
   */
  public async publish(actor: Actor, campId: string): Promise<PublishHealthFormResponse> {
    await this.camps.getByIdOrThrow(campId);
    const { draft } = await this.healthForms.lockDraft(campId, PRESET_FIELDS);
    const latest = await this.healthForms.getLatestVersion(campId);

    if (!healthFormDefinitionSchema.safeParse(draft).success) {
      throw refused('health_form_definition_invalid');
    }

    // A custom field reused under its id must keep its type and scope so existing answers remain readable.
    const published = await this.healthForms.listPublished(campId);

    if (published.some(({ definition }) => diffHealthVersions(definition, draft).changed.length > 0)) {
      throw refused('health_form_field_changed');
    }

    const impact = await this.healthForms.getPublishImpact(campId);
    const publishedBy = actor.kind === 'admin' || actor.kind === 'operator' ? actor.identity : null;
    const version = await this.healthForms.createVersion(campId, {
      version: (latest?.version ?? 0) + 1,
      definition: draft,
      publishedAt: this.clock.now(),
      publishedBy,
    });

    await this.audit.record(actor, {
      action: 'health_record_form_version.create',
      target: { type: 'health_record_form_version', id: version.id },
      change: { before: null, after: { campId, version: version.version } },
    });

    return { ...version.toDto(), ...impact };
  }
}

function refused(code: HealthFormErrorCode): ConflictException {
  return new ConflictException({ code, message: `Health record form refused: ${code}` });
}

function presetDraft(campId: string): HealthFormDraftEntity {
  return new HealthFormDraftEntity({ campId, ...PRESET_FIELDS });
}
