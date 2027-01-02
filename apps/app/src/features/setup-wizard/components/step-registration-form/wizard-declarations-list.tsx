import { AlertTriangleIcon, FileTextIcon, PlusIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { declarationMissingDocument, type ShownDeclaration } from '@repo/schema/camps';

import { FileButton } from '@/components/file-button';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { PrivacyNoticeControl } from '@/core/privacy-notice';
import { cn } from '@/lib/utils';

interface WizardDeclarationsListProps {
  organisationId: string;
  campId: string;
  declarations: readonly ShownDeclaration[];
  missingDocumentCount: number;
  canWrite: boolean;
  uploadFailed: boolean;
  linkOf: (declaration: ShownDeclaration) => string | null;
  onReplace: (index: number, next: ShownDeclaration) => void;
  onAttach: (declarationId: string, file: File) => void;
  onRemove: (index: number) => void;
  onAdd: () => void;
}

// Preset and custom declarations, visibly flagging any preset document declaration missing a URL or PDF.
export function WizardDeclarationsList({
  organisationId,
  campId,
  declarations,
  missingDocumentCount,
  canWrite,
  uploadFailed,
  linkOf,
  onReplace,
  onAttach,
  onRemove,
  onAdd,
}: WizardDeclarationsListProps) {
  const { t } = useTranslation('setupWizard');

  return (
    <section className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-5">
      <div className="flex flex-col gap-0.5">
        <h3 className="font-display text-lg font-bold">{t('step4.declarationsTitle')}</h3>
        <p className="text-[13px] text-muted-foreground">{t('step4.declarationsNote')}</p>
      </div>
      {missingDocumentCount > 0 ? (
        <Alert variant="warning">
          <AlertTriangleIcon aria-hidden="true" />
          <span>{t('step4.missingDocumentSummary', { count: missingDocumentCount })}</span>
        </Alert>
      ) : null}
      <fieldset disabled={!canWrite} className="flex min-w-0 flex-col gap-3">
        {declarations.map((declaration, index) => {
          const isMissingDocument = declarationMissingDocument(declaration);
          const link = linkOf(declaration);

          return (
            <div
              key={declaration.id}
              className={cn(
                'flex flex-col gap-2.5 rounded-2xl border p-3.5',
                isMissingDocument ? 'border-warning bg-warning/20' : 'border-border-subtle bg-background',
              )}
            >
              {isMissingDocument ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="warning">
                    <AlertTriangleIcon aria-hidden="true" />
                    {t('step4.missingDocumentBadge')}
                  </Badge>
                  <span className="text-xs text-muted-foreground">{t('step4.missingDocumentHint')}</span>
                </div>
              ) : null}
              <Textarea
                aria-label={t('step4.declarationText')}
                rows={2}
                className="min-h-18"
                value={declaration.text}
                onChange={(event) => onReplace(index, { ...declaration, text: event.target.value })}
              />
              <label className="flex min-h-10 cursor-pointer items-center gap-2.5 text-sm has-disabled:cursor-not-allowed">
                <Checkbox
                  checked={declaration.mandatory}
                  disabled={!canWrite}
                  onCheckedChange={(checked) => onReplace(index, { ...declaration, mandatory: checked })}
                />
                {t('step4.declarationMandatory')}
              </label>
              <PrivacyNoticeControl
                organisationId={organisationId}
                campId={campId}
                declaration={declaration}
                canWrite={canWrite}
                onChange={(next) => onReplace(index, next)}
              />
              {declaration.privacyNotice !== undefined ? null : declaration.file === null ? (
                <Input
                  aria-label={t('step4.declarationUrl')}
                  placeholder={t('step4.declarationUrl')}
                  value={declaration.url ?? ''}
                  onChange={(event) =>
                    onReplace(index, { ...declaration, url: event.target.value === '' ? null : event.target.value })
                  }
                />
              ) : (
                <a
                  href={link ?? undefined}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-10 items-center gap-2 self-start text-sm font-semibold underline underline-offset-4 hover:text-brand-text"
                >
                  <FileTextIcon aria-hidden="true" className="size-4" />
                  {t('step4.declarationOpenPdf')}
                </a>
              )}
              {canWrite ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  {declaration.url === null && declaration.file === null && declaration.privacyNotice === undefined ? (
                    <FileButton
                      label={t('step4.declarationUploadPdf')}
                      accept="application/pdf"
                      size="sm"
                      onFile={(file) => onAttach(declaration.id, file)}
                    />
                  ) : null}
                  {declaration.file === null ? null : (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => onReplace(index, { ...declaration, file: null })}
                    >
                      {t('step4.declarationRemovePdf')}
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-danger-foreground"
                    onClick={() => onRemove(index)}
                  >
                    {t('step4.declarationRemove')}
                  </Button>
                </div>
              ) : null}
            </div>
          );
        })}
      </fieldset>
      {uploadFailed ? (
        <Alert variant="danger" role="alert">
          {t('step4.declarationUploadFailed')}
        </Alert>
      ) : null}
      {canWrite ? (
        <Button type="button" variant="dashed" className="self-start" onClick={onAdd}>
          <PlusIcon aria-hidden="true" />
          {t('step4.declarationAdd')}
        </Button>
      ) : null}
    </section>
  );
}
