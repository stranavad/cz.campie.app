import type { ConsentState } from '@repo/schema/consents';

export interface NesouhlasyConsentInput {
  readonly id: string;
  readonly title: string;
  readonly itemOrder: readonly string[];
  readonly itemLabels: Readonly<Record<string, string>>;
}

export interface NesouhlasyParticipantInput {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly oddilName: string | null;
}

export interface NesouhlasyStateInput {
  readonly participantId: string;
  readonly consentId: string;
  readonly state: ConsentState;
  readonly withdrawnAt: string | null;
  readonly declinedItems: readonly { readonly itemId: string; readonly text: string }[];
}

export interface NesouhlasyPersonRow {
  readonly participantId: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly oddilName: string | null;
}

export interface NesouhlasyWithdrawnRow extends NesouhlasyPersonRow {
  readonly withdrawnAt: string | null;
}

export interface NesouhlasyWithdrawnGroup {
  readonly consentId: string;
  readonly consentTitle: string;
  readonly entries: readonly NesouhlasyWithdrawnRow[];
}

export interface NesouhlasyUnsignedGroup {
  readonly consentId: string;
  readonly consentTitle: string;
  readonly entries: readonly NesouhlasyPersonRow[];
}

export interface NesouhlasyDeclinedItemBlock {
  readonly itemId: string;
  readonly title: string;
  readonly isPhoto: boolean;
  readonly decliners: readonly NesouhlasyPersonRow[];
}

export interface NesouhlasyDeclinedConsentBlock {
  readonly consentId: string;
  readonly consentTitle: string;
  readonly items: readonly NesouhlasyDeclinedItemBlock[];
}

export interface NesouhlasyOverviewModel {
  readonly withdrawn: readonly NesouhlasyWithdrawnGroup[];
  readonly unsigned: readonly NesouhlasyUnsignedGroup[];
  readonly declinedByConsent: readonly NesouhlasyDeclinedConsentBlock[];
  readonly isEmpty: boolean;
}

export interface BuildNesouhlasyInput {
  readonly consents: readonly NesouhlasyConsentInput[];
  readonly participants: readonly NesouhlasyParticipantInput[];
  readonly states: readonly NesouhlasyStateInput[];
}

const PHOTO_KEYWORDS = /foto|fotografi|vide|snímk/i;

function firstLine(text: string): string {
  const line = text
    .split(/\r?\n/u)
    .map((part) => part.trim())
    .find((part) => part !== '');

  return line ?? text.trim();
}

function sortPeople<T extends NesouhlasyPersonRow>(rows: readonly T[]): T[] {
  return [...rows].sort(
    (one, other) =>
      one.lastName.localeCompare(other.lastName, 'cs') ||
      one.firstName.localeCompare(other.firstName, 'cs') ||
      one.participantId.localeCompare(other.participantId),
  );
}

/**
 * Group active Registered Participants' Consent statuses into the three Přehled nesouhlasů blocks:
 * (1) Withdrawn Consents, (2) Unsigned Consents, and (3) declined `yes_no` items grouped by Consent and
 * ordered most-declined first.
 * @param input active Consents, active Registered Participants and their per-Consent states
 */
export function buildNesouhlasyOverview(input: BuildNesouhlasyInput): NesouhlasyOverviewModel {
  const stateByKey = new Map(input.states.map((entry) => [`${entry.participantId}:${entry.consentId}`, entry]));

  const withdrawn: NesouhlasyWithdrawnGroup[] = [];
  const unsigned: NesouhlasyUnsignedGroup[] = [];
  const declinedByConsent: NesouhlasyDeclinedConsentBlock[] = [];

  for (const consent of input.consents) {
    const withdrawnEntries: NesouhlasyWithdrawnRow[] = [];
    const unsignedEntries: NesouhlasyPersonRow[] = [];
    const declinersByItem = new Map<string, { title: string; decliners: NesouhlasyPersonRow[] }>();

    for (const participant of input.participants) {
      const state = stateByKey.get(`${participant.id}:${consent.id}`);
      const person: NesouhlasyPersonRow = {
        participantId: participant.id,
        firstName: participant.firstName,
        lastName: participant.lastName,
        oddilName: participant.oddilName,
      };

      if (state === undefined || state.state === 'unsigned') {
        unsignedEntries.push(person);
        continue;
      }

      if (state.state === 'withdrawn') {
        withdrawnEntries.push({ ...person, withdrawnAt: state.withdrawnAt });
        continue;
      }

      for (const declined of state.declinedItems) {
        const label = firstLine(consent.itemLabels[declined.itemId] ?? declined.text);
        const existing = declinersByItem.get(declined.itemId);

        if (existing === undefined) {
          declinersByItem.set(declined.itemId, { title: label, decliners: [person] });
        } else {
          existing.decliners.push(person);
        }
      }
    }

    if (withdrawnEntries.length > 0) {
      withdrawn.push({
        consentId: consent.id,
        consentTitle: consent.title,
        entries: sortPeople(withdrawnEntries),
      });
    }

    if (unsignedEntries.length > 0) {
      unsigned.push({
        consentId: consent.id,
        consentTitle: consent.title,
        entries: sortPeople(unsignedEntries),
      });
    }

    if (declinersByItem.size > 0) {
      const orderIndex = new Map(consent.itemOrder.map((id, index) => [id, index]));
      const items: NesouhlasyDeclinedItemBlock[] = [...declinersByItem.entries()]
        .map(([itemId, entry]) => ({
          itemId,
          title: entry.title,
          isPhoto: PHOTO_KEYWORDS.test(entry.title),
          decliners: sortPeople(entry.decliners),
        }))
        .sort(
          (one, other) =>
            other.decliners.length - one.decliners.length ||
            (orderIndex.get(one.itemId) ?? Number.MAX_SAFE_INTEGER) -
              (orderIndex.get(other.itemId) ?? Number.MAX_SAFE_INTEGER) ||
            one.title.localeCompare(other.title, 'cs'),
        );

      declinedByConsent.push({
        consentId: consent.id,
        consentTitle: consent.title,
        items,
      });
    }
  }

  return {
    withdrawn,
    unsigned,
    declinedByConsent,
    isEmpty: withdrawn.length === 0 && unsigned.length === 0 && declinedByConsent.length === 0,
  };
}
