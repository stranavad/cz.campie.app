import { z } from 'zod';

import { defineEndpoint, multilineText, requiredText } from '@repo/schema/shared';

import {
  guardianHealthIncidentSchema,
  HEALTH_INCIDENT_SIGNATURE_MAX,
  HEALTH_INCIDENT_TEXT_MAX,
  HEALTH_LOG_CANCEL_REASON_MAX,
  HEALTH_TICK_NOTE_MAX,
  healthIncidentEntrySchema,
  healthIncidentRevisionSchema,
  participantTickEntrySchema,
  TICK_REMOVAL_STATUSES,
  TICK_SIDES,
  turnusHealthLogSchema,
} from './health-log.resource.ts';

const optionalMultiline = (max: number) =>
  multilineText(max)
    .transform((value) => (value === '' ? null : value))
    .nullable()
    .optional()
    .default(null);

const requiredMultiline = (max: number) => multilineText(max).pipe(z.string().min(1));

const incidentVisibilityCheck = (
  value: {
    readonly visibleToGuardians: boolean;
    readonly notifyGuardians: boolean;
    readonly guardianDescription: string | null;
  },
  ctx: z.RefinementCtx,
) => {
  if (value.notifyGuardians && !value.visibleToGuardians) {
    ctx.addIssue({
      code: 'custom',
      path: ['notifyGuardians'],
      message: 'health_incident_not_visible_to_guardians',
    });
  }

  if (value.visibleToGuardians && value.guardianDescription === null) {
    ctx.addIssue({
      code: 'custom',
      path: ['guardianDescription'],
      message: 'health_incident_guardian_description_required',
    });
  }
};

export const turnusHealthLogParamsSchema = z.object({
  turnusId: z.uuid(),
});

export type TurnusHealthLogParams = z.infer<typeof turnusHealthLogParamsSchema>;

export const healthIncidentParamsSchema = z.object({
  incidentId: z.uuid(),
});

export type HealthIncidentParams = z.infer<typeof healthIncidentParamsSchema>;

export const participantTickParamsSchema = z.object({
  tickId: z.uuid(),
});

export type ParticipantTickParams = z.infer<typeof participantTickParamsSchema>;

export const guardianHealthIncidentsParamsSchema = z.object({
  registrationId: z.uuid(),
});

export type GuardianHealthIncidentsParams = z.infer<typeof guardianHealthIncidentsParamsSchema>;

export const listTurnusHealthLogQuerySchema = z.object({
  participantId: z.uuid().optional(),
  includeCancelled: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
});

export type ListTurnusHealthLogQuery = z.output<typeof listTurnusHealthLogQuerySchema>;

export const createHealthIncidentBodySchema = z
  .object({
    id: z.uuid().optional(),
    participantId: z.uuid(),
    occurredAt: z.iso.datetime(),
    description: requiredMultiline(HEALTH_INCIDENT_TEXT_MAX),
    procedure: requiredMultiline(HEALTH_INCIDENT_TEXT_MAX),
    signature: requiredText(HEALTH_INCIDENT_SIGNATURE_MAX),
    guardianDescription: optionalMultiline(HEALTH_INCIDENT_TEXT_MAX),
    visibleToGuardians: z.boolean().optional().default(false),
    notifyGuardians: z.boolean().optional().default(false),
  })
  .superRefine(incidentVisibilityCheck);

export type CreateHealthIncidentBody = z.input<typeof createHealthIncidentBodySchema>;

export const correctHealthIncidentBodySchema = z
  .object({
    expectedRevisionNumber: z.number().int().min(1).optional(),
    occurredAt: z.iso.datetime(),
    description: requiredMultiline(HEALTH_INCIDENT_TEXT_MAX),
    procedure: requiredMultiline(HEALTH_INCIDENT_TEXT_MAX),
    signature: requiredText(HEALTH_INCIDENT_SIGNATURE_MAX),
    guardianDescription: optionalMultiline(HEALTH_INCIDENT_TEXT_MAX),
    visibleToGuardians: z.boolean(),
    notifyGuardians: z.boolean().optional().default(false),
  })
  .superRefine(incidentVisibilityCheck);

