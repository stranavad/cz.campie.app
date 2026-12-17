import { FileSignatureIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { EmptyState } from '@/components/empty-state';
import { ConsentCard } from '@/features/camps/components/consents-section/consent-card';
import { ConsentEditor } from '@/features/camps/components/consents-section/consent-editor';
import { ConsentList } from '@/features/camps/components/consents-section/consent-list';
import { ConsentStarterPicker } from '@/features/camps/components/consents-section/consent-starter-picker';
import { ConsentVersions } from '@/features/camps/components/consents-section/consent-versions';
import { draftOf } from '@/features/camps/components/consents-section/use-consent-editor.hook';
import { useConsentsSection } from '@/features/camps/components/consents-section/use-consents-section.hook';
import { cn } from '@/lib/utils';

interface ConsentsSectionProps {
  organisationId: string;
  campId: string;
  canWrite: boolean;
  openStarter?: boolean;
}

// The Camp's Consents: with one Consent (common), its summary and starter picker sit compactly above the
// full-width editor; with several or while adding, a narrow sticky left rail sits beside the wide editor.
export function ConsentsSection({ organisationId, campId, canWrite, openStarter = false }: ConsentsSectionProps) {
  const { t } = useTranslation('camps');
  const {
    consents,
    list,
    openId,
    isAdding,
    editorRef,
    open,
    openAfterSave,
    startNew,
    cancelNew,
    newKey,
    newDraft,
    opened,
    newest,
    nextVersion,
    hasNone,
  } = useConsentsSection(organisationId, campId);
  const [singleConsent] = list;

  const editorPane = (
    <div ref={editorRef} className="flex min-w-0 scroll-mt-4 flex-col gap-4">
      {openId === null ? (
        <ConsentEditor
          key={newKey}
          organisationId={organisationId}
          campId={campId}
          consentId={null}
          initial={newDraft()}
          nextVersion={1}
          canWrite={canWrite}
          onSaved={openAfterSave}
          onCancel={cancelNew}
        />
      ) : null}
      {typeof openId === 'string' && opened.isPending ? <p className="text-muted-foreground">{t('loading')}</p> : null}
      {typeof openId === 'string' && opened.data !== undefined ? (
        <>
          <ConsentEditor
            key={`${opened.data.id}-${newest?.version ?? 0}`}
            organisationId={organisationId}
            campId={campId}
            consentId={opened.data.id}
            initial={draftOf(newest ?? null)}
            nextVersion={nextVersion}
            canWrite={canWrite}
            onSaved={openAfterSave}
          />
          <ConsentVersions versions={opened.data.versions} />
        </>
      ) : null}
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      <p className="max-w-3xl text-muted-foreground">{t('consents.intro')}</p>
      {consents.isError ? <p className="text-sm text-destructive">{t('consents.loadFailed')}</p> : null}
      {consents.isPending ? (
        <p className="text-muted-foreground">{t('loading')}</p>
      ) : hasNone && !isAdding ? (
        canWrite ? (
          <ConsentStarterPicker highlighted={openStarter} onStartNew={startNew} />
        ) : (
          <EmptyState icon={<FileSignatureIcon aria-hidden="true" />} title={t('consents.none')} />
        )
      ) : list.length === 1 && singleConsent !== undefined && !isAdding ? (
        <div className="flex flex-col gap-4">
          <div className={cn('grid grid-cols-1 items-stretch gap-4', canWrite && 'lg:grid-cols-2')}>
            <ConsentCard consent={singleConsent} />
            {canWrite ? <ConsentStarterPicker highlighted={openStarter} onStartNew={startNew} /> : null}
          </div>
          {editorPane}
        </div>
      ) : (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
          <div className="min-w-0 lg:sticky lg:top-6">
            <ConsentList
              consents={list}
              openId={openId}
              canWrite={canWrite}
              highlightStarter={openStarter && !isAdding}
              onOpen={open}
              onStartNew={startNew}
            />
          </div>
          {editorPane}
        </div>
      )}
    </div>
  );
}
