import { CheckIcon, ExternalLinkIcon, FileCheck2Icon, FileTextIcon, Undo2Icon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { AdminHealthDocumentRequirement } from '@repo/schema/health';
import { czechDate, czechDateTime } from '@repo/schema/shared';

import { FileButton } from '@/components/file-button';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { AdminGeneratedDocumentButton } from '@/core/pdf-jobs';
import { useHealthDocumentReviewMutations } from '@/features/health/api/health.queries';
import { HttpError } from '@/lib/api';
import { toast } from '@/lib/toast';

interface HealthDocumentsSectionProps {
  organisationId: string;
  turnusId: string;
  registrationId: string;
  participantId: string;
  documents: readonly AdminHealthDocumentRequirement[];
  canWrite: boolean;
  canGenerateDocuments: boolean;
}

const DOC_ACCEPT = 'application/pdf,image/jpeg,image/png';

// Visually separated E8 health-flagged Documents section (Posudek od lékaře, Bezinfekčnost, etc.) with audited
// file downloads and inline approve/return/on-paper/upload actions for Health: write.
export function HealthDocumentsSection({
  organisationId,
  turnusId,
  registrationId,
  participantId,
  documents,
  canWrite,
  canGenerateDocuments,
}: HealthDocumentsSectionProps) {
  const { t } = useTranslation('health');
  const { t: tCommon } = useTranslation();
  const mutations = useHealthDocumentReviewMutations(organisationId, turnusId, participantId);
  const [returningUploadId, setReturningUploadId] = useState<string | null>(null);
  const [returnNote, setReturnNote] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);

  function showError(error: unknown) {
    if (error instanceof HttpError && error.code === 'document_review_stale') {
      mutations.refresh();
      setErrorText(t('documents.failure.document_review_stale'));
      return;
    }

    setErrorText(t('documents.failure.unexpected'));
  }

  async function handleDownload(uploadId: string) {
    setErrorText(null);

    try {
      const link = await mutations.download.mutateAsync(uploadId);
      window.open(link.url, '_blank', 'noopener,noreferrer');
    } catch (error) {
      showError(error);
    }
  }

  async function handleApprove(uploadId: string) {
    setErrorText(null);

    try {
      await mutations.approve.mutateAsync(uploadId);
      toast.success(tCommon('toast.saved'), { id: 'health-documents' });
    } catch (error) {
      showError(error);
    }
  }

  async function handleReturn(uploadId: string) {
    if (returnNote.trim() === '') {
      return;
    }

    setErrorText(null);

    try {
      await mutations.returnUpload.mutateAsync({ uploadId, note: returnNote.trim() });
      setReturningUploadId(null);
      setReturnNote('');
      toast.success(tCommon('toast.saved'), { id: 'health-documents' });
    } catch (error) {
      showError(error);
    }
  }

  async function handleMarkOnPaper(documentTypeId: string) {
    setErrorText(null);

    try {
      await mutations.markOnPaper.mutateAsync({ registrationId, participantId, documentTypeId });
      toast.success(tCommon('toast.saved'), { id: 'health-documents' });
    } catch (error) {
      showError(error);
    }
  }

  async function handleUploadOnBehalf(documentTypeId: string, file: File) {
    setErrorText(null);

    try {
      await mutations.uploadOnBehalf.mutateAsync({
        params: { registrationId, participantId, documentTypeId },
        file,
      });
      toast.success(tCommon('toast.saved'), { id: 'health-documents' });
    } catch (error) {
      showError(error);
    }
  }

  return (
    <Card className="gap-4">
      <CardHeader>
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <FileCheck2Icon aria-hidden="true" className="size-5 text-brand-text" />
            <CardTitle>{t('documents.title')}</CardTitle>
          </div>
          <CardDescription>{t('documents.subtitle')}</CardDescription>
        </div>
      </CardHeader>

      {errorText === null ? null : (
        <Alert variant="danger" role="alert">
          {errorText}
        </Alert>
      )}

      {canGenerateDocuments ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-muted-foreground">{t('documents.generatedLabel')}</span>
          <AdminGeneratedDocumentButton
            organisationId={organisationId}
            participantId={participantId}
            template="posudek"
          />
          <AdminGeneratedDocumentButton
            organisationId={organisationId}
            participantId={participantId}
            template="bezinfekcnost"
          />
        </div>
      ) : null}

      {documents.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('documents.empty')}</p>
      ) : (
        <div className="flex flex-col gap-3">
          {documents.map((doc) => {
            const newest = doc.uploads[0];
            const isPaper = newest !== undefined && newest.status === 'approved' && !newest.hasFile;
            const statusKey = newest === undefined ? 'missing' : isPaper ? 'paper' : newest.status;
            const badgeVariant =
              newest?.status === 'approved'
                ? 'success'
                : newest?.status === 'pending'
                  ? 'warning'
                  : newest?.status === 'returned'
                    ? 'danger'
                    : 'neutral';
            const isReturningThis = newest !== undefined && returningUploadId === newest.id;

            return (
              <div
                key={doc.documentTypeId}
                className="flex flex-col gap-3 rounded-2xl border border-border-subtle bg-muted/30 p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="font-bold">{doc.name}</span>
                    {doc.dueDate === null ? null : (
                      <span className="text-xs text-muted-foreground">
                        {t('documents.dueDate', { date: czechDate(doc.dueDate) })}
                      </span>
                    )}
                    {newest === undefined ? null : (
                      <span className="text-xs text-muted-foreground">
                        {t('documents.uploadedAt', { date: czechDateTime(newest.uploadedAt) })}
                        {newest.byAdmin ? ` · ${t('documents.byAdmin')}` : ''}
                      </span>
                    )}
                  </div>
                  <Badge variant={badgeVariant}>{t(`documents.statuses.${statusKey}`)}</Badge>
                </div>

                {newest?.note === null || newest?.note === undefined ? null : (
                  <p className="rounded-xl bg-danger px-3 py-2 text-xs text-danger-foreground">
                    {t('documents.returnNote', { note: newest.note })}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  {newest !== undefined && newest.hasFile ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={mutations.download.isPending}
                      onClick={() => void handleDownload(newest.id)}
                    >
                      <ExternalLinkIcon aria-hidden="true" className="size-4" />
                      {t('documents.actions.download')}
                    </Button>
                  ) : null}

                  {canWrite && newest?.status === 'pending' ? (
                    <Button
                      type="button"
                      variant="default"
                      size="sm"
                      disabled={mutations.approve.isPending}
                      onClick={() => void handleApprove(newest.id)}
                    >
                      <CheckIcon aria-hidden="true" className="size-4" />
                      {t('documents.actions.approve')}
                    </Button>
                  ) : null}

                  {canWrite && newest !== undefined && newest.status !== 'returned' && newest.status !== 'cleared' ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setReturningUploadId(isReturningThis ? null : newest.id);
                        setReturnNote('');
                      }}
                    >
                      <Undo2Icon aria-hidden="true" className="size-4" />
                      {t('documents.actions.return')}
                    </Button>
                  ) : null}

                  {canWrite && newest?.status !== 'approved' && newest?.status !== 'cleared' ? (
                    <>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={mutations.markOnPaper.isPending}
                        onClick={() => void handleMarkOnPaper(doc.documentTypeId)}
                      >
                        <FileTextIcon aria-hidden="true" className="size-4" />
                        {t('documents.actions.onPaper')}
                      </Button>
                      <FileButton
                        accept={DOC_ACCEPT}
                        size="sm"
                        label={
                          mutations.uploadOnBehalf.isPending
                            ? t('documents.actions.uploading')
                            : t('documents.actions.upload')
                        }
                        disabled={mutations.uploadOnBehalf.isPending}
                        onFile={(file) => void handleUploadOnBehalf(doc.documentTypeId, file)}
                      />
                    </>
                  ) : null}
                </div>

                {isReturningThis && newest !== undefined ? (
                  <div className="flex flex-col gap-2 rounded-2xl border border-border bg-card p-3">
                    <Textarea
                      rows={2}
                      value={returnNote}
                      placeholder={t('documents.actions.returnPlaceholder')}
                      onChange={(event) => setReturnNote(event.target.value)}
                    />
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setReturningUploadId(null);
                          setReturnNote('');
                        }}
                      >
                        {t('documents.actions.cancel')}
                      </Button>
                      <Button
                        type="button"
                        variant="default"
                        size="sm"
                        disabled={returnNote.trim() === '' || mutations.returnUpload.isPending}
                        onClick={() => void handleReturn(newest.id)}
                      >
                        {t('documents.actions.returnSubmit')}
                      </Button>
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
