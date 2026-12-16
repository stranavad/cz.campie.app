import { Link } from '@tanstack/react-router';
import { LockIcon, MailOpenIcon, PrinterIcon, UsersIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { CAMP_LETTER_QUEUES, type AdminCampLetter, type CampLetterQueue } from '@repo/schema/camp-letters';
import { czechDate, czechDateTime } from '@repo/schema/shared';

import { CountPill } from '@/components/count-pill';
import { EmptyState } from '@/components/empty-state';
import { PageHeader } from '@/components/page-header';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { TabNav, tabNavItemClassName } from '@/components/ui/tab-nav';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { LoginRedirect } from '@/core/account';
import { PdfJobButton, pdfJobsService } from '@/core/pdf-jobs';
import { campLettersAdminService } from '@/features/camp-letters/api/camp-letters.service';
import { CampLetterAdminCard } from '@/features/camp-letters/components/camp-letter-admin-card';
import { CampLetterDeclineDialog } from '@/features/camp-letters/components/camp-letter-decline-dialog';
import {
  CampLetterActivePrintBanner,
  CampLetterPrintBar,
} from '@/features/camp-letters/components/camp-letter-print-bar';
import { useCampLettersAdminPage } from '@/features/camp-letters/components/use-camp-letters-admin-page.hook';
import { cn } from '@/lib/utils';

function groupUpcomingByDate(letters: readonly AdminCampLetter[]): { date: string; letters: AdminCampLetter[] }[] {
  const groups = new Map<string, AdminCampLetter[]>();

  for (const letter of letters) {
    const bucket = groups.get(letter.targetDeliveryDate);

    if (bucket === undefined) {
      groups.set(letter.targetDeliveryDate, [letter]);
    } else {
      bucket.push(letter);
    }
  }

  return [...groups.entries()].map(([date, items]) => ({ date, letters: items }));
}

function groupPrintedByBatch(
  letters: readonly AdminCampLetter[],
): { batchId: string; printedAt: string | null; printedByName: string | null; letters: AdminCampLetter[] }[] {
  const groups = new Map<
    string,
    { batchId: string; printedAt: string | null; printedByName: string | null; letters: AdminCampLetter[] }
  >();

  for (const letter of letters) {
    const batchId = letter.printBatchId ?? letter.id;
    const existing = groups.get(batchId);

    if (existing === undefined) {
      groups.set(batchId, {
        batchId,
        printedAt: letter.printedAt,
        printedByName: letter.printedByName,
        letters: [letter],
      });
    } else {
      existing.letters.push(letter);
    }
  }

  return [...groups.values()];
}

export function CampLettersAdminPage() {
  const { t } = useTranslation('campLetters');
  const page = useCampLettersAdminPage();

  if (page.isSignedOut) {
    return <LoginRedirect />;
  }

  if (page.isLoading) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-10 w-52" />
        <Skeleton className="h-32 rounded-3xl" />
        <Skeleton className="h-44 rounded-3xl" />
      </div>
    );
  }

  if (!page.canRead) {
    return <EmptyState icon={<LockIcon />} title={t('noAccess')} />;
  }

  if (page.turnusId === null || page.selectedTurnus === undefined) {
    return <EmptyState icon={<MailOpenIcon />} title={t('noTurnusy')} description={t('noTurnusyDescription')} />;
  }

  const selectedTurnus = page.selectedTurnus;
  const data = page.lettersQuery.data;
  const counts = data?.counts;
  const queueCountOf = (queue: CampLetterQueue): number | undefined => {
    if (counts === undefined) {
      return undefined;
    }

    switch (queue) {
      case 'due_today':
        return counts.dueToday;
      case 'upcoming':
        return counts.upcoming;
      case 'printed':
        return counts.printed;
      case 'declined':
        return counts.declined;
      case 'zero_letters':
        return counts.zeroLetters;
    }
  };

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <PageHeader
        title={t('title')}
        description={t('subtitle', {
          camp: selectedTurnus.campName,
          turnus: selectedTurnus.name,
          start: czechDate(selectedTurnus.startDate),
        })}
        actions={
          page.isModuleEnabled ? (
            <PdfJobButton
              label={t('testSheetButton')}
              scopeKey={['camp-letters-test-sheet', page.organisationId, selectedTurnus.campId]}
              start={() => campLettersAdminService.requestTestSheet(page.organisationId, selectedTurnus.campId)}
              poll={(jobId, signal) => pdfJobsService.getAdminJob(page.organisationId, jobId, signal)}
              variant="outline"
              allowRegenerate
            />
          ) : undefined
        }
      />

      {!page.isModuleEnabled ? (
        <EmptyState
          icon={<MailOpenIcon />}
          title={t('moduleDisabledTitle')}
          description={t('moduleDisabledDescription')}
        />
      ) : (
        <>
          <TabNav aria-label={t('queues.label')}>
            {CAMP_LETTER_QUEUES.map((queueKey) => {
              const count = queueCountOf(queueKey);

              return (
                <button
                  key={queueKey}
                  type="button"
                  aria-current={page.queue === queueKey ? 'page' : undefined}
                  onClick={() => page.setQueue(queueKey)}
                  className={cn(tabNavItemClassName, 'gap-2')}
                >
                  <span>{t(`queues.${queueKey}`)}</span>
                  {count !== undefined ? <CountPill count={count} /> : null}
                </button>
              );
            })}
          </TabNav>

          {page.actionError !== null ? (
            <Alert variant="danger" role="alert">
              {page.actionError}
            </Alert>
          ) : null}

          {page.lettersQuery.isPending ? (
            <div className="flex flex-col gap-3">
              <Skeleton className="h-32 rounded-3xl" />
              <Skeleton className="h-44 rounded-3xl" />
            </div>
          ) : page.lettersQuery.isError || data === undefined ? (
            <Alert variant="danger" role="alert">
              {t('loadError')}
            </Alert>
          ) : (
            <>
              {data.counts.outOfTurnusDates > 0 ? (
                <Alert variant="warning">{t('summary.outOfDatesWarning')}</Alert>
              ) : null}

              {page.queue === 'due_today' ? (
                <CampLetterPrintBar
                  counts={data.counts}
                  letters={data.letters}
                  activePrint={page.activePrint}
                  onPrint={page.triggerPrint}
                />
              ) : page.activePrint.hasActive ? (
                <CampLetterActivePrintBanner activePrint={page.activePrint} />
              ) : null}

              {page.queue === 'zero_letters' ? (
                data.zeroLettersParticipants.length === 0 ? (
                  <EmptyState
                    icon={<UsersIcon />}
                    title={t('zeroLetters.allHaveLettersTitle')}
                    description={t('zeroLetters.allHaveLettersDescription')}
                  />
                ) : (
                  <Card className="gap-3 p-4 sm:p-5">
                    <p className="text-sm text-muted-foreground">{t('zeroLetters.description')}</p>
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>{t('zeroLetters.columns.participant')}</TableHead>
                            {data.oddilyEnabled ? <TableHead>{t('zeroLetters.columns.oddil')}</TableHead> : null}
                            <TableHead className="text-right">{t('zeroLetters.columns.action')}</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {data.zeroLettersParticipants.map((participant) => (
                            <TableRow key={participant.participantId}>
                              <TableCell className="font-medium text-foreground">
                                {`${participant.firstName} ${participant.lastName}`.trim()}
                              </TableCell>
                              {data.oddilyEnabled ? (
                                <TableCell>
                                  <Badge variant={participant.oddilName === null ? 'neutral' : 'brand'}>
                                    {participant.oddilName ?? t('card.noOddil')}
                                  </Badge>
                                </TableCell>
                              ) : null}
                              <TableCell className="text-right">
                                <Link
                                  to="/platform/prihlasky/$registrationId"
                                  params={{ registrationId: participant.registrationId }}
                                  className="text-sm font-semibold text-foreground underline underline-offset-4"
                                >
                                  {t('card.openRegistration')}
                                </Link>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </Card>
                )
              ) : data.letters.length === 0 ? (
                <EmptyState
                  icon={<MailOpenIcon />}
                  title={t(`empty.${page.queue}`)}
                  description={t(`empty.${page.queue}Description`)}
                />
              ) : page.queue === 'upcoming' ? (
                <div className="flex flex-col gap-5">
                  {groupUpcomingByDate(data.letters).map((group) => (
                    <section key={group.date} className="flex flex-col gap-3">
                      <div className="flex items-center gap-2">
                        <h2 className="text-heading">{czechDate(group.date)}</h2>
                        <CountPill count={group.letters.length} />
                      </div>
                      <div className="flex flex-col gap-3">
                        {group.letters.map((letter) => (
                          <CampLetterAdminCard
                            key={letter.id}
                            letter={letter}
                            oddilyEnabled={data.oddilyEnabled}
                            canWrite={page.canWrite}
                            isPrintWorking={page.activePrint.isWorking}
                            isRestoring={page.isRestoring}
                            onPrint={page.triggerPrint}
                            onDecline={page.openDecline}
                            onRestore={(id) => void page.handleRestore(id)}
                          />
                        ))}
                      </div>
                    </section>
                  ))}
                </div>
              ) : page.queue === 'printed' ? (
                <div className="flex flex-col gap-5">
                  {groupPrintedByBatch(data.letters).map((batch) => {
                    const printableBatchLetters = batch.letters.filter(
                      (item) => item.participantStatus === 'registered',
                    );
                    const batchHasPhoto = printableBatchLetters.some((item) => item.hasPhoto);

                    return (
                      <section key={batch.batchId} className="flex flex-col gap-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="text-heading">
                              {t('print.batchGroupHeading', {
                                batch: batch.batchId.slice(0, 8),
                                printedAt: batch.printedAt === null ? '' : czechDateTime(new Date(batch.printedAt)),
                              })}
                            </h2>
                            <CountPill count={batch.letters.length} />
                            {batch.printedByName === null ? null : (
                              <span className="text-xs text-muted-foreground">
                                {t('print.batchGroupPrintedBy', { name: batch.printedByName })}
                              </span>
                            )}
                          </div>

                          {printableBatchLetters.length > 0 ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={page.activePrint.isWorking}
                              onClick={() =>
                                page.triggerPrint({
                                  mode: batchHasPhoto ? 'duplex_all' : 'front_only',
                                  letterIds: printableBatchLetters.map(({ id }) => id),
                                  markPrinted: false,
                                })
                              }
                              className="min-h-11"
                            >
                              <PrinterIcon aria-hidden="true" className="size-4" />
                              {t('print.reprintBatch', { count: printableBatchLetters.length })}
                            </Button>
                          ) : null}
                        </div>

                        <div className="flex flex-col gap-3">
                          {batch.letters.map((letter) => (
                            <CampLetterAdminCard
                              key={letter.id}
                              letter={letter}
                              oddilyEnabled={data.oddilyEnabled}
                              canWrite={page.canWrite}
                              isPrintWorking={page.activePrint.isWorking}
                              isRestoring={page.isRestoring}
                              onPrint={page.triggerPrint}
                              onDecline={page.openDecline}
                              onRestore={(id) => void page.handleRestore(id)}
                            />
                          ))}
                        </div>
                      </section>
                    );
                  })}
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {data.letters.map((letter) => (
                    <CampLetterAdminCard
                      key={letter.id}
                      letter={letter}
                      oddilyEnabled={data.oddilyEnabled}
                      canWrite={page.canWrite}
                      isPrintWorking={page.activePrint.isWorking}
                      isRestoring={page.isRestoring}
                      onPrint={page.triggerPrint}
                      onDecline={page.openDecline}
                      onRestore={(id) => void page.handleRestore(id)}
                    />
                  ))}
                </div>
              )}
            </>
          )}
        </>
      )}

      <CampLetterDeclineDialog
        letter={page.declineTarget}
        isPending={page.isDeclining}
        onClose={page.closeDecline}
        onConfirm={page.handleDeclineConfirm}
      />
    </div>
  );
}
