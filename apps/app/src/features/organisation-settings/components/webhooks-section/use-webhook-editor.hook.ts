import { useRef, useState } from 'react';

import type { CreateWebhookBody, UpdateWebhookBody, Webhook } from '@repo/schema/organisations';
import {
  MAX_WEBHOOK_CUSTOM_HEADERS,
  validateWebhookCustomHeaders,
  validateWebhookUrl,
  type WebhookOperationalEventType,
  type WebhookPayloadLevel,
} from '@repo/schema/webhooks';

import { DEFAULT_WEBHOOK_EVENTS } from '@/features/organisation-settings/components/webhooks-section/webhook-event-groups.constant';

export type WebhookHeadersMode = 'keep' | 'replace' | 'clear';

export interface WebhookHeaderDraft {
  readonly id: string;
  readonly name: string;
  readonly value: string;
}

interface UseWebhookEditorOptions {
  initial: Webhook | null;
  canSelectCamps: boolean;
  canUseFull: boolean;
}

export function useWebhookEditor({ initial, canSelectCamps, canUseFull }: UseWebhookEditorOptions) {
  const isEditing = initial !== null;
  const nextRowIdRef = useRef(1);
  const makeRow = (): WebhookHeaderDraft => {
    const id = `header-${String(nextRowIdRef.current)}`;

    nextRowIdRef.current += 1;

    return { id, name: '', value: '' };
  };

  const [name, setName] = useState(initial?.name ?? '');
  const [url, setUrl] = useState(initial?.url ?? '');
  const [urlTouched, setUrlTouched] = useState(false);
  const [campScope, setCampScope] = useState<'all' | 'selected'>(initial?.campIds ? 'selected' : 'all');
  const [selectedCampIds, setSelectedCampIds] = useState<string[]>(initial?.campIds ?? []);
  const [events, setEvents] = useState<WebhookOperationalEventType[]>(
    initial ? [...initial.events] : [...DEFAULT_WEBHOOK_EVENTS],
  );
  const [payloadLevel, setPayloadLevel] = useState<WebhookPayloadLevel>(initial?.payloadLevel ?? 'standard');
  const [includeDownloadUrls, setIncludeDownloadUrls] = useState(initial?.includeDownloadUrls ?? false);
  const [headersMode, setHeadersMode] = useState<WebhookHeadersMode>(isEditing ? 'keep' : 'replace');
  const [headers, setHeaders] = useState<WebhookHeaderDraft[]>([]);
  const [acknowledgeExternalTransfer, setAcknowledgeExternalTransfer] = useState(false);

  const effectiveDownloadUrls = payloadLevel === 'minimal' ? false : includeDownloadUrls;

  // Match backend WebhookService: explicit acknowledgement is required whenever 'full' or
  // 'includeDownloadUrls' is newly enabled (on create, or transitioning from off -> on during edit).
  const enablingFull = payloadLevel === 'full' && (!isEditing || initial.payloadLevel !== 'full');
  const enablingDownloadUrls = effectiveDownloadUrls && (!isEditing || !initial.includeDownloadUrls);
  const requiresExternalTransferAck = enablingFull || enablingDownloadUrls;

  const urlValidation = validateWebhookUrl(url);
  const urlErrorCode = !urlValidation.ok && (urlTouched || url.trim().length > 0) ? urlValidation.code : null;

  const nonEmptyHeaders = headers.filter((row) => row.name.trim() !== '' || row.value.trim() !== '');
  // On Edit -> 'replace', require at least one header row so leaving the placeholder empty never wipes headers.
  const replaceNeedsAtLeastOne = isEditing && headersMode === 'replace' && nonEmptyHeaders.length === 0;
  const headersValidation =
    headersMode === 'replace'
      ? validateWebhookCustomHeaders(nonEmptyHeaders.map((row) => ({ name: row.name.trim(), value: row.value })))
      : ({ ok: true, headers: [] } as const);
  const headersError =
    headersMode === 'replace' && !replaceNeedsAtLeastOne && !headersValidation.ok
      ? { code: headersValidation.code, headerName: headersValidation.headerName }
      : null;

  const campSelectionValid = !canSelectCamps || campScope === 'all' || selectedCampIds.length > 0;
  // Matches backend WebhookService.update: Support without 'health' cannot save an edit while payloadLevel is 'full'.
  const editingFullWithoutHealth = isEditing && initial.payloadLevel === 'full' && !canUseFull;
  const fullAllowed = payloadLevel !== 'full' || canUseFull;

  const handlePayloadLevelChange = (next: WebhookPayloadLevel) => {
    setPayloadLevel(next);

    if (next === 'minimal') {
      setIncludeDownloadUrls(false);
    }

    // Reset external transfer acknowledgement whenever the user toggles sensitivity levels.
    setAcknowledgeExternalTransfer(false);
  };

  const handleIncludeDownloadUrlsChange = (checked: boolean) => {
    setIncludeDownloadUrls(checked);

    if (!checked && !enablingFull) {
      setAcknowledgeExternalTransfer(false);
    }
  };

  const handleHeadersModeChange = (nextMode: WebhookHeadersMode) => {
    setHeadersMode(nextMode);

    if (nextMode === 'replace' && headers.length === 0) {
      setHeaders([makeRow()]);
    } else if (nextMode !== 'replace') {
      setHeaders([]);
    }
  };

  const addHeaderRow = () => {
    setHeaders((current) => (current.length >= MAX_WEBHOOK_CUSTOM_HEADERS ? current : [...current, makeRow()]));
  };

  const updateHeaderRow = (id: string, patch: { name?: string; value?: string }) => {
    setHeaders((current) => current.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  };

  const removeHeaderRow = (id: string) => {
    setHeaders((current) => current.filter((row) => row.id !== id));
  };

  const toggleCamp = (campId: string, checked: boolean) => {
    setSelectedCampIds((current) =>
      checked ? (current.includes(campId) ? current : [...current, campId]) : current.filter((id) => id !== campId),
    );
  };

  const canSubmit =
    name.trim().length > 0 &&
    urlValidation.ok &&
    events.length > 0 &&
    campSelectionValid &&
    fullAllowed &&
    !replaceNeedsAtLeastOne &&
    headersValidation.ok &&
    (!requiresExternalTransferAck || acknowledgeExternalTransfer);

  const buildCreateBody = (): CreateWebhookBody => ({
    name: name.trim(),
    url: urlValidation.ok ? urlValidation.url : url.trim(),
    enabled: true,
    campIds: canSelectCamps && campScope === 'selected' ? selectedCampIds : null,
    events,
    payloadLevel,
    includeDownloadUrls: effectiveDownloadUrls,
    customHeaders: headersValidation.ok ? [...headersValidation.headers] : [],
    ...(requiresExternalTransferAck ? { acknowledgeExternalTransfer } : {}),
  });

  const buildUpdateBody = (): UpdateWebhookBody => ({
    name: name.trim(),
    url: urlValidation.ok ? urlValidation.url : url.trim(),
    ...(canSelectCamps ? { campIds: campScope === 'selected' ? selectedCampIds : null } : {}),
    events,
    payloadLevel,
    includeDownloadUrls: effectiveDownloadUrls,
    ...(headersMode === 'clear'
      ? { customHeaders: [] }
      : headersMode === 'replace' && headersValidation.ok
        ? { customHeaders: [...headersValidation.headers] }
        : {}),
    ...(requiresExternalTransferAck ? { acknowledgeExternalTransfer } : {}),
  });

  return {
    isEditing,
    name,
    setName,
    url,
    setUrl,
    setUrlTouched,
    urlErrorCode,
    campScope,
    setCampScope,
    selectedCampIds,
    toggleCamp,
    campSelectionValid,
    events,
    setEvents,
    payloadLevel,
    handlePayloadLevelChange,
    editingFullWithoutHealth,
    includeDownloadUrls: effectiveDownloadUrls,
    handleIncludeDownloadUrlsChange,
    headersMode,
    handleHeadersModeChange,
    headers,
    addHeaderRow,
    updateHeaderRow,
    removeHeaderRow,
    replaceNeedsAtLeastOne,
    headersError,
    requiresExternalTransferAck,
    acknowledgeExternalTransfer,
    setAcknowledgeExternalTransfer,
    canSubmit,
    buildCreateBody,
    buildUpdateBody,
  };
}
