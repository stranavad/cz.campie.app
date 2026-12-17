import { CopyIcon, ExternalLinkIcon, Trash2Icon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { czechDate, czechDateTime } from '@repo/schema/shared';
import {
  canCarryoverVypis,
  VYPIS_STATUSES,
  vypisEarliestValidIssueDate,
  type VedouciDetail,
  type VedouciTurnusAssignment,
  type VypisStatus,
} from '@repo/schema/vedouci';

import { DatePicker } from '@/components/date-picker/date-picker';
import { FileButton } from '@/components/file-button';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardTitle } from '@/components/ui/card';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { Select } from '@/components/ui/select';
import {
  useCarryoverVedouciVypisMutation,
  useDeleteVedouciVypisScanMutation,
  useOpenVedouciFileMutation,
  useUpdateVedouciVypisMutation,
  useUploadVedouciVypisScanMutation,
} from '@/features/vedouci/api/vedouci.queries';
import { vedouciService } from '@/features/vedouci/api/vedouci.service';
import { VypisComplianceBadge } from '@/features/vedouci/components/vypis-compliance-badge';
import {
  formatCheckerName,
  formatFileSize,
  readVedouciErrorCode,
  VEDOUCI_FILE_ACCEPT,
} from '@/features/vedouci/helpers/vedouci.helper';
import { toast } from '@/lib/toast';

interface VypisTurnusRowProps {
  organisationId: string;
  vedouciId: string;
  assignment: VedouciTurnusAssignment;
  carryoverSource: VedouciTurnusAssignment | null;
  canWrite: boolean;
}

