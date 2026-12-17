import { useRef, useState } from 'react';

import type { StarterConsent } from '@repo/schema/consents';

import { useConsentQuery, useConsentsQuery } from '@/features/camps/api/camps.queries';
import { draftOf, draftOfStarter } from '@/features/camps/components/consents-section/use-consent-editor.hook';

// Which Consent is open (first by default when any exist), and what a new one starts from.
export function useConsentsSection(organisationId: string, campId: string) {
  const consents = useConsentsQuery(organisationId, campId);
  // undefined: default (first Consent when any exist); null: a new Consent; string: chosen Consent id.
  const [selection, setSelection] = useState<string | null | undefined>(undefined);
  const [starter, setStarter] = useState<StarterConsent | null>(null);
  // The editor sits under the list on narrow screens, so opening or starting a Consent brings it into view.
  const editorRef = useRef<HTMLDivElement>(null);
  const list = consents.data ?? [];
  const isAdding = selection === null;
  const openId = isAdding ? null : (list.find((consent) => consent.id === selection)?.id ?? list[0]?.id);
  const opened = useConsentQuery(organisationId, campId, openId ?? null);
  const [newest] = opened.data?.versions ?? [];

  const scrollToEditor = () => {
    editorRef.current?.scrollIntoView({ block: 'nearest' });
  };

  return {
    consents,
    list,
    openId,
    isAdding,
    editorRef,
    open: (consentId: string) => {
      setSelection(consentId);
      scrollToEditor();
    },
    openAfterSave: (consentId: string) => {
      setSelection(consentId);
    },
    startNew: (from: StarterConsent | null) => {
      setStarter(from);
      setSelection(null);
      scrollToEditor();
    },
    cancelNew: () => setSelection(undefined),
    newKey: `new-${starter?.key ?? 'blank'}`,
    newDraft: () => (starter === null ? draftOf(null) : draftOfStarter(starter)),
    opened,
    newest,
    // The version the next save publishes.
    nextVersion: (newest?.version ?? 0) + 1,
    hasNone: consents.data?.length === 0,
  };
}
