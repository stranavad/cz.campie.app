export const HEALTH_INCIDENT_DRAFT_PREFIX = 'campie:health-incident-draft:';

/**
 * Remove every locally cached Camp health log incident draft from sessionStorage (called on logout,
 * support-access leave, and 401 session expiry so plaintext clinical text never outlives an admin session
 * on a shared camp device).
 */
export function clearAllHealthIncidentDrafts(): void {
  try {
    const keys: string[] = [];

    for (let index = 0; index < window.sessionStorage.length; index += 1) {
      const key = window.sessionStorage.key(index);

      if (key !== null && key.startsWith(HEALTH_INCIDENT_DRAFT_PREFIX)) {
        keys.push(key);
      }
    }

    for (const key of keys) {
      window.sessionStorage.removeItem(key);
    }
  } catch {
    // Ignore storage access errors in restricted browsing modes.
  }
}
