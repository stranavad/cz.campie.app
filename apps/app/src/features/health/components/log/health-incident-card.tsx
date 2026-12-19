import {
  BanIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  EyeIcon,
  EyeOffIcon,
  HeartPulseIcon,
  MailCheckIcon,
  PencilIcon,
  StethoscopeIcon,
} from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { HealthIncidentEntry } from '@repo/schema/health';
import { czechDateTime } from '@repo/schema/shared';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { HealthIncidentRevisions } from '@/features/health/components/log/health-incident-revisions';
import { formatHealthLogActor } from '@/features/health/helpers/health-log.helper';

interface HealthIncidentCardProps {
  organisationId: string;
  entry: HealthIncidentEntry;
  canWrite: boolean;
  onCorrect: (entry: HealthIncidentEntry) => void;
  onCancel: (entry: HealthIncidentEntry) => void;
  onOpenHealthRecord?: () => void;
}

// One Health incident row in the Camp health log timeline. Soft-cancelled incidents render as collapsed
// muted rows when "Zobrazit stornované" is enabled.
export function HealthIncidentCard({
  organisationId,
  entry,
  canWrite,
  onCorrect,
  onCancel,
  onOpenHealthRecord,
}: HealthIncidentCardProps) {
  const { t } = useTranslation('health');
  const [cancelledExpanded, setCancelledExpanded] = useState(false);

  const isCancelled = entry.cancelledAt !== null;

  if (isCancelled) {
    const cancelledByName = formatHealthLogActor(entry.cancelledBy);

    return (
      <div className="rounded-2xl border border-border-subtle bg-muted/50 px-4 py-3 text-sm text-muted-foreground">
        <button
          type="button"
          aria-expanded={cancelledExpanded}
          onClick={() => setCancelledExpanded((prev) => !prev)}
          className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 text-left"
        >
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <Badge variant="neutral">{t('log.cancelledBadge')}</Badge>
            <span className="font-semibold text-foreground line-through">
              {entry.participantLastName} {entry.participantFirstName}
            </span>
            {entry.oddil === null ? null : (
              <span className="text-xs">{t('oddilTag', { oddil: entry.oddil.name })}</span>
            )}
            <span className="text-xs">{czechDateTime(entry.occurredAt)}</span>
          </div>
          {cancelledExpanded ? (
            <ChevronUpIcon aria-hidden="true" className="size-4 shrink-0" />
          ) : (
            <ChevronDownIcon aria-hidden="true" className="size-4 shrink-0" />
          )}
        </button>

        {cancelledExpanded ? (
          <div className="mt-2 flex flex-col gap-2 border-t border-border-subtle pt-2.5 text-xs">
            <p>
              {t('log.revisions.fieldLine', {
                label: t('log.cancelReasonLabel'),
                value: entry.cancelReason ?? t('emergency.notProvided'),
              })}
            </p>
            {entry.cancelledAt === null ? null : (
              <p>
                {cancelledByName === null
                  ? t('log.cancelledAt', { date: czechDateTime(entry.cancelledAt) })
                  : t('log.cancelledByAt', { author: cancelledByName, date: czechDateTime(entry.cancelledAt) })}
              </p>
            )}
            <p className="whitespace-pre-wrap">
              {t('log.revisions.fieldLine', { label: t('log.fields.description'), value: entry.description })}
            </p>
            <p className="whitespace-pre-wrap">
              {t('log.revisions.fieldLine', { label: t('log.fields.procedure'), value: entry.procedure })}
            </p>
            <p>{t('log.revisions.fieldLine', { label: t('log.fields.signature'), value: entry.signature })}</p>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <Card className="gap-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <StethoscopeIcon aria-hidden="true" className="size-4 shrink-0 text-brand-text" />
            <h3 className="text-base font-bold break-words">
              {onOpenHealthRecord === undefined ? (
                `${entry.participantLastName} ${entry.participantFirstName}`
              ) : (
                <button
                  type="button"
                  onClick={onOpenHealthRecord}
                  className="cursor-pointer text-left underline-offset-4 hover:text-brand-text hover:underline"
                >
                  {entry.participantLastName} {entry.participantFirstName}
                </button>
              )}
            </h3>
            {entry.oddil === null ? null : <Badge variant="neutral">{entry.oddil.name}</Badge>}
          </div>
          <span className="text-xs text-muted-foreground">
            {t('log.incidentMeta', { date: czechDateTime(entry.occurredAt), signature: entry.signature })}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {entry.visibleToGuardians ? (
            <Badge variant="success">
              <EyeIcon aria-hidden="true" className="size-3" />
              {t('log.badges.sharedWithGuardians')}
            </Badge>
          ) : (
            <Badge variant="neutral">
              <EyeOffIcon aria-hidden="true" className="size-3" />
              {t('log.badges.internalOnly')}
            </Badge>
          )}
          {entry.notifiedGuardiansAt === null ? null : (
            <Badge variant="neutral">
              <MailCheckIcon aria-hidden="true" className="size-3" />
              {t('log.badges.emailSent')}
            </Badge>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-2 text-sm">
        <div>
          <span className="text-xs font-semibold text-muted-foreground">{t('log.fields.description')}</span>
          <p className="mt-0.5 whitespace-pre-wrap">{entry.description}</p>
        </div>
        <div>
          <span className="text-xs font-semibold text-muted-foreground">{t('log.fields.procedure')}</span>
          <p className="mt-0.5 whitespace-pre-wrap">{entry.procedure}</p>
        </div>
      </div>

      {entry.visibleToGuardians && entry.guardianDescription !== null ? (
        <div className="rounded-2xl border border-border-subtle bg-muted/40 p-3 text-sm">
          <span className="text-xs font-semibold text-muted-foreground">{t('log.fields.guardianDescription')}</span>
          <p className="mt-1 whitespace-pre-wrap">{entry.guardianDescription}</p>
        </div>
      ) : null}

      <HealthIncidentRevisions
        organisationId={organisationId}
        incidentId={entry.id}
        revisionCount={entry.revisionCount}
      />

      {canWrite || onOpenHealthRecord !== undefined ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-border-subtle pt-3">
          {canWrite ? (
            <>
              <Button type="button" variant="outline" size="sm" onClick={() => onCorrect(entry)}>
                <PencilIcon aria-hidden="true" className="size-3.5" />
                {t('log.actions.correct')}
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => onCancel(entry)}>
                <BanIcon aria-hidden="true" className="size-3.5" />
                {t('log.actions.cancel')}
              </Button>
            </>
          ) : null}
          {onOpenHealthRecord !== undefined ? (
            <Button type="button" variant="ghost" size="sm" onClick={onOpenHealthRecord}>
              <HeartPulseIcon aria-hidden="true" className="size-3.5" />
              {t('log.actions.openHealthRecord')}
            </Button>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}
