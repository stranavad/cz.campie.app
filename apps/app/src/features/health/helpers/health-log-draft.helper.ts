import { z } from 'zod';

import { HEALTH_INCIDENT_DRAFT_PREFIX } from '@/lib/utils';

const incidentDraftSchema = z.object({
  id: z.uuid(),
  occurredAt: z.string(),
  description: z.string(),
  procedure: z.string(),
  signature: z.string(),
  visibleToGuardians: z.boolean(),
  guardianDescription: z.string(),
  notifyGuardians: z.boolean(),
});

export type HealthIncidentDraft = z.infer<typeof incidentDraftSchema>;

export function incidentCreateDraftKey(organisationId: string, turnusId: string, participantId: string): string {
  return `${HEALTH_INCIDENT_DRAFT_PREFIX}create:${organisationId}:${turnusId}:${participantId}`;
}

export function incidentCorrectDraftKey(organisationId: string, incidentId: string): string {
  return `${HEALTH_INCIDENT_DRAFT_PREFIX}correct:${organisationId}:${incidentId}`;
}

export function hasMeaningfulIncidentDraft(draft: HealthIncidentDraft): boolean {
  return draft.description.trim() !== '' || draft.procedure.trim() !== '' || draft.guardianDescription.trim() !== '';
}

export function readIncidentDraft(key: string): HealthIncidentDraft | null {
  try {
    const raw = window.sessionStorage.getItem(key);

    if (raw === null) {
      return null;
    }

    const parsed = incidentDraftSchema.safeParse(JSON.parse(raw));

    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function writeIncidentDraft(key: string, draft: HealthIncidentDraft): void {
  try {
    window.sessionStorage.setItem(key, JSON.stringify(draft));
  } catch {
    // Ignore storage quota or private browsing errors so typing is never blocked.
  }
}

export function clearIncidentDraft(key: string): void {
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // Ignore storage access errors.
  }
}

export function listCreateIncidentDraftParticipants(organisationId: string, turnusId: string): string[] {
  const prefix = `${HEALTH_INCIDENT_DRAFT_PREFIX}create:${organisationId}:${turnusId}:`;

  try {
    const participantIds: string[] = [];

    for (let index = 0; index < window.sessionStorage.length; index += 1) {
      const key = window.sessionStorage.key(index);

      if (key === null || !key.startsWith(prefix)) {
        continue;
      }

      const draft = readIncidentDraft(key);

      if (draft !== null && hasMeaningfulIncidentDraft(draft)) {
        participantIds.push(key.slice(prefix.length));
      }
    }

    return participantIds;
  } catch {
    return [];
  }
}
