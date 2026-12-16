import { z } from 'zod';

import { calendarDateSchema } from '@repo/schema/shared';

export const TICK_SIDES = ['front', 'back'] as const;

export type TickSide = (typeof TICK_SIDES)[number];

export const TICK_REMOVAL_STATUSES = ['removed_whole', 'head_left', 'to_doctor'] as const;

export type TickRemovalStatus = (typeof TICK_REMOVAL_STATUSES)[number];

export const HEALTH_INCIDENT_TEXT_MAX = 4000;
export const HEALTH_INCIDENT_SIGNATURE_MAX = 200;
export const HEALTH_TICK_NOTE_MAX = 1000;
export const HEALTH_LOG_CANCEL_REASON_MAX = 500;

export const HEALTH_LOG_ERROR_CODES = [
  'health_incident_cancelled',
  'health_incident_stale',
  'health_incident_not_visible_to_guardians',
  'health_incident_guardian_description_required',
  'health_incident_notification_unavailable',
  'health_tick_cancelled',
  'health_log_id_conflict',
  'health_log_guardian_only',
] as const;

export type HealthLogErrorCode = (typeof HEALTH_LOG_ERROR_CODES)[number];

export const healthLogActorSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  firstName: z.string().nullable(),
  lastName: z.string().nullable(),
});

export type HealthLogActor = z.infer<typeof healthLogActorSchema>;

export const healthLogOddilSchema = z.object({
  id: z.uuid(),
  name: z.string(),
});

export type HealthLogOddil = z.infer<typeof healthLogOddilSchema>;

export const healthIncidentRevisionSchema = z.object({
  id: z.uuid(),
  revisionNumber: z.number().int().min(1),
  occurredAt: z.iso.datetime(),
  description: z.string(),
  procedure: z.string(),
  signature: z.string(),
  guardianDescription: z.string().nullable(),
  createdAt: z.iso.datetime(),
  createdBy: healthLogActorSchema.nullable(),
});

export type HealthIncidentRevision = z.infer<typeof healthIncidentRevisionSchema>;

export const healthIncidentEntrySchema = z.object({
  kind: z.literal('incident'),
  id: z.uuid(),
  turnusId: z.uuid(),
  participantId: z.uuid(),
  participantFirstName: z.string(),
  participantLastName: z.string(),
  oddil: healthLogOddilSchema.nullable(),
  occurredAt: z.iso.datetime(),
  description: z.string(),
  procedure: z.string(),
  signature: z.string(),
  guardianDescription: z.string().nullable(),
  visibleToGuardians: z.boolean(),
  notifiedGuardiansAt: z.iso.datetime().nullable(),
  revisionCount: z.number().int().min(1),
  cancelledAt: z.iso.datetime().nullable(),
  cancelledBy: healthLogActorSchema.nullable(),
  cancelReason: z.string().nullable(),
  createdAt: z.iso.datetime(),
  createdBy: healthLogActorSchema.nullable(),
});

export type HealthIncidentEntry = z.infer<typeof healthIncidentEntrySchema>;

export const participantTickEntrySchema = z.object({
  kind: z.literal('tick'),
  id: z.uuid(),
  turnusId: z.uuid(),
  participantId: z.uuid(),
  participantFirstName: z.string(),
  participantLastName: z.string(),
  oddil: healthLogOddilSchema.nullable(),
  sequenceNumber: z.number().int().min(1),
  side: z.enum(TICK_SIDES),
  xPct: z.number().min(0).max(100),
  yPct: z.number().min(0).max(100),
  removalStatus: z.enum(TICK_REMOVAL_STATUSES),
  foundAt: z.iso.datetime(),
  note: z.string().nullable(),
  foundBy: healthLogActorSchema.nullable(),
  cancelledAt: z.iso.datetime().nullable(),
  cancelledBy: healthLogActorSchema.nullable(),
  cancelReason: z.string().nullable(),
  createdAt: z.iso.datetime(),
});

export type ParticipantTickEntry = z.infer<typeof participantTickEntrySchema>;

export const healthLogTimelineEntrySchema = z.discriminatedUnion('kind', [
  healthIncidentEntrySchema,
  participantTickEntrySchema,
]);

export type HealthLogTimelineEntry = z.infer<typeof healthLogTimelineEntrySchema>;

export const turnusHealthLogSchema = z.object({
  turnus: z.object({
    id: z.uuid(),
    campId: z.uuid(),
    campName: z.string(),
    name: z.string(),
    startDate: calendarDateSchema,
    endDate: calendarDateSchema,
  }),
  campHealthLogEnabled: z.boolean(),
  healthIncidentSharedEmailEnabled: z.boolean(),
  entries: z.array(healthLogTimelineEntrySchema),
});

export type TurnusHealthLog = z.infer<typeof turnusHealthLogSchema>;

// Strictly what guardians may see for a shared, non-cancelled Health incident: never internal wording,
// procedure, signature, prior revisions, cancelled records or Ticks.
export const guardianHealthIncidentSchema = z.object({
  id: z.uuid(),
  participantId: z.uuid(),
  occurredAt: z.iso.datetime(),
  guardianDescription: z.string(),
});

export type GuardianHealthIncident = z.infer<typeof guardianHealthIncidentSchema>;
