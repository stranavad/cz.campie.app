import { sql } from 'drizzle-orm';
import * as p from 'drizzle-orm/pg-core';

import { encrypted } from '../helpers/encrypted.ts';
import { id } from '../helpers/ids.ts';
import { organisationId, organisationPolicy } from '../helpers/organisation.ts';
import { healthIncidents } from './health-incidents.ts';

// Immutable encrypted revisions of a Health incident; every correction appends revision_number + 1.
export const healthIncidentRevisions = p.snakeCase.table.withRLS(
  'health_incident_revisions',
  {
    id: id(),
    organisationId: organisationId(),
    incidentId: p.uuid().notNull(),
    revisionNumber: p.integer().notNull(),
    encryptedPayload: encrypted().notNull(),
    createdAt: p.timestamp({ withTimezone: true }).notNull(),
    createdByAdminId: p.uuid().notNull(),
  },
  (table) => [
    p.unique('health_incident_revisions_incident_id_revision_number_key').on(table.incidentId, table.revisionNumber),
    p.foreignKey({
      name: 'health_incident_revisions_health_incidents_fkey',
      columns: [table.organisationId, table.incidentId],
      foreignColumns: [healthIncidents.organisationId, healthIncidents.id],
    }),
    p.check('health_incident_revisions_revision_number', sql`${table.revisionNumber} >= 1`),
    organisationPolicy(),
  ],
);
