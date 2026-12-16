import { ChevronDownIcon, ChevronUpIcon, HistoryIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { czechDateTime } from '@repo/schema/shared';

import { Alert } from '@/components/ui/alert';
import { Skeleton } from '@/components/ui/skeleton';
import { useHealthIncidentRevisionsQuery } from '@/features/health/api/health.queries';
import { formatHealthLogActor } from '@/features/health/helpers/health-log.helper';

interface HealthIncidentRevisionsProps {
  organisationId: string;
  incidentId: string;
  revisionCount: number;
}

// Quiet expandable revision history disclosure on edited Health incidents. Fetches encrypted revisions
// lazily on expand (triggering the Participant-scoped health_log.view audit entry only when read).
export function HealthIncidentRevisions({ organisationId, incidentId, revisionCount }: HealthIncidentRevisionsProps) {
  const { t } = useTranslation('health');
  const [open, setOpen] = useState(false);

  const revisionsQuery = useHealthIncidentRevisionsQuery(organisationId, incidentId, open);

  if (revisionCount <= 1) {
    return null;
  }

  const priorRevisions = (revisionsQuery.data ?? []).filter((rev) => rev.revisionNumber < revisionCount);

  return (
    <div className="flex flex-col gap-2 border-t border-border-subtle pt-2.5">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 self-start rounded-full px-2.5 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <HistoryIcon aria-hidden="true" className="size-3.5" />
        <span>{open ? t('log.revisions.hide') : t('log.revisions.toggle')}</span>
        {open ? (
          <ChevronUpIcon aria-hidden="true" className="size-3.5" />
        ) : (
          <ChevronDownIcon aria-hidden="true" className="size-3.5" />
        )}
      </button>

      {open ? (
        revisionsQuery.isPending ? (
          <Skeleton className="h-20 w-full rounded-xl" />
        ) : revisionsQuery.isError ? (
          <Alert variant="danger" role="alert">
            {t('log.revisions.error')}
          </Alert>
        ) : priorRevisions.length === 0 ? null : (
          <ol className="flex flex-col gap-2">
            {priorRevisions.map((revision) => {
              const author = formatHealthLogActor(revision.createdBy);

              return (
                <li
                  key={revision.id}
                  className="flex flex-col gap-1.5 rounded-2xl border border-border-subtle bg-muted/40 p-3 text-xs text-muted-foreground"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-foreground">
                    <span>{t('log.revisions.versionLabel', { number: revision.revisionNumber })}</span>
                    <span className="font-normal text-muted-foreground">
                      {author === null
                        ? t('log.revisions.savedAt', { date: czechDateTime(revision.createdAt) })
                        : t('log.revisions.savedByAt', { author, date: czechDateTime(revision.createdAt) })}
                    </span>
                  </div>
                  <p>
                    {t('log.revisions.fieldLine', {
                      label: t('log.fields.occurredAt'),
                      value: czechDateTime(revision.occurredAt),
                    })}
                  </p>
                  <p className="whitespace-pre-wrap">
                    {t('log.revisions.fieldLine', { label: t('log.fields.description'), value: revision.description })}
                  </p>
                  <p className="whitespace-pre-wrap">
                    {t('log.revisions.fieldLine', { label: t('log.fields.procedure'), value: revision.procedure })}
                  </p>
                  <p>{t('log.revisions.fieldLine', { label: t('log.fields.signature'), value: revision.signature })}</p>
                  {revision.guardianDescription === null ? null : (
                    <p className="whitespace-pre-wrap">
                      {t('log.revisions.fieldLine', {
                        label: t('log.fields.guardianDescription'),
                        value: revision.guardianDescription,
                      })}
                    </p>
                  )}
                </li>
              );
            })}
          </ol>
        )
      ) : null}
    </div>
  );
}
