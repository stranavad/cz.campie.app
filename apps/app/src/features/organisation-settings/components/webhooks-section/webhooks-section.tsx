import { InfoIcon, PlusIcon, WebhookIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { OrganisationStatus } from '@repo/schema/organisations';
import { MAX_WEBHOOKS_PER_ORGANISATION } from '@repo/schema/webhooks';

import { EmptyState } from '@/components/empty-state';
import { SettingsSection } from '@/components/settings-section';
import { Alert, AlertContent, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useWebhooksSection } from '@/features/organisation-settings/components/webhooks-section/use-webhooks-section.hook';
import { WebhookCard } from '@/features/organisation-settings/components/webhooks-section/webhook-card';
import { WebhookDeleteDialog } from '@/features/organisation-settings/components/webhooks-section/webhook-delete-dialog';
import { WebhookDeliveriesSheet } from '@/features/organisation-settings/components/webhooks-section/webhook-deliveries-sheet';
import { WebhookEditorDialog } from '@/features/organisation-settings/components/webhooks-section/webhook-editor-dialog';
import { WebhookPreviewDialog } from '@/features/organisation-settings/components/webhooks-section/webhook-preview-dialog';
import { WebhookRotateDialog } from '@/features/organisation-settings/components/webhooks-section/webhook-rotate-dialog';
import { WebhookSecretDialog } from '@/features/organisation-settings/components/webhooks-section/webhook-secret-dialog';
import { WebhookTestDialog } from '@/features/organisation-settings/components/webhooks-section/webhook-test-dialog';

interface WebhooksSectionProps {
  organisationId: string;
  organisationStatus: OrganisationStatus;
  canWrite: boolean;
  canUseFull: boolean;
  canReadCamps: boolean;
  canOpenAuditLog: boolean;
}

// Organisation-scoped outbound Webhooks management section: shared between Owner settings and the
// dedicated Support access route (/platform/webhooky).
export function WebhooksSection({
  organisationId,
  organisationStatus,
  canWrite,
  canUseFull,
  canReadCamps,
  canOpenAuditLog,
}: WebhooksSectionProps) {
  const { t } = useTranslation('webhooks');
  const section = useWebhooksSection({ organisationId, canReadCamps });

  return (
    <SettingsSection
      title={t('title')}
      description={t('intro')}
      badge={
        section.hasLoaded ? (
          <Badge variant="neutral">
            {t('quota', { count: section.webhooks.length, max: MAX_WEBHOOKS_PER_ORGANISATION })}
          </Badge>
        ) : undefined
      }
    >
      {organisationStatus !== 'approved' ? (
        <Alert variant="warning">
          <InfoIcon aria-hidden="true" />
          <AlertContent>
            <AlertTitle>
              {t(
                organisationStatus === 'pending'
                  ? 'notApprovedBanner.pendingTitle'
                  : 'notApprovedBanner.suspendedTitle',
              )}
            </AlertTitle>
            <p className="text-sm">
              {t(
                organisationStatus === 'pending' ? 'notApprovedBanner.pendingBody' : 'notApprovedBanner.suspendedBody',
              )}
            </p>
          </AlertContent>
        </Alert>
      ) : null}

      {!canWrite ? <Alert variant="info">{t('readOnlyNotice')}</Alert> : null}

      {section.revokePreviousError === null ? null : (
        <Alert variant="danger" role="alert">
          {section.revokePreviousError}
        </Alert>
      )}

      {section.toggleError === null ? null : (
        <Alert variant="danger" role="alert">
          {section.toggleError}
        </Alert>
      )}

      {section.isLoading ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-32 rounded-2xl" />
          <Skeleton className="h-32 rounded-2xl" />
        </div>
      ) : null}

      {section.isError ? (
        <Alert variant="danger" role="alert">
          {t('loadError')}
        </Alert>
      ) : null}

      {section.hasLoaded && section.webhooks.length === 0 ? (
        <EmptyState
          icon={<WebhookIcon />}
          title={t('emptyTitle')}
          description={t('emptyDescription')}
          action={
            canWrite ? (
              <Button type="button" onClick={section.openCreate}>
                <PlusIcon aria-hidden="true" className="size-4" />
                {t('add')}
              </Button>
            ) : undefined
          }
        />
      ) : null}

      {section.webhooks.length > 0 ? (
        <ul className="flex flex-col gap-3">
          {section.webhooks.map((webhook) => (
            <WebhookCard
              key={webhook.id}
              webhook={webhook}
              campNames={section.campNames}
              canWrite={canWrite}
              canUseFull={canUseFull}
              isToggling={section.togglingId === webhook.id}
              isRevokingPrevious={section.revokingPrevId === webhook.id}
              onToggleEnabled={section.handleToggleEnabled}
              onRevokePreviousSecret={section.handleRevokePreviousSecret}
              onTest={section.openTest}
              onDeliveries={section.openDeliveries}
              onPreview={section.openPreview}
              onEdit={section.openEdit}
              onRotateSecret={section.openRotate}
              onDelete={section.openDelete}
            />
          ))}
        </ul>
      ) : null}

      {canWrite && section.webhooks.length > 0 ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" disabled={section.quotaReached} onClick={section.openCreate}>
            <PlusIcon aria-hidden="true" className="size-4" />
            {t('add')}
          </Button>
          {section.quotaReached ? (
            <span className="text-xs text-muted-foreground">
              {t('quotaReached', { max: MAX_WEBHOOKS_PER_ORGANISATION })}
            </span>
          ) : null}
        </div>
      ) : null}

      <WebhookEditorDialog
        open={section.editorState.open}
        webhook={section.editorState.webhook}
        camps={section.camps}
        canReadCamps={canReadCamps}
        canUseFull={canUseFull}
        isSubmitting={section.editorSubmitting}
        error={section.editorError}
        onOpenChange={section.handleEditorOpenChange}
        onCreate={section.handleCreate}
        onUpdate={section.handleUpdate}
      />

      <WebhookSecretDialog reveal={section.secretReveal} onClose={section.closeSecretReveal} />

      <WebhookRotateDialog
        webhook={section.rotatingWebhook}
        isRotating={section.isRotating}
        error={section.rotateError}
        onClose={section.closeRotate}
        onConfirm={section.handleRotateConfirm}
      />

      <WebhookDeleteDialog
        webhook={section.deletingWebhook}
        isDeleting={section.isDeleting}
        error={section.deleteError}
        onClose={section.closeDelete}
        onConfirm={section.handleDeleteConfirm}
      />

      <WebhookPreviewDialog webhook={section.previewWebhook} onClose={section.closePreview} />

      <WebhookTestDialog
        webhook={section.testingWebhook}
        isSending={section.isTesting}
        result={section.testResult}
        error={section.testError}
        onClose={section.closeTest}
        onSend={section.handleSendTest}
      />

      <WebhookDeliveriesSheet
        organisationId={organisationId}
        webhook={section.deliveriesWebhook}
        canWrite={canWrite}
        canUseFull={canUseFull}
        canOpenAuditLog={canOpenAuditLog}
        isRedelivering={section.isRedelivering}
        redeliveringId={section.redeliveringId}
        redeliverError={section.redeliverError}
        redeliverSuccess={section.redeliverSuccess}
        onResetNotice={section.resetDeliveriesNotice}
        onClose={section.closeDeliveries}
        onRedeliver={section.handleRedeliver}
      />
    </SettingsSection>
  );
}
