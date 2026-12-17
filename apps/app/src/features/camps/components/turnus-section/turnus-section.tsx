import { CalendarRangeIcon, PlusIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { EmptyState } from '@/components/empty-state';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { TurnusCleanupCard } from '@/features/camps/components/turnus-section/turnus-cleanup-card';
import { TurnusForm } from '@/features/camps/components/turnus-section/turnus-form';
import { TurnusRow } from '@/features/camps/components/turnus-section/turnus-row';
import { useTurnusSection } from '@/features/camps/components/turnus-section/use-turnus-section.hook';

interface TurnusSectionProps {
  organisationId: string;
  campId: string;
  canWrite: boolean;
  isOwner: boolean;
}

// A Camp's Turnusy: when there is only one (the common case), its summary bar sits above the full-width
// settings; with several, a narrow left rail switches between them beside the wide editor.
export function TurnusSection({ organisationId, campId, canWrite, isOwner }: TurnusSectionProps) {
  const { t } = useTranslation('camps');
  const {
    turnusy,
    list,
    editorRef,
    isAdding,
    activeTurnus,
    activeTurnusId,
    select,
    selectAfterSave,
    add,
    cancelNew,
    removalOf,
    removalFailed,
    removalErrorCode,
  } = useTurnusSection(organisationId, campId);

  if (turnusy.isPending) {
    return <p className="text-muted-foreground">{t('loading')}</p>;
  }

  if (turnusy.isError) {
    return <Alert variant="danger">{t('error')}</Alert>;
  }

  const removalAlert = removalFailed ? (
    <Alert variant="danger" role="alert">
      {removalErrorCode === null ? t('failure') : t(`turnus.removeErrors.${removalErrorCode}`)}
    </Alert>
  ) : null;

  if (!canWrite) {
    if (list.length === 0) {
      return <EmptyState icon={<CalendarRangeIcon aria-hidden="true" />} title={t('turnus.empty')} />;
    }

    return (
      <ul className="flex flex-col gap-3">
        {list.map((turnus) => (
          <TurnusRow key={turnus.id} turnus={turnus} />
        ))}
      </ul>
    );
  }

  if (list.length === 0) {
    if (!isAdding) {
      return (
        <EmptyState
          icon={<CalendarRangeIcon aria-hidden="true" />}
          title={t('turnus.empty')}
          action={
            <Button type="button" onClick={add}>
              <PlusIcon aria-hidden="true" />
              {t('turnus.add')}
            </Button>
          }
        />
      );
    }

    return (
      <TurnusForm
        key="new"
        organisationId={organisationId}
        campId={campId}
        turnusId={null}
        turnus={null}
        removal={null}
        onSaved={selectAfterSave}
        onCancel={cancelNew}
      />
    );
  }

  const editor = (
    <div ref={editorRef} className="flex min-w-0 scroll-mt-4 flex-col gap-4">
      <TurnusForm
        key={activeTurnusId ?? 'new'}
        organisationId={organisationId}
        campId={campId}
        turnusId={activeTurnusId}
        turnus={activeTurnus}
        removal={removalOf(activeTurnusId)}
        onSaved={selectAfterSave}
        onCancel={isAdding ? cancelNew : undefined}
      />
      {isOwner && activeTurnusId !== null ? (
        <TurnusCleanupCard key={activeTurnusId} organisationId={organisationId} turnusId={activeTurnusId} />
      ) : null}
    </div>
  );

  const [singleTurnus] = list;

  if (list.length === 1 && singleTurnus !== undefined && !isAdding) {
    return (
      <div className="flex flex-col gap-4">
        <TurnusRow
          turnus={singleTurnus}
          action={
            <Button type="button" variant="outline" size="sm" onClick={add}>
              <PlusIcon aria-hidden="true" />
              {t('turnus.add')}
            </Button>
          }
        />
        {removalAlert}
        {editor}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-3 lg:sticky lg:top-6">
        <ul className="flex flex-col gap-2.5">
          {list.map((turnus) => (
            <TurnusRow
              key={turnus.id}
              turnus={turnus}
              layout="compact"
              isEditing={!isAdding && activeTurnusId === turnus.id}
              onEdit={() => select(turnus.id)}
            />
          ))}
        </ul>
        {removalAlert}
        {isAdding ? null : (
          <Button type="button" variant="dashed" size="lg" className="rounded-2xl" onClick={add}>
            <PlusIcon aria-hidden="true" />
            {t('turnus.add')}
          </Button>
        )}
      </div>
      {editor}
    </div>
  );
}
