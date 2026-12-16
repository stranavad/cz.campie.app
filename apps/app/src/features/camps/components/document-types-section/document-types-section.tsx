import { CheckIcon, FileTextIcon, PlusIcon, SparklesIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { GENERATED_DOCUMENT_TEMPLATES } from '@repo/schema/documents';

import { EmptyState } from '@/components/empty-state';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { DocumentTypeCard } from '@/features/camps/components/document-types-section/document-type-card';
import { DocumentTypeForm } from '@/features/camps/components/document-types-section/document-type-form';
import { useDocumentTypesSection } from '@/features/camps/components/document-types-section/use-document-types-section.hook';

interface DocumentTypesSectionProps {
  organisationId: string;
  campId: string;
  canWrite: boolean;
}

// The Camp's Document types: downloads it publishes and documents each child hands in.
export function DocumentTypesSection({ organisationId, campId, canWrite }: DocumentTypesSectionProps) {
  const { t } = useTranslation('camps');
  const section = useDocumentTypesSection(organisationId, campId);
  const { openId } = section;

  return (
    <div className="flex flex-col gap-4">
      <p className="max-w-3xl text-muted-foreground">{t('documentTypes.intro')}</p>
      {canWrite && section.generatedDocumentsEnabled ? (
        <div className="flex flex-col gap-2.5 rounded-2xl border border-dashed border-input p-4">
          <div className="flex items-center gap-2 font-semibold">
            <SparklesIcon aria-hidden="true" className="size-4 text-brand-text" />
            <span>{t('documentTypes.starters.title')}</span>
          </div>
          <p className="text-[13px] text-muted-foreground">{t('documentTypes.starters.hint')}</p>
          <div className="flex flex-wrap gap-2">
            {GENERATED_DOCUMENT_TEMPLATES.map((template) => {
              const added = section.hasTemplate(template);

              return (
                <Button
                  key={template}
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={added || section.isAddingStarter}
                  onClick={() => section.addStarter(template)}
                >
                  {added ? (
                    <CheckIcon aria-hidden="true" className="size-4" />
                  ) : (
                    <PlusIcon aria-hidden="true" className="size-4" />
                  )}
                  {t(added ? `documentTypes.starters.${template}.added` : `documentTypes.starters.${template}.add`)}
                </Button>
              );
            })}
          </div>
          {section.starterFailed ? (
            <Alert variant="danger" role="alert">
              {t('documentTypes.saveFailed')}
            </Alert>
          ) : null}
        </div>
      ) : null}
      {section.types.isError ? <p className="text-sm text-destructive">{t('documentTypes.loadFailed')}</p> : null}
      {section.types.isPending ? <p className="text-muted-foreground">{t('loading')}</p> : null}
      {section.hasNone && openId !== null ? (
        <EmptyState
          icon={<FileTextIcon aria-hidden="true" />}
          title={t('documentTypes.none')}
          action={
            canWrite ? (
              <Button type="button" variant="dashed" onClick={() => section.open(null)}>
                <PlusIcon aria-hidden="true" />
                {t('documentTypes.new')}
              </Button>
            ) : undefined
          }
        />
      ) : null}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {(section.types.data ?? []).map((type) =>
          openId === type.id ? (
            <DocumentTypeForm
              key={type.id}
              organisationId={organisationId}
              campId={campId}
              type={type}
              canWrite={canWrite}
              onDone={section.close}
            />
          ) : (
            <DocumentTypeCard
              key={type.id}
              type={type}
              turnusNames={section.turnusNamesOf(type)}
              canWrite={canWrite}
              onEdit={() => section.open(type.id)}
            />
          ),
        )}
        {openId === null ? (
          <DocumentTypeForm
            organisationId={organisationId}
            campId={campId}
            type={null}
            canWrite={canWrite}
            onDone={section.close}
          />
        ) : null}
        {openId !== null && canWrite && !section.hasNone && section.types.data !== undefined ? (
          <Button
            type="button"
            variant="dashed"
            className="h-auto min-h-50 rounded-3xl whitespace-normal"
            onClick={() => section.open(null)}
          >
            <PlusIcon aria-hidden="true" />
            {t('documentTypes.new')}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
