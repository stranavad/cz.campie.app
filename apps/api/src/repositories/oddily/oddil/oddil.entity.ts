import type { InferSelectModel } from 'drizzle-orm';

import type { Oddil, OddilVedouciSummary } from '@repo/schema/oddily';

import type { oddily } from '../../../db/schema.ts';

export type OddilSelectModel = InferSelectModel<typeof oddily>;

export class OddilEntity {
  public readonly id: string;
  public readonly organisationId: string;
  public readonly turnusId: string;
  public readonly name: string;
  public readonly position: number;
  public readonly createdAt: Date;

  constructor(row: OddilSelectModel) {
    this.id = row.id;
    this.organisationId = row.organisationId;
    this.turnusId = row.turnusId;
    this.name = row.name;
    this.position = row.position;
    this.createdAt = row.createdAt;
  }

  toDto(vedouci: OddilVedouciSummary[] = []): Oddil {
    return {
      id: this.id,
      turnusId: this.turnusId,
      name: this.name,
      position: this.position,
      vedouci,
    };
  }
}
