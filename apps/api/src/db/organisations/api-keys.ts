import { sql } from 'drizzle-orm';
import * as p from 'drizzle-orm/pg-core';

import { admins } from '../admins/admins.ts';
import { id } from '../helpers/ids.ts';
import { organisationId, organisationPolicy } from '../helpers/organisation.ts';
import { organisations } from './organisations.ts';

// Organisation-scoped API keys used server-to-server by external websites for the versioned registration API.
// Only the SHA-256 hash and a short non-secret display prefix are stored; the plaintext secret is never persisted.
export const apiKeys = p.snakeCase.table.withRLS(
  'api_keys',
  {
    id: id(),
    organisationId: organisationId().references(() => organisations.id, { onDelete: 'cascade' }),
    name: p.text().notNull(),
    keyPrefix: p.text().notNull(),
    keyHash: p.text().notNull(),
    allowedReturnOrigins: p
      .text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    lastUsedAt: p.timestamp({ withTimezone: true }),
    revokedAt: p.timestamp({ withTimezone: true }),
    createdAt: p.timestamp({ withTimezone: true }).notNull(),
    createdByAdminId: p.uuid().references(() => admins.id, { onDelete: 'set null' }),
  },
  (table) => [
    p.unique('api_keys_key_hash_key').on(table.keyHash),
    p.index('api_keys_organisation_id_idx').on(table.organisationId),
    p.check('api_keys_name_length', sql`char_length(${table.name}) BETWEEN 1 AND 100`),
    organisationPolicy(),
  ],
);