export type CorrectHealthIncidentBody = z.input<typeof correctHealthIncidentBodySchema>;

export const cancelHealthLogEntryBodySchema = z.object({
  reason: requiredMultiline(HEALTH_LOG_CANCEL_REASON_MAX),
});

export type CancelHealthLogEntryBody = z.input<typeof cancelHealthLogEntryBodySchema>;

export const createParticipantTickBodySchema = z.object({
  id: z.uuid().optional(),
  participantId: z.uuid(),
  side: z.enum(TICK_SIDES),
  xPct: z.number().min(0).max(100),
  yPct: z.number().min(0).max(100),
  removalStatus: z.enum(TICK_REMOVAL_STATUSES),
  foundAt: z.iso.datetime(),
  note: optionalMultiline(HEALTH_TICK_NOTE_MAX),
});

export type CreateParticipantTickBody = z.input<typeof createParticipantTickBodySchema>;

// Unified Turnus Camp health log timeline (Health incidents + Ticks, newest first), strictly by turnus_id;
// Health read. Writes health_log.view audit entry.
export const listTurnusHealthLogEndpoint = defineEndpoint({
  method: 'GET',
  path: '/turnusy/:turnusId/health-log',
  params: turnusHealthLogParamsSchema,
  query: listTurnusHealthLogQuerySchema,
  response: turnusHealthLogSchema,
});

// Immutable encrypted revision history of one Health incident, oldest revision first; Health read.
// Writes health_log.view audit entry targeting the Participant.
export const listHealthIncidentRevisionsEndpoint = defineEndpoint({
  method: 'GET',
  path: '/health-incidents/:incidentId/revisions',
  params: healthIncidentParamsSchema,
  response: z.array(healthIncidentRevisionSchema),
});

// Create a new encrypted Health incident (revision 1) snapshotted to the Turnus; Health write.
export const createHealthIncidentEndpoint = defineEndpoint({
  method: 'POST',
  path: '/turnusy/:turnusId/health-incidents',
  params: turnusHealthLogParamsSchema,
  body: createHealthIncidentBodySchema,
  response: healthIncidentEntrySchema,
});

// Append a new encrypted revision to an existing non-cancelled Health incident; Health write.
export const correctHealthIncidentEndpoint = defineEndpoint({
  method: 'PATCH',
  path: '/health-incidents/:incidentId',
  params: healthIncidentParamsSchema,
  body: correctHealthIncidentBodySchema,
  response: healthIncidentEntrySchema,
});

// Soft-cancel an erroneous Health incident with an encrypted reason (immediately hidden from Guardians); Health write.
export const cancelHealthIncidentEndpoint = defineEndpoint({
  method: 'POST',
  path: '/health-incidents/:incidentId/cancel',
  params: healthIncidentParamsSchema,
  body: cancelHealthLogEntryBodySchema,
  response: healthIncidentEntrySchema,
  status: 200,
});

// Record an append-only Tick with sequential non-shifting per-Participant numbering; Health write.
export const createParticipantTickEndpoint = defineEndpoint({
  method: 'POST',
  path: '/turnusy/:turnusId/ticks',
  params: turnusHealthLogParamsSchema,
  body: createParticipantTickBodySchema,
  response: participantTickEntrySchema,
});

// Soft-cancel an erroneous Tick with an encrypted reason (preserving sequence numbers of all Ticks); Health write.
export const cancelParticipantTickEndpoint = defineEndpoint({
  method: 'POST',
  path: '/ticks/:tickId/cancel',
  params: participantTickParamsSchema,
  body: cancelHealthLogEntryBodySchema,
  response: participantTickEntrySchema,
  status: 200,
});

// Shared non-cancelled Health incidents for a guardian's Registration: strictly { id, participantId, occurredAt,
// guardianDescription }. Never internal wording, revisions, cancelled entries or Ticks.
export const listGuardianHealthIncidentsEndpoint = defineEndpoint({
  method: 'GET',
  path: '/portal/registrations/:registrationId/health-incidents',
  params: guardianHealthIncidentsParamsSchema,
  response: z.array(guardianHealthIncidentSchema),
});
