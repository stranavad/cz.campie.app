import {
  Columns3Icon,
  FileCheck2Icon,
  FileSpreadsheetIcon,
  HeartPulseIcon,
  LockIcon,
  PillIcon,
  PrinterIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { czechDate } from '@repo/schema/shared';

import { EmptyState } from '@/components/empty-state';
import { PageHeader } from '@/components/page-header';
import { Alert } from '@/components/ui/alert';
import { Skeleton } from '@/components/ui/skeleton';
import { LoginRedirect } from '@/core/account';
import { printoutsService } from '@/features/printouts/api/printouts.service';
import { GroupedClinicalPrintoutCard } from '@/features/printouts/components/grouped-clinical-printout-card';
import { HealthLogPrintoutCard } from '@/features/printouts/components/health-log-printout-card';
import { NastupniListinaCard } from '@/features/printouts/components/nastupni-listina-card';
import { PrintoutCard } from '@/features/printouts/components/printout-card';
import { usePrintoutsPage } from '@/features/printouts/components/use-printouts-page.hook';

export function PrintoutsPage() {
  const { t } = useTranslation('printouts');
  const page = usePrintoutsPage();

  if (page.isSignedOut) {
    return <LoginRedirect />;
  }

  if (page.isLoading) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-10 w-48" />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Skeleton className="h-56 rounded-3xl" />
          <Skeleton className="h-56 rounded-3xl" />
        </div>
      </div>
    );
  }

  if (!page.canAccess) {
    return <EmptyState icon={<LockIcon />} title={t('noAccess')} />;
  }

  if (page.turnusId === null) {
    return <EmptyState icon={<PrinterIcon />} title={t('noTurnusy')} description={t('noTurnusyDescription')} />;
  }

  const data = page.printoutsQuery.data;
  const available = new Set(data?.availableKinds ?? []);
  const oddilyEmptyNote = data !== undefined && data.oddilyCount === 0 ? t('oddilyEmptyHint') : undefined;
  const vedouciEmptyNote = data !== undefined && data.vedouciCount === 0 ? t('vedouciEmptyHint') : undefined;
  const turnusId = page.turnusId;

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader
        title={t('title')}
        description={
          page.selectedTurnus === undefined
            ? undefined
            : t('subtitle', {
                camp: page.selectedTurnus.campName,
                turnus: page.selectedTurnus.name,
                start: czechDate(page.selectedTurnus.startDate),
              })
        }
      />

      {page.printoutsQuery.isPending ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Skeleton className="h-56 rounded-3xl" />
          <Skeleton className="h-56 rounded-3xl" />
        </div>
      ) : page.printoutsQuery.isError || data === undefined ? (
        <Alert variant="danger" role="alert">
          {t('loadError')}
        </Alert>
      ) : data.availableKinds.length === 0 ? (
        <EmptyState icon={<PrinterIcon />} title={t('emptyTitle')} description={t('emptyDescription')} />
      ) : (
        <>
          <Alert variant="info">{t('expiryHint')}</Alert>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {available.has('nastupni_listina') ? (
              <NastupniListinaCard
                key={`nastupni-${turnusId}`}
                organisationId={page.organisationId}
                turnusId={turnusId}
                transportEnabled={data.transportEnabled}
                boardingPlaces={data.boardingPlaces}
              />
            ) : null}

            {available.has('nesouhlasy') ? (
              <PrintoutCard
                icon={<ShieldAlertIcon className="size-5" />}
                title={t('cards.nesouhlasy.title')}
                description={t('cards.nesouhlasy.description')}
                formatLabel={t('formats.landscapeA4')}
                organisationId={page.organisationId}
                scopeKey={['printout', page.organisationId, turnusId, 'nesouhlasy']}
                start={() => printoutsService.requestNesouhlasy(page.organisationId, turnusId)}
              />
            ) : null}

            {available.has('oddily_overview') ? (
              <PrintoutCard
                icon={<Columns3Icon className="size-5" />}
                title={t('cards.oddily_overview.title')}
                description={t('cards.oddily_overview.description')}
                formatLabel={t('formats.landscapeA4')}
                organisationId={page.organisationId}
                scopeKey={['printout', page.organisationId, turnusId, 'oddily_overview']}
                start={() => printoutsService.requestOddilyOverview(page.organisationId, turnusId)}
                note={oddilyEmptyNote}
              />
            ) : null}

            {available.has('karta_oddilu') ? (
              <PrintoutCard
                icon={<FileSpreadsheetIcon className="size-5" />}
                title={t('cards.karta_oddilu.title')}
                description={
                  data.kartaOddiluIncludesGuardianPhones
                    ? t('cards.karta_oddilu.descriptionWithPhones')
                    : t('cards.karta_oddilu.descriptionWithoutPhones')
                }
                formatLabel={t('formats.oneSheetPerOddil')}
                organisationId={page.organisationId}
                scopeKey={['printout', page.organisationId, turnusId, 'karta_oddilu']}
                start={() => printoutsService.requestKartaOddilu(page.organisationId, turnusId)}
                note={oddilyEmptyNote}
              />
            ) : null}

            {available.has('health_summary_medic') ? (
              <GroupedClinicalPrintoutCard
                key={`health-medic-${turnusId}`}
                icon={<HeartPulseIcon className="size-5" />}
                kind="health_summary_medic"
                title={t('cards.health_summary_medic.title')}
                description={t('cards.health_summary_medic.description')}
                formatLabel={t('formats.portraitA4')}
                organisationId={page.organisationId}
                turnusId={turnusId}
                oddilyEnabled={data.modules.oddily}
                start={(groupBy) => printoutsService.requestHealthSummaryMedic(page.organisationId, turnusId, groupBy)}
              />
            ) : null}

            {available.has('health_summary_oddily') ? (
              <PrintoutCard
                icon={<ShieldCheckIcon className="size-5" />}
                title={t('cards.health_summary_oddily.title')}
                description={t('cards.health_summary_oddily.description')}
                formatLabel={t('formats.portraitPerOddil')}
                organisationId={page.organisationId}
                scopeKey={['printout', page.organisationId, turnusId, 'health_summary_oddily']}
                start={() => printoutsService.requestHealthSummaryOddily(page.organisationId, turnusId)}
                note={oddilyEmptyNote}
              />
            ) : null}

            {available.has('medication_schedule') ? (
              <GroupedClinicalPrintoutCard
                key={`meds-${turnusId}`}
                icon={<PillIcon className="size-5" />}
                kind="medication_schedule"
                title={t('cards.medication_schedule.title')}
                description={t('cards.medication_schedule.description')}
                formatLabel={t('formats.landscapeA4')}
                organisationId={page.organisationId}
                turnusId={turnusId}
                oddilyEnabled={data.modules.oddily}
                start={(groupBy) => printoutsService.requestMedicationSchedule(page.organisationId, turnusId, groupBy)}
              />
            ) : null}

            {available.has('health_log') ? (
              <HealthLogPrintoutCard
                key={`health-log-${turnusId}`}
                organisationId={page.organisationId}
                turnusId={turnusId}
              />
            ) : null}

            {available.has('bezinfekcnost_vedoucich') ? (
              <PrintoutCard
                icon={<FileCheck2Icon className="size-5" />}
                title={t('cards.bezinfekcnost_vedoucich.title')}
                description={t('cards.bezinfekcnost_vedoucich.description')}
                formatLabel={t('formats.portraitA4')}
                organisationId={page.organisationId}
                scopeKey={['printout', page.organisationId, turnusId, 'bezinfekcnost_vedoucich']}
                start={() => printoutsService.requestBezinfekcnostVedoucich(page.organisationId, turnusId)}
                note={vedouciEmptyNote}
              />
            ) : null}
          </div>
        </>
      )}
    </div>
  );
}
