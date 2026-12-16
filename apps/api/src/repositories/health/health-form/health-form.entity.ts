import { isDeepStrictEqual } from 'node:util';
import type { InferSelectModel } from 'drizzle-orm';

import type { HealthForm, HealthFormDefinition, HealthFormPublishImpact, HealthFormVersion } from '@repo/schema/health';

import type { healthRecordFormVersions } from '../../../db/schema.ts';

export type HealthFormVersionSelectModel = InferSelectModel<typeof healthRecordFormVersions>;

// A Camp's draft Health record configuration, or the default preset before the Camp saves its own.
export class HealthFormDraftEntity {
  public readonly campId: string;
  public readonly completeByDaysBeforeStart: number | null;
  public readonly draft: HealthFormDefinition;

  constructor(row: { campId: string; completeByDaysBeforeStart: number | null; draft: HealthFormDefinition }) {
    this.campId = row.campId;
    this.completeByDaysBeforeStart = row.completeByDaysBeforeStart;
    this.draft = row.draft;
  }

  toDto(latest: HealthFormVersionEntity | null, impact: HealthFormPublishImpact): HealthForm {
    return {
      campId: this.campId,
      completeByDaysBeforeStart: this.completeByDaysBeforeStart,
      draft: this.draft,
      latest: latest === null ? null : latest.toDto(),
      // Compared by value, not text: jsonb keeps its own key order.
      draftChanged: latest === null || !isDeepStrictEqual(this.draft, latest.definition),
      impact,
    };
  }
}

export class HealthFormVersionEntity {
  public readonly id: string;
  public readonly campId: string;
  public readonly version: number;
  public readonly definition: HealthFormDefinition;
  public readonly publishedAt: Date;
  public readonly publishedBy: string | null;

  constructor(row: HealthFormVersionSelectModel) {
    this.id = row.id;
    this.campId = row.campId;
    this.version = row.version;
    this.definition = row.definition;
    this.publishedAt = row.publishedAt;
    this.publishedBy = row.publishedBy;
  }

  toDto(): HealthFormVersion {
    return {
      version: this.version,
      definition: this.definition,
      publishedAt: this.publishedAt.toISOString(),
      publishedBy: this.publishedBy,
    };
  }
}
