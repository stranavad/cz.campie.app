import { ExternalLinkIcon, FileTextIcon, PencilIcon, Trash2Icon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { czechDateTime } from '@repo/schema/shared';
import type { VedouciDetail, VedouciDocument } from '@repo/schema/vedouci';

import { FileButton } from '@/components/file-button';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  useDeleteVedouciDocumentMutation,
  useOpenVedouciFileMutation,
  useRenameVedouciDocumentMutation,
  useUploadVedouciDocumentMutation,
} from '@/features/vedouci/api/vedouci.queries';
import { vedouciService } from '@/features/vedouci/api/vedouci.service';
import { formatFileSize, readVedouciErrorCode, VEDOUCI_FILE_ACCEPT } from '@/features/vedouci/helpers/vedouci.helper';
import { toast } from '@/lib/toast';

interface VedouciDocumentsCardProps {
  organisationId: string;
  vedouci: VedouciDetail;
  canWrite: boolean;
}

export function VedouciDocumentsCard({ organisationId, vedouci, canWrite }: VedouciDocumentsCardProps) {
  const { t } = useTranslation('vedouci');
  const { t: tCommon } = useTranslation();
  const uploadMutation = useUploadVedouciDocumentMutation(organisationId, vedouci.id);
  const renameMutation = useRenameVedouciDocumentMutation(organisationId, vedouci.id);
  const deleteMutation = useDeleteVedouciDocumentMutation(organisationId, vedouci.id);
  const openFileMutation = useOpenVedouciFileMutation();

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [renameTarget, setRenameTarget] = useState<VedouciDocument | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<VedouciDocument | null>(null);

  const reportError = (error: unknown) => {
    const code = readVedouciErrorCode(error);
    setErrorMessage(code === null ? t('errors.unexpected') : t(`errors.${code}`));
  };

  const handleUpload = (file: File) => {
    setErrorMessage(null);
    uploadMutation.mutate(file, {
      onSuccess: () => toast.success(tCommon('toast.saved'), { id: 'vedouci-documents' }),
      onError: reportError,
    });
  };

  const handleOpen = (doc: VedouciDocument) => {
    setErrorMessage(null);
    openFileMutation.mutate(() => vedouciService.getDocumentLink(organisationId, vedouci.id, doc.id), {
      onError: reportError,
    });
  };

  const handleRenameSubmit = () => {
    if (renameTarget === null || renameValue.trim() === '') {
      return;
    }

    setErrorMessage(null);
    renameMutation.mutate(
      { documentId: renameTarget.id, body: { name: renameValue.trim() } },
      {
        onSuccess: () => {
          setRenameTarget(null);
          toast.success(tCommon('toast.saved'), { id: 'vedouci-documents' });
        },
        onError: reportError,
      },
    );
  };

  const handleConfirmDelete = () => {
    if (deleteTarget === null) {
      return;
    }

    setErrorMessage(null);
    deleteMutation.mutate(deleteTarget.id, {
      onSuccess: () => {
        setDeleteTarget(null);
        toast.success(tCommon('toast.saved'), { id: 'vedouci-documents' });
      },
      onError: (error) => {
        setDeleteTarget(null);
        reportError(error);
      },
    });
  };

  return (
    <Card className="gap-4">
      <div className="flex flex-col gap-1">
        <CardTitle>{t('documents.title')}</CardTitle>
        <CardDescription>{t('documents.description')}</CardDescription>
      </div>

      {canWrite ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <FileButton
            label={uploadMutation.isPending ? t('documents.uploading') : t('documents.upload')}
            accept={VEDOUCI_FILE_ACCEPT}
            onFile={handleUpload}
            disabled={uploadMutation.isPending}
            describedBy="vedouci-doc-upload-hint"
          />
          <span id="vedouci-doc-upload-hint" className="text-xs text-muted-foreground">
            {t('documents.uploadHint')}
          </span>
        </div>
      ) : null}

      {errorMessage === null ? null : (
        <Alert variant="danger" role="alert">
          {errorMessage}
        </Alert>
      )}

      {vedouci.documents.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('documents.empty')}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border-subtle rounded-2xl border border-border-subtle">
          {vedouci.documents.map((doc) => (
            <li key={doc.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <FileTextIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">{doc.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {t('documents.meta', {
                      size: formatFileSize(doc.size),
                      date: czechDateTime(doc.createdAt),
                    })}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleOpen(doc)}
                  disabled={openFileMutation.isPending}
                >
                  <ExternalLinkIcon aria-hidden="true" className="size-4" />
                  {t('documents.open')}
                </Button>
                {canWrite ? (
                  <>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t('documents.rename')}
                      onClick={() => {
                        setRenameTarget(doc);
                        setRenameValue(doc.name);
                      }}
                    >
                      <PencilIcon aria-hidden="true" className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t('documents.delete')}
                      onClick={() => setDeleteTarget(doc)}
                    >
                      <Trash2Icon aria-hidden="true" className="size-4 text-destructive" />
                    </Button>
                  </>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}

      <Dialog
        open={renameTarget !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setRenameTarget(null);
          }
        }}
      >
        <DialogContent>
          <DialogTitle>{t('documents.renameTitle')}</DialogTitle>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              handleRenameSubmit();
            }}
            className="flex flex-col gap-4"
          >
            <Field>
              <FieldLabel htmlFor="rename-vedouci-document">{t('documents.renameLabel')}</FieldLabel>
              <Input
                id="rename-vedouci-document"
                value={renameValue}
                onChange={(event) => setRenameValue(event.target.value)}
                required
              />
            </Field>
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setRenameTarget(null)}>
                {t('documents.cancel')}
              </Button>
              <Button type="submit" disabled={renameMutation.isPending || renameValue.trim() === ''}>
                {renameMutation.isPending ? t('documents.renameSaving') : t('documents.renameSave')}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={deleteTarget !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setDeleteTarget(null);
          }
        }}
      >
        <DialogContent>
          <div className="flex flex-col gap-1">
            <DialogTitle>{t('documents.deleteTitle')}</DialogTitle>
            <DialogDescription>
              {t('documents.deleteDescription', { name: deleteTarget?.name ?? '' })}
            </DialogDescription>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteTarget(null)}
              disabled={deleteMutation.isPending}
            >
              {t('documents.cancel')}
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={handleConfirmDelete}
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending ? t('documents.deleting') : t('documents.deleteConfirm')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
