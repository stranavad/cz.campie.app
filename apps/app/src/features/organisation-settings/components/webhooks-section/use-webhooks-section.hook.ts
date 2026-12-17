import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type {
  CreateWebhookBody,
  TestWebhookResponse,
  UpdateWebhookBody,
  Webhook,
  WebhookWithSecret,
} from '@repo/schema/organisations';
import { MAX_WEBHOOKS_PER_ORGANISATION, type WebhookEventType } from '@repo/schema/webhooks';

import { useCampsQuery } from '@/core/camp-list';
import {
  useWebhookMutations,
  useWebhooksQuery,
} from '@/features/organisation-settings/api/organisation-settings.queries';
import { HttpError } from '@/lib/api';

interface UseWebhooksSectionOptions {
  organisationId: string;
  canReadCamps: boolean;
}

export function useWebhooksSection({ organisationId, canReadCamps }: UseWebhooksSectionOptions) {
  const { t } = useTranslation('webhooks');
  const webhooksQuery = useWebhooksQuery(organisationId);
  const campsQuery = useCampsQuery(organisationId, canReadCamps);
  const mutations = useWebhookMutations(organisationId);

  const [editorState, setEditorState] = useState<{ open: boolean; webhook: Webhook | null }>({
    open: false,
    webhook: null,
  });
  const [secretReveal, setSecretReveal] = useState<{
    readonly mode: 'created' | 'rotated';
    readonly result: WebhookWithSecret;
  } | null>(null);
  const [testingWebhook, setTestingWebhook] = useState<Webhook | null>(null);
  const [testOutcome, setTestOutcome] = useState<{
    readonly webhookId: string;
    readonly result: TestWebhookResponse;
  } | null>(null);
  const [deliveriesWebhook, setDeliveriesWebhook] = useState<Webhook | null>(null);
  const [redeliveringId, setRedeliveringId] = useState<string | null>(null);
  const [redeliverSuccessFor, setRedeliverSuccessFor] = useState<string | null>(null);
  const [previewWebhook, setPreviewWebhook] = useState<Webhook | null>(null);
  const [rotatingWebhook, setRotatingWebhook] = useState<Webhook | null>(null);
  const [deletingWebhook, setDeletingWebhook] = useState<Webhook | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [revokingPrevId, setRevokingPrevId] = useState<string | null>(null);

  const webhooks = webhooksQuery.data ?? [];
  const camps = campsQuery.data ?? [];
  const campNames = new Map(camps.map((camp) => [camp.id, camp.name]));

  const toggleError = (() => {
    if (!mutations.toggle.isError) {
      return null;
    }

    if (mutations.toggle.error instanceof HttpError && mutations.toggle.error.code === 'health_permission_required') {
      return t('actions.toggleErrorHealthRequired');
    }

    return t('actions.toggleError');
  })();

  const revokePreviousError = (() => {
    if (!mutations.revokePreviousSecret.isError) {
      return null;
    }

    if (mutations.revokePreviousSecret.error instanceof HttpError) {
      if (mutations.revokePreviousSecret.error.code === 'health_permission_required') {
        return t('rotationBanner.revokeErrorHealthRequired');
      }

      if (mutations.revokePreviousSecret.error.code === 'webhook_previous_secret_absent') {
        return t('rotationBanner.revokeErrorAbsent');
      }
    }

    return t('rotationBanner.revokeError');
  })();

  const openCreate = () => {
    mutations.create.reset();
    mutations.update.reset();
    setEditorState({ open: true, webhook: null });
  };

  const openEdit = (webhook: Webhook) => {
    mutations.create.reset();
    mutations.update.reset();
    setEditorState({ open: true, webhook });
  };

  const handleEditorOpenChange = (open: boolean) => {
    if (!open) {
      mutations.create.reset();
      mutations.update.reset();
      setEditorState({ open: false, webhook: null });

      return;
    }

    setEditorState((current) => ({ ...current, open: true }));
  };

  const handleCreate = (body: CreateWebhookBody) => {
    mutations.create.mutate(body, {
      onSuccess: (created) => {
        setEditorState({ open: false, webhook: null });
        setSecretReveal({ mode: 'created', result: created });
      },
    });
  };

  const handleUpdate = (webhookId: string, body: UpdateWebhookBody) => {
    mutations.update.mutate(
      { webhookId, body },
      {
        onSuccess: () => {
          setEditorState({ open: false, webhook: null });
        },
      },
    );
  };

  const handleToggleEnabled = (webhook: Webhook, enabled: boolean) => {
    mutations.toggle.reset();
    setTogglingId(webhook.id);
    mutations.toggle.mutate({ webhookId: webhook.id, enabled }, { onSettled: () => setTogglingId(null) });
  };

  const handleRevokePreviousSecret = (webhookId: string) => {
    mutations.revokePreviousSecret.reset();
    setRevokingPrevId(webhookId);
    mutations.revokePreviousSecret.mutate(webhookId, { onSettled: () => setRevokingPrevId(null) });
  };

  const openRotate = (webhook: Webhook) => {
    mutations.rotateSecret.reset();
    setRotatingWebhook(webhook);
  };

  const handleRotateConfirm = (webhookId: string) => {
    mutations.rotateSecret.mutate(webhookId, {
      onSuccess: (rotated) => {
        setRotatingWebhook(null);
        setSecretReveal({ mode: 'rotated', result: rotated });
      },
    });
  };

  const openDelete = (webhook: Webhook) => {
    mutations.remove.reset();
    setDeletingWebhook(webhook);
  };

  const handleDeleteConfirm = (webhookId: string) => {
    mutations.remove.mutate(webhookId, {
      onSuccess: () => setDeletingWebhook(null),
    });
  };

  const openTest = (webhook: Webhook) => {
    mutations.test.reset();
    setTestOutcome(null);
    setTestingWebhook(webhook);
  };

  const handleSendTest = (webhookId: string, eventType: WebhookEventType) => {
    setTestOutcome(null);
    mutations.test.mutate(
      { webhookId, body: { eventType } },
      {
        onSuccess: (result) => {
          setTestOutcome({ webhookId, result });
        },
      },
    );
  };

  const openDeliveries = (webhook: Webhook) => {
    mutations.redeliver.reset();
    setRedeliverSuccessFor(null);
    setRedeliveringId(null);
    setDeliveriesWebhook(webhook);
  };

  const resetDeliveriesNotice = () => {
    mutations.redeliver.reset();
    setRedeliverSuccessFor(null);
  };

  const handleRedeliver = (webhookId: string, deliveryId: string) => {
    setRedeliverSuccessFor(null);
    setRedeliveringId(deliveryId);
    mutations.redeliver.mutate(
      { webhookId, deliveryId },
      {
        onSuccess: () => setRedeliverSuccessFor(webhookId),
        onSettled: () => setRedeliveringId(null),
      },
    );
  };

  return {
    webhooks,
    hasLoaded: webhooksQuery.data !== undefined,
    isLoading: webhooksQuery.isLoading,
    isError: webhooksQuery.isError,
    quotaReached: webhooks.length >= MAX_WEBHOOKS_PER_ORGANISATION,
    camps,
    campNames,
    toggleError,
    revokePreviousError,
    togglingId: mutations.toggle.isPending ? togglingId : null,
    revokingPrevId: mutations.revokePreviousSecret.isPending ? revokingPrevId : null,
    editorState,
    editorSubmitting: mutations.create.isPending || mutations.update.isPending,
    editorError: editorState.webhook === null ? mutations.create.error : mutations.update.error,
    openCreate,
    openEdit,
    handleEditorOpenChange,
    handleCreate,
    handleUpdate,
    handleToggleEnabled,
    handleRevokePreviousSecret,
    secretReveal,
    closeSecretReveal: () => setSecretReveal(null),
    rotatingWebhook,
    isRotating: mutations.rotateSecret.isPending,
    rotateError: mutations.rotateSecret.error,
    openRotate,
    closeRotate: () => setRotatingWebhook(null),
    handleRotateConfirm,
    deletingWebhook,
    isDeleting: mutations.remove.isPending,
    deleteError: mutations.remove.error,
    openDelete,
    closeDelete: () => setDeletingWebhook(null),
    handleDeleteConfirm,
    previewWebhook,
    openPreview: setPreviewWebhook,
    closePreview: () => setPreviewWebhook(null),
    testingWebhook,
    isTesting: mutations.test.isPending,
    testResult: testingWebhook !== null && testOutcome?.webhookId === testingWebhook.id ? testOutcome.result : null,
    testError:
      testingWebhook !== null && mutations.test.variables?.webhookId === testingWebhook.id
        ? mutations.test.error
        : null,
    openTest,
    closeTest: () => setTestingWebhook(null),
    handleSendTest,
    deliveriesWebhook,
    isRedelivering: mutations.redeliver.isPending,
    redeliveringId,
    redeliverError:
      deliveriesWebhook !== null && mutations.redeliver.variables?.webhookId === deliveriesWebhook.id
        ? mutations.redeliver.error
        : null,
    redeliverSuccess: deliveriesWebhook !== null && redeliverSuccessFor === deliveriesWebhook.id,
    openDeliveries,
    closeDeliveries: () => setDeliveriesWebhook(null),
    resetDeliveriesNotice,
    handleRedeliver,
  };
}
