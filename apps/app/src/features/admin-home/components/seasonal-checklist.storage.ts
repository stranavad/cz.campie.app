// Remember per Organisation and Camp whether the organiser dismissed the seasonal checklist card.
const storageKey = (organisationId: string, campId: string) =>
  `seasonal-checklist-dismissed.${organisationId}.${campId}`;

export function isSeasonalChecklistDismissed(organisationId: string, campId: string): boolean {
  try {
    return localStorage.getItem(storageKey(organisationId, campId)) === '1';
  } catch {
    return false;
  }
}

export function dismissSeasonalChecklist(organisationId: string, campId: string): void {
  try {
    localStorage.setItem(storageKey(organisationId, campId), '1');
  } catch {
    // Ignore storage errors (private browsing or full storage); React state still hides it for the session.
  }
}
