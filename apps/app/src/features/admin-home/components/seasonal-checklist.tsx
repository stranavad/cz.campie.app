import { Link } from '@tanstack/react-router';
import { ChevronDownIcon, ChevronUpIcon, XIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { StepProgress } from '@/components/step-progress';
import { Alert } from '@/components/ui/alert';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { SeasonalChecklistRow } from '@/features/admin-home/components/seasonal-checklist-row';
import { useSeasonalChecklist } from '@/features/admin-home/components/use-seasonal-checklist.hook';

interface SeasonalChecklistProps {
  organisationId: string;
  isOwner: boolean;
  canWriteCamps: boolean;
}

// Calm post-launch seasonal checklist ("Co ještě připravit před létem") shown on Přehled once Wave 1 is
// finished; collapsible and dismissible per Organisation and Camp.
export function SeasonalChecklist({ organisationId, isOwner, canWriteCamps }: SeasonalChecklistProps) {
  const { t } = useTranslation('adminHome');
  const checklist = useSeasonalChecklist(organisationId, canWriteCamps);

  if (checklist === null) {
    return null;
  }

  return (
    <Card className="gap-0 p-2 sm:p-2">
      <div className="flex flex-col gap-3 px-4 pt-3.5 pb-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-col gap-0.5">
            <CardTitle>{t('seasonal.title')}</CardTitle>
            <p className="text-sm text-muted-foreground">{t('seasonal.intro')}</p>
          </div>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-expanded={!checklist.isCollapsed}
              onClick={checklist.toggleCollapsed}
            >
              {checklist.isCollapsed ? <ChevronDownIcon aria-hidden="true" /> : <ChevronUpIcon aria-hidden="true" />}
              {t(checklist.isCollapsed ? 'seasonal.expand' : 'seasonal.collapse')}
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={checklist.dismiss}>
              <XIcon aria-hidden="true" />
              {t('seasonal.dismiss')}
            </Button>
          </div>
        </div>
        <StepProgress
          current={checklist.doneCount}
          total={checklist.totalCount}
          label={t('setup.progress', { done: checklist.doneCount, total: checklist.totalCount })}
        />
      </div>
      {checklist.isCollapsed ? null : (
        <>
          {checklist.enableFailed ? (
            <div className="px-4 pb-2">
              <Alert variant="danger" role="alert">
                {t('seasonal.enableFailed')}
              </Alert>
            </div>
          ) : null}
          <ol className="divide-y divide-border-subtle">
            <SeasonalChecklistRow
              title={t('seasonal.consents.title')}
              detail={t('seasonal.consents.detail')}
              done={checklist.seasonal.consents}
              actions={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!checklist.isConsentsReady || checklist.enablingModule !== null}
                  onClick={checklist.openConsents}
                >
                  {t(
                    checklist.enablingModule === 'consents'
                      ? 'seasonal.enabling'
                      : checklist.seasonal.consents || !canWriteCamps
                        ? 'seasonal.open'
                        : 'seasonal.consents.action',
                  )}
                </Button>
              }
            />
            <SeasonalChecklistRow
              title={t('seasonal.documents.title')}
              detail={t('seasonal.documents.detail')}
              done={checklist.seasonal.documents}
              actions={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!checklist.isDocumentsReady || checklist.enablingModule !== null}
                  onClick={checklist.openDocuments}
                >
                  {t(
                    checklist.enablingModule === 'documents'
                      ? 'seasonal.enabling'
                      : checklist.seasonal.documents || !canWriteCamps
                        ? 'seasonal.open'
                        : 'seasonal.documents.action',
                  )}
                </Button>
              }
            />
            <SeasonalChecklistRow
              title={t('seasonal.members.title')}
              detail={t(isOwner ? 'seasonal.members.detail' : 'seasonal.members.detailNonOwner')}
              done={checklist.seasonal.members}
              actions={
                <>
                  {isOwner ? (
                    <Link to="/platform/uzivatele" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
                      {t('seasonal.members.inviteAction')}
                    </Link>
                  ) : null}
                  <Link
                    to="/platform/tabory"
                    search={{ tabor: checklist.campId, sekce: 'zaklad' }}
                    className={buttonVariants({ variant: 'outline', size: 'sm' })}
                  >
                    {t('seasonal.members.modulesAction')}
                  </Link>
                </>
              }
            />
          </ol>
        </>
      )}
    </Card>
  );
}