function VypisTurnusRow({ organisationId, vedouciId, assignment, carryoverSource, canWrite }: VypisTurnusRowProps) {
  const { t } = useTranslation('vedouci');
  const updateMutation = useUpdateVedouciVypisMutation(organisationId, vedouciId);
  const uploadScanMutation = useUploadVedouciVypisScanMutation(organisationId, vedouciId);
  const deleteScanMutation = useDeleteVedouciVypisScanMutation(organisationId, vedouciId);
  const carryoverMutation = useCarryoverVedouciVypisMutation(organisationId, vedouciId);
  const openFileMutation = useOpenVedouciFileMutation();

  const [status, setStatus] = useState<VypisStatus>(assignment.vypisStatus);
  const [issueDate, setIssueDate] = useState(assignment.vypisIssueDate ?? '');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const statusOptions = VYPIS_STATUSES.map((value) => ({ value, label: t(`vypisStatus.${value}`) }));
  const earliestValid = vypisEarliestValidIssueDate(assignment.turnusStartDate);
  const checkerName = formatCheckerName(assignment.vypisCheckedBy);
  const toastId = `vedouci-vypis-${assignment.turnusId}`;

  const reportError = (error: unknown) => {
    const code = readVedouciErrorCode(error);
    setErrorMessage(code === null ? t('errors.unexpected') : t(`errors.${code}`));
  };

  const persistVypis = (nextStatus: VypisStatus, nextIssueDate: string) => {
    setErrorMessage(null);

    updateMutation.mutate(
      {
        turnusId: assignment.turnusId,
        body: { status: nextStatus, issueDate: nextStatus === 'verified' ? nextIssueDate : null },
      },
      {
        onSuccess: () => toast.success(t('vypis.saved'), { id: toastId }),
        onError: reportError,
      },
    );
  };

  const handleStatusChange = (next: VypisStatus | null) => {
    if (next === null) {
      return;
    }

    setStatus(next);
    setErrorMessage(null);

    if (next !== 'verified') {
      setIssueDate('');
      persistVypis(next, '');
    } else if (issueDate !== '') {
      persistVypis(next, issueDate);
    }
  };

  const handleIssueDateChange = (next: string) => {
    setIssueDate(next);
    setErrorMessage(null);

    if (status === 'verified' && next !== '') {
      persistVypis('verified', next);
    }
  };

  const handleCarryover = () => {
    if (carryoverSource === null) {
      return;
    }

    setErrorMessage(null);
    carryoverMutation.mutate(
      { turnusId: assignment.turnusId, body: { sourceTurnusId: carryoverSource.turnusId } },
      {
        onSuccess: (updated) => {
          setStatus(updated.vypisStatus);
          setIssueDate(updated.vypisIssueDate ?? '');
          toast.success(t('vypis.carryoverDone'), { id: toastId });
        },
        onError: reportError,
      },
    );
  };

  const handleUploadScan = (file: File) => {
    setErrorMessage(null);
    uploadScanMutation.mutate(
      { turnusId: assignment.turnusId, file },
      {
        onSuccess: () => toast.success(t('vypis.scanUploaded'), { id: toastId }),
        onError: reportError,
      },
    );
  };

  const handleDeleteScan = () => {
    setErrorMessage(null);
    deleteScanMutation.mutate(assignment.turnusId, {
      onSuccess: () => toast.success(t('vypis.scanDeleted'), { id: toastId }),
      onError: reportError,
    });
  };

  const handleOpenScan = () => {
    setErrorMessage(null);
    openFileMutation.mutate(() => vedouciService.getVypisScanLink(organisationId, vedouciId, assignment.turnusId), {
      onError: reportError,
    });
  };

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-border-subtle p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <h3 className="font-display text-base font-bold text-foreground">{assignment.turnusName}</h3>
          <p className="text-xs text-muted-foreground">
            {t('vypis.turnusStart', { date: czechDate(assignment.turnusStartDate) })}
          </p>
          <p className="text-xs text-muted-foreground">
            {t('vypis.validFromHint', {
              earliest: czechDate(earliestValid),
              start: czechDate(assignment.turnusStartDate),
            })}
          </p>
        </div>
        <VypisComplianceBadge state={assignment.vypisCompliance} />
      </div>

      {assignment.vypisCheckedAt !== null ? (
        <p className="text-xs text-muted-foreground">
          {checkerName !== null
            ? t('vypis.checkedMeta', { checker: checkerName, date: czechDateTime(assignment.vypisCheckedAt) })
            : t('vypis.checkedDateOnly', { date: czechDateTime(assignment.vypisCheckedAt) })}
        </p>
      ) : null}

      {errorMessage === null ? null : (
        <Alert variant="danger" role="alert">
          {errorMessage}
        </Alert>
      )}

      {canWrite &&
      carryoverSource !== null &&
      (assignment.vypisCompliance === 'missing' ||
        assignment.vypisCompliance === 'expired_for_turnus' ||
        (assignment.vypisStatus === 'verified' &&
          assignment.vypisFile === null &&
          carryoverSource.vypisFile !== null)) ? (
        <div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleCarryover}
            disabled={carryoverMutation.isPending}
          >
            <CopyIcon aria-hidden="true" className="size-4" />
            {carryoverMutation.isPending
              ? t('vypis.carryoverRunning')
              : t('vypis.carryoverButton', { source: carryoverSource.turnusName })}
          </Button>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor={`vypis-status-${assignment.turnusId}`}>{t('vypis.statusLabel')}</FieldLabel>
          <Select
            id={`vypis-status-${assignment.turnusId}`}
            value={status}
            onValueChange={handleStatusChange}
            options={statusOptions}
            disabled={!canWrite || updateMutation.isPending}
          />
        </Field>

        {status === 'verified' ? (
          <Field>
            <FieldLabel htmlFor={`vypis-date-${assignment.turnusId}`}>{t('vypis.issueDateLabel')}</FieldLabel>
            <DatePicker
              id={`vypis-date-${assignment.turnusId}`}
              value={issueDate}
              onChange={handleIssueDateChange}
              disabled={!canWrite || updateMutation.isPending}
              clearable
            />
            {issueDate === '' ? <FieldDescription>{t('vypis.issueDateRequired')}</FieldDescription> : null}
          </Field>
        ) : null}
      </div>

      <div className="flex flex-col gap-2 border-t border-border-subtle pt-3">
        <p className="text-xs font-medium text-foreground">{t('vypis.scanTitle')}</p>
        <p className="text-xs text-muted-foreground">{t('vypis.scanNote')}</p>

        <div className="flex flex-wrap items-center gap-2">
          {assignment.vypisFile !== null ? (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleOpenScan}
                disabled={openFileMutation.isPending}
              >
                <ExternalLinkIcon aria-hidden="true" className="size-4" />
                {t('vypis.openScanWithFile', {
                  name: assignment.vypisFile.name,
                  size: formatFileSize(assignment.vypisFile.size),
                })}
              </Button>
              {canWrite ? (
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  onClick={handleDeleteScan}
                  disabled={deleteScanMutation.isPending}
                >
                  <Trash2Icon aria-hidden="true" className="size-4" />
                  {t('vypis.deleteScan')}
                </Button>
              ) : null}
            </>
          ) : null}

          {canWrite ? (
            <FileButton
              label={
                uploadScanMutation.isPending
                  ? t('vypis.uploadingScan')
                  : assignment.vypisFile === null
                    ? t('vypis.uploadScan')
                    : t('vypis.replaceScan')
              }
              accept={VEDOUCI_FILE_ACCEPT}
              onFile={handleUploadScan}
              disabled={uploadScanMutation.isPending}
              size="sm"
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}

interface VedouciVypisCardProps {
  organisationId: string;
  vedouci: VedouciDetail;
  canWrite: boolean;
}

export function VedouciVypisCard({ organisationId, vedouci, canWrite }: VedouciVypisCardProps) {
  const { t } = useTranslation('vedouci');

  const pickCarryoverSource = (target: VedouciTurnusAssignment): VedouciTurnusAssignment | null => {
    const eligible = vedouci.turnusAssignments.filter(
      (candidate) =>
        candidate.turnusId !== target.turnusId &&
        canCarryoverVypis(
          { status: candidate.vypisStatus, issueDate: candidate.vypisIssueDate },
          target.turnusStartDate,
        ),
    );

    return eligible[0] ?? null;
  };

  return (
    <Card className="gap-4">
      <div>
        <CardTitle>{t('vypis.title')}</CardTitle>
        <CardDescription>{t('vypis.description')}</CardDescription>
      </div>

      {vedouci.turnusAssignments.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('vypis.empty')}</p>
      ) : (
        <div className="flex flex-col gap-3">
          {vedouci.turnusAssignments.map((assignment) => (
            <VypisTurnusRow
              key={`${assignment.id}-${assignment.vypisStatus}-${assignment.vypisIssueDate ?? 'none'}`}
              organisationId={organisationId}
              vedouciId={vedouci.id}
              assignment={assignment}
              carryoverSource={pickCarryoverSource(assignment)}
              canWrite={canWrite}
            />
          ))}
        </div>
      )}
    </Card>
  );
}
