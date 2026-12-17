import { sql } from 'drizzle-orm';
import * as p from 'drizzle-orm/pg-core';

import { WEBHOOK_PAYLOAD_LEVELS } from '@repo/schema/webhooks';

import { admins } from '../admins/admins.ts';
import { encrypted } from '../helpers/encrypted.ts';
import { id } from '../helpers/ids.ts';
import { organisationId, organisationPolicy } from '../helpers/organisation.ts';
import { organisations } from './organisations.ts';

export const webhookPayloadLevel = p.pgEnum('webhook_payload_level', WEBHOOK_PAYLOAD_LEVELS);

// Organisation-scoped outbound Webhooks; signing secrets and custom header values are encrypted with the
// Organisation's data key and never returned after creation/rotation.
export const webhooks = p.snakeCase.table.withRLS(
  'webhooks',
  {
    id: id(),
    organisationId: organisationId().references(() => organisations.id, { onDelete: 'cascade' }),
    name: p.text().notNull(),
    url: p.text().notNull(),
    enabled: p.boolean().notNull().default(true),
    campIds: p.uuid().array(),
    events: p.text().array().notNull(),
    payloadLevel: webhookPayloadLevel().notNull().default('standard'),
    includeDownloadUrls: p.boolean().notNull().default(false),
    secretPrefix: p.text().notNull(),
    secretEncrypted: encrypted().notNull(),
    previousSecretEncrypted: encrypted(),
    previousSecretExpiresAt: p.timestamp({ withTimezone: true }),
    customHeadersEncrypted: encrypted(),
    customHeaderNames: p
      .text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    consecutiveFailures: p.integer().notNull().default(0),
    autoPausedAt: p.timestamp({ withTimezone: true }),
    createdAt: p.timestamp({ withTimezone: true }).notNull(),
    updatedAt: p.timestamp({ withTimezone: true }).notNull(),
    createdByAdminId: p.uuid().references(() => admins.id, { onDelete: 'set null' }),
  },
  (table) => [
    p.unique('webhooks_organisation_id_id_key').on(table.organisationId, table.id),
    p.index('webhooks_organisation_id_idx').on(table.organisationId),
    p.check('webhooks_name_length', sql`char_length(${table.name}) BETWEEN 1 AND 100`),
    p.check('webhooks_events_non_empty', sql`cardinality(${table.events}) > 0`),
    p.check('webhooks_consecutive_failures_non_negative', sql`${table.consecutiveFailures} >= 0`),
    organisationPolicy(),
  ],
);
