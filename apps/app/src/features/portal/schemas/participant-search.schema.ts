import { z } from 'zod';

// Deep link to pre-select a Participant on per-Registration portal sub-routes (?dite=<participantId>).
export const portalParticipantSearchSchema = z.object({
  dite: z.uuid().optional().catch(undefined),
});
