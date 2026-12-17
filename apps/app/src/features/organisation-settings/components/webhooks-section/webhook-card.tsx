import {
  AlertTriangleIcon,
  Code2Icon,
  HistoryIcon,
  KeyRoundIcon,
  Link2Icon,
  PencilIcon,
  SendIcon,
  ShieldAlertIcon,
  Trash2Icon,
  WebhookIcon,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { Webhook } from '@repo/schema/organisations';
import { czechDateTime } from '@repo/schema/shared';

import { Alert, AlertContent, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { deliveryStatusBadgeVariant } from '@/features/organisation-settings/components/webhooks-section/webhook-delivery-status.helper';

interface WebhookCardProps {
  webhook: Webhook;
  campNames: ReadonlyMap<string, string>;
  canWrite: boolean;
  canUseFull: boolean;
  isToggling: boolean;
  isRevokingPrevious: boolean;
  onToggleEnabled: (webhook: Webhook, enabled: boolean) => void;
  onRevokePreviousSecret: (webhookId: string) => void;
  onTest: (webhook: Webhook) => void;
  onDeliveries: (webhook: Webhook) => void;
  onPreview: (webhook: Webhook) => void;
  onEdit: (webhook: Webhook) => void;
  onRotateSecret: (webhook: Webhook) => void;
  onDelete: (webhook: Webhook) => void;
}

export function WebhookCard({
  webhook,
  campNames,
  canWrite,
  canUseFull,
  isToggling,
  isRevokingPrevious,
  onToggleEnabled,
  onRevokePreviousSecret,
  onTest,
  onDeliveries,
  onPreview,
  onEdit,
  onRotateSecret,
  onDelete,
}: WebhookCardProps) {
  const { t } = useTranslation('webhooks');
  const isAutoPaused = !webhook.enabled && webhook.autoPausedAt !== null;
  // Support without 'health' may still pause an active 'full' webhook or delete/test it,
  // but backend rejects re-enabling, secret rotation, and revoking previous secret on 'full' webhooks.
  const fullLocked = webhook.payloadLevel === 'full' && !canUseFull;
  const toggleDisabled = isToggling || (!webhook.enabled && fullLocked);
  const fullTooltip = fullLocked ? t('actions.fullHealthTooltip') : undefined;

  const campScopeLabel = (() => {
    if (webhook.campIds === null) {
      return t('scopeAllCamps');
    }

    const resolved = webhook.campIds
      .map((id) => campNames.get(id))
      .filter((name): name is string => name !== undefined);

    if (resolved.length === webhook.campIds.length && resolved.length > 0) {
      return resolved.join(', ');
    }

    return t('scopeSelectedCount', { count: webhook.campIds.length });
  })();

  return (
    <li className="flex flex-col gap-3.5 rounded-2xl border border-border bg-muted/30 p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <WebhookIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
            <span className="font-semibold text-foreground">{webhook.name}</span>
            <Badge variant={webhook.enabled ? 'success' : isAutoPaused ? 'warning' : 'neutral'} dot>
              {t(webhook.enabled ? 'status.active' : isAutoPaused ? 'status.autoPaused' : 'status.paused')}
            </Badge>
            <Badge
              variant={
                webhook.payloadLevel === 'full'
                  ? 'warning'
                  : webhook.payloadLevel === 'standard'
                    ? 'outline'
                    : 'neutral'
              }
            >
              {webhook.payloadLevel === 'full' ? <ShieldAlertIcon aria-hidden="true" className="size-3.5" /> : null}
              {t(`payloadLevels.${webhook.payloadLevel}`)}
            </Badge>
            {webhook.includeDownloadUrls ? (
              <Badge variant="warning">
                <Link2Icon aria-hidden="true" className="size-3.5" />
                {t('downloadUrlsBadge')}
              </Badge>
            ) : null}
          </div>

          <code className="font-mono text-xs break-all text-muted-foreground">{webhook.url}</code>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span>{campScopeLabel}</span>
            <span>{t('eventsCount', { count: webhook.events.length })}</span>
            {webhook.customHeaderNames.length > 0 ? (
              <span>{t('customHeadersCount', { count: webhook.customHeaderNames.length })}</span>
            ) : null}
            <code className="font-mono">{t('secretPrefix', { prefix: webhook.secretPrefix })}</code>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            {webhook.lastDelivery === null ? (
              <span>{t('lastDelivery.none')}</span>
            ) : (
              <>
                <span>{t('lastDelivery.label')}</span>
                <Badge variant={deliveryStatusBadgeVariant(webhook.lastDelivery.status)} dot>
                  {webhook.lastDelivery.httpStatus === null
                    ? t(`deliveryStatuses.${webhook.lastDelivery.status}`)
                    : t('lastDelivery.http', { status: webhook.lastDelivery.httpStatus })}
                </Badge>
                <span>{t(`events.${webhook.lastDelivery.eventType}`)}</span>
                {webhook.lastDelivery.latencyMs === null ? null : (
                  <span className="tabular-nums">
                    {t('lastDelivery.latency', { ms: webhook.lastDelivery.latencyMs })}
                  </span>
                )}
                <span className="tabular-nums">{czechDateTime(webhook.lastDelivery.createdAt)}</span>
              </>
            )}
          </div>
        </div>

        {canWrite ? (
          <label
            title={!webhook.enabled && fullLocked ? fullTooltip : undefined}
            className="flex min-h-11 shrink-0 cursor-pointer items-center gap-2 self-start has-disabled:cursor-not-allowed has-disabled:opacity-60"
          >
            <span className="sr-only">{t('actions.toggleLabel', { name: webhook.name })}</span>
            <input
              type="checkbox"
              role="switch"
              aria-checked={webhook.enabled}
              disabled={toggleDisabled}
              checked={webhook.enabled}
              onChange={(event) => onToggleEnabled(webhook, event.target.checked)}
              className="peer sr-only"
            />
            <span
              aria-hidden="true"
              className="flex h-7 w-12 shrink-0 rounded-full bg-input p-[3px] transition-colors duration-150 peer-checked:bg-primary peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring peer-checked:*:translate-x-5 peer-checked:*:bg-primary-foreground"
            >
              <span className="size-[22px] rounded-full bg-card transition-transform duration-150" />
            </span>
          </label>
        ) : null}
      </div>

      {isAutoPaused && webhook.autoPausedAt !== null ? (
        <Alert variant="warning">
          <AlertTriangleIcon aria-hidden="true" />
          <AlertContent>
            <AlertTitle>{t('autoPausedBanner.title')}</AlertTitle>
            <p className="text-xs leading-relaxed">
              {t('autoPausedBanner.body', {
                at: czechDateTime(webhook.autoPausedAt),
                count: webhook.consecutiveFailures,
              })}
            </p>
            {canWrite ? (
              <div className="pt-1">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={isToggling || fullLocked}
                  title={fullTooltip}
                  onClick={() => onToggleEnabled(webhook, true)}
                >
                  {t('autoPausedBanner.reenable')}
                </Button>
              </div>
            ) : null}
          </AlertContent>
        </Alert>
      ) : null}

      {webhook.previousSecretExpiresAt === null ? null : (
        <Alert variant="info">
          <KeyRoundIcon aria-hidden="true" />
          <AlertContent>
            <AlertTitle>{t('rotationBanner.title')}</AlertTitle>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {t('rotationBanner.body', { until: czechDateTime(webhook.previousSecretExpiresAt) })}
            </p>
            {canWrite ? (
              <div className="pt-1">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={isRevokingPrevious || fullLocked}
                  title={fullTooltip}
                  onClick={() => onRevokePreviousSecret(webhook.id)}
                >
                  {t(isRevokingPrevious ? 'rotationBanner.revoking' : 'rotationBanner.revokeNow')}
                </Button>
              </div>
            ) : null}
          </AlertContent>
        </Alert>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t border-border-subtle pt-3">
        {canWrite ? (
          <Button type="button" size="sm" variant="outline" onClick={() => onTest(webhook)}>
            <SendIcon aria-hidden="true" className="size-3.5" />
            {t('actions.test')}
          </Button>
        ) : null}
        <Button type="button" size="sm" variant="outline" onClick={() => onDeliveries(webhook)}>
          <HistoryIcon aria-hidden="true" className="size-3.5" />
          {t('actions.deliveries')}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => onPreview(webhook)}>
          <Code2Icon aria-hidden="true" className="size-3.5" />
          {t('actions.preview')}
        </Button>
        {canWrite ? (
          <>
            <Button type="button" size="sm" variant="outline" onClick={() => onEdit(webhook)}>
              <PencilIcon aria-hidden="true" className="size-3.5" />
              {t('actions.edit')}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={fullLocked}
              title={fullTooltip}
              onClick={() => onRotateSecret(webhook)}
            >
              <KeyRoundIcon aria-hidden="true" className="size-3.5" />
              {t('actions.rotate')}
            </Button>
            <Button type="button" size="sm" variant="destructive" onClick={() => onDelete(webhook)}>
              <Trash2Icon aria-hidden="true" className="size-3.5" />
              {t('actions.delete')}
            </Button>
          </>
        ) : null}
      </div>
    </li>
  );
}
