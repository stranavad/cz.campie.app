import { Link, useNavigate } from '@tanstack/react-router';
import { ChevronRightIcon, FileSpreadsheetIcon, FileTextIcon, LockIcon, PlusIcon, UserCheckIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { CreateVedouciBody } from '@repo/schema/vedouci';

import { EmptyState } from '@/components/empty-state';
import { PageHeader } from '@/components/page-header';
import { SearchInput } from '@/components/search-input';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { SegmentedControl, SegmentedControlCount, SegmentedControlItem } from '@/components/ui/segmented-control';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { LoginRedirect, membershipAllows, useCurrentMembership } from '@/core/account';
import { useSelectedTurnus } from '@/core/selected-turnus';
import { useCreateVedouciMutation, useVedouciRosterQuery } from '@/features/vedouci/api/vedouci.queries';
import { CreateVedouciDialog } from '@/features/vedouci/components/create-vedouci-dialog';
import { ExportVedouciDialog, type VedouciScope } from '@/features/vedouci/components/export-vedouci-dialog';
import { VypisComplianceBadge } from '@/features/vedouci/components/vypis-compliance-badge';
import { readVedouciErrorCode, summarizeCompliance } from '@/features/vedouci/helpers/vedouci.helper';

export function VedouciPage() {
  const { t } = useTranslation('vedouci');
  const navigate = useNavigate();
  const { isSignedOut, isLoading: isMembershipLoading, membership } = useCurrentMembership();
  const { turnusId, turnusy, isPending: isTurnusPending } = useSelectedTurnus();

  const organisationId = membership?.organisation.id ?? '';
  const canRead = membershipAllows(membership, 'vedouci', 'read');
  const canWrite = membershipAllows(membership, 'vedouci', 'write');
  const selectedTurnus = turnusy.find((item) => item.id === turnusId);
  const campId = selectedTurnus?.campId ?? null;
  const isModuleEnabled = selectedTurnus?.hasVedouci === true;

  const [scope, setScope] = useState<VedouciScope>('selectedTurnus');
  const [search, setSearch] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [exportOpen, setExportOpen] = useState(false);

  const allRosterQuery = useVedouciRosterQuery(organisationId, campId, undefined, canRead && isModuleEnabled);
  const createMutation = useCreateVedouciMutation(organisationId, campId ?? '');

  if (isSignedOut) {
    return <LoginRedirect />;
  }

  if (isMembershipLoading || isTurnusPending) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-64 w-full rounded-3xl" />
      </div>
    );
  }

  if (!canRead) {
    return <EmptyState icon={<LockIcon />} title={t('noAccess')} />;
  }

  if (selectedTurnus === undefined || campId === null) {
    return <EmptyState icon={<UserCheckIcon />} title={t('noTurnusy')} description={t('noTurnusyDescription')} />;
  }

  const roster = allRosterQuery.data;
  const allVedouci = roster?.vedouci ?? [];
  const turnusVedouci = allVedouci.filter((person) =>
    person.turnusAssignments.some((assignment) => assignment.turnusId === selectedTurnus.id),
  );
  const scoped = scope === 'selectedTurnus' ? turnusVedouci : allVedouci;
  const query = search.trim().toLowerCase();
  const visible =
    query === ''
      ? scoped
      : scoped.filter((person) => {
          const full = `${person.firstName} ${person.lastName}`.toLowerCase();
          const role = (person.role ?? '').toLowerCase();

          return full.includes(query) || role.includes(query);
        });

  const handleCreate = (body: CreateVedouciBody) => {
    setCreateError(null);
    createMutation.mutate(body, {
      onSuccess: (created) => {
        setCreateOpen(false);
        void navigate({ to: '/platform/vedouci/$vedouciId', params: { vedouciId: created.id } });
      },
      onError: (error) => {
        const code = readVedouciErrorCode(error);
        setCreateError(code === null ? t('errors.unexpected') : t(`errors.${code}`));
      },
    });
  };

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <PageHeader
        title={t('title')}
        description={
          scope === 'selectedTurnus'
            ? t('subtitle', { camp: selectedTurnus.campName, turnus: selectedTurnus.name })
            : t('subtitleCamp', { camp: selectedTurnus.campName })
        }
        actions={
          isModuleEnabled ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" onClick={() => setExportOpen(true)}>
                <FileSpreadsheetIcon aria-hidden="true" className="size-4" />
                {t('export.button')}
              </Button>
              {canWrite ? (
                <Button
                  type="button"
                  onClick={() => {
                    setCreateError(null);
                    setCreateOpen(true);
                  }}
                >
                  <PlusIcon aria-hidden="true" className="size-4" />
                  {t('addVedouci')}
                </Button>
              ) : null}
            </div>
          ) : undefined
        }
      />

      {!isModuleEnabled ? (
        <EmptyState icon={<UserCheckIcon />} title={t('moduleDisabledTitle')} description={t('moduleDisabled')} />
      ) : allRosterQuery.isPending ? (
        <Skeleton className="h-64 w-full rounded-3xl" />
      ) : allRosterQuery.isError || roster === undefined ? (
        <Alert variant="danger" role="alert">
          {t('loadError')}
        </Alert>
      ) : (
        <>
          {canWrite ? null : <Alert variant="info">{t('readOnly')}</Alert>}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <SegmentedControl aria-label={t('filter.label')}>
              <SegmentedControlItem selected={scope === 'selectedTurnus'} onClick={() => setScope('selectedTurnus')}>
                {t('filter.selectedTurnus')}
                <SegmentedControlCount>{turnusVedouci.length}</SegmentedControlCount>
              </SegmentedControlItem>
              <SegmentedControlItem selected={scope === 'allCamp'} onClick={() => setScope('allCamp')}>
                {t('filter.allCamp')}
                <SegmentedControlCount>{allVedouci.length}</SegmentedControlCount>
              </SegmentedControlItem>
            </SegmentedControl>

            <div className="w-full sm:w-72">
              <SearchInput
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={t('searchPlaceholder')}
              />
            </div>
          </div>

          {visible.length === 0 ? (
            <EmptyState
              icon={<UserCheckIcon />}
              title={
                query !== ''
                  ? t('empty.searchTitle')
                  : scope === 'selectedTurnus'
                    ? t('empty.turnusTitle')
                    : t('empty.campTitle')
              }
              description={
                query !== ''
                  ? t('empty.searchDescription')
                  : scope === 'selectedTurnus'
                    ? t('empty.turnusDescription')
                    : t('empty.campDescription')
              }
              action={
                canWrite && query === '' ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setCreateError(null);
                      setCreateOpen(true);
                    }}
                  >
                    <PlusIcon aria-hidden="true" className="size-4" />
                    {t('addVedouci')}
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <>
              {/* Desktop table */}
              <Card className="hidden overflow-hidden p-0 md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t('table.name')}</TableHead>
                      <TableHead>{t('table.role')}</TableHead>
                      <TableHead>{t('table.turnusy')}</TableHead>
                      <TableHead>{t('table.vypis')}</TableHead>
                      <TableHead>{t('table.contact')}</TableHead>
                      <TableHead>{t('table.documents')}</TableHead>
                      <TableHead className="w-12" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {visible.map((person) => {
                      const activeTurnusId = scope === 'selectedTurnus' ? selectedTurnus.id : undefined;
                      const compliance = summarizeCompliance(person.turnusAssignments, activeTurnusId);
                      const activeAssignment =
                        activeTurnusId === undefined
                          ? undefined
                          : person.turnusAssignments.find((item) => item.turnusId === activeTurnusId);
                      const fullName = t('fullName', { first: person.firstName, last: person.lastName });

                      return (
                        <TableRow key={person.id}>
                          <TableCell className="font-medium text-foreground">
                            <Link
                              to="/platform/vedouci/$vedouciId"
                              params={{ vedouciId: person.id }}
                              className="hover:underline"
                            >
                              {fullName}
                            </Link>
                          </TableCell>
                          <TableCell className="text-muted-foreground">{person.role ?? t('table.noRole')}</TableCell>
                          <TableCell>
                            {scope === 'selectedTurnus' && activeAssignment !== undefined ? (
                              activeAssignment.oddil !== null ? (
                                <Badge variant="brand">
                                  {t('table.oddilPrefix', { name: activeAssignment.oddil.name })}
                                </Badge>
                              ) : (
                                <span className="text-sm text-muted-foreground">{activeAssignment.turnusName}</span>
                              )
                            ) : person.turnusAssignments.length === 0 ? (
                              <span className="text-sm text-muted-foreground">{t('table.noTurnusy')}</span>
                            ) : (
                              <div className="flex flex-wrap gap-1">
                                {person.turnusAssignments.map((assignment) => (
                                  <Badge key={assignment.id} variant="neutral">
                                    {assignment.turnusName}
                                  </Badge>
                                ))}
                              </div>
                            )}
                          </TableCell>
                          <TableCell>
                            {compliance === null ? (
                              <span className="text-sm text-muted-foreground">{t('table.noRole')}</span>
                            ) : (
                              <VypisComplianceBadge state={compliance} />
                            )}
                          </TableCell>
                          <TableCell className="text-sm text-muted-foreground">
                            {person.phone ?? person.email ?? t('table.noContact')}
                          </TableCell>
                          <TableCell className="tabular-nums text-muted-foreground">
                            <span className="inline-flex items-center gap-1 text-sm">
                              <FileTextIcon aria-hidden="true" className="size-3.5" />
                              {person.documentCount}
                            </span>
                          </TableCell>
                          <TableCell className="text-right">
                            <Link
                              to="/platform/vedouci/$vedouciId"
                              params={{ vedouciId: person.id }}
                              aria-label={t('table.openDetail')}
                              className={buttonVariants({ variant: 'ghost', size: 'icon-sm' })}
                            >
                              <ChevronRightIcon aria-hidden="true" className="size-4" />
                            </Link>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </Card>

              {/* Mobile cards (390px) */}
              <div className="flex flex-col gap-3 md:hidden">
                {visible.map((person) => {
                  const activeTurnusId = scope === 'selectedTurnus' ? selectedTurnus.id : undefined;
                  const compliance = summarizeCompliance(person.turnusAssignments, activeTurnusId);
                  const activeAssignment =
                    activeTurnusId === undefined
                      ? undefined
                      : person.turnusAssignments.find((item) => item.turnusId === activeTurnusId);
                  const fullName = t('fullName', { first: person.firstName, last: person.lastName });

                  return (
                    <Link
                      key={person.id}
                      to="/platform/vedouci/$vedouciId"
                      params={{ vedouciId: person.id }}
                      className="flex flex-col gap-2.5 rounded-3xl border border-border bg-card p-4 transition-colors hover:bg-muted/50"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate font-display text-base font-bold text-foreground">{fullName}</p>
                          {person.role !== null ? (
                            <p className="truncate text-sm text-muted-foreground">{person.role}</p>
                          ) : null}
                        </div>
                        <ChevronRightIcon aria-hidden="true" className="mt-1 size-4 shrink-0 text-muted-foreground" />
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {compliance !== null ? <VypisComplianceBadge state={compliance} /> : null}
                        {activeAssignment?.oddil !== null && activeAssignment?.oddil !== undefined ? (
                          <Badge variant="brand">{t('table.oddilPrefix', { name: activeAssignment.oddil.name })}</Badge>
                        ) : null}
                        <Badge variant="neutral">
                          <FileTextIcon aria-hidden="true" className="size-3.5" />
                          {person.documentCount}
                        </Badge>
                      </div>

                      {person.phone !== null || person.email !== null ? (
                        <p className="truncate text-xs text-muted-foreground">{person.phone ?? person.email}</p>
                      ) : null}
                    </Link>
                  );
                })}
              </div>
            </>
          )}

          {createOpen ? (
            <CreateVedouciDialog
              key={selectedTurnus.id}
              open
              campTurnusy={roster.turnusy}
              defaultTurnusId={selectedTurnus.id}
              isPending={createMutation.isPending}
              errorMessage={createError}
              onClose={() => setCreateOpen(false)}
              onSubmit={handleCreate}
            />
          ) : null}

          {exportOpen ? (
            <ExportVedouciDialog
              key={`${selectedTurnus.id}-${scope}`}
              open
              organisationId={organisationId}
              campId={campId}
              campName={selectedTurnus.campName}
              turnusId={selectedTurnus.id}
              turnusName={selectedTurnus.name}
              defaultScope={scope}
              turnusCount={turnusVedouci.length}
              campCount={allVedouci.length}
              onClose={() => setExportOpen(false)}
            />
          ) : null}
        </>
      )}
    </div>
  );
}
