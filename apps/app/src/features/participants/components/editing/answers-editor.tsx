import { useTranslation } from 'react-i18next';

import type { Answers, FormDefinition } from '@repo/schema/form-engine';

import { Button } from '@/components/ui/button';
import { RegistrationField } from '@/core/registration-form';
import { useUnsavedEntry } from '@/core/unsaved';
import { PriceChangePreview } from '@/features/participants/components/editing/price-change-preview';
import {
  useAnswersEditor,
  type AnswersEditorTarget,
} from '@/features/participants/components/editing/use-answers-editor.hook';

interface AnswersEditorProps {
  organisationId: string;
  registrationId: string;
  definition: FormDefinition;
  target: AnswersEditorTarget;
  label?: string;
  initial: Answers;
  // Whether health data may be answered here, which takes Health write.
  withHealth: boolean;
}

// Answers to a form's fields of one scope (or a new Participant), with live price-impact preview before saving.
// Edit scopes save through the floating UnsavedDock; adding a Participant keeps an inline submit button.
export function AnswersEditor({ label, ...props }: AnswersEditorProps) {
  const { t } = useTranslation('participants');
  const editor = useAnswersEditor(props);
  const entryId =
    props.target.kind === 'participant'
      ? `answers-${props.registrationId}-${props.target.participantId}`
      : `answers-${props.registrationId}-${props.target.kind}`;

  useUnsavedEntry({
    id: entryId,
    label,
    isDirty: !editor.isAdd && editor.hasChanges,
    isSaving: editor.isSaving,
    canSave: editor.canSave,
    onSave: editor.save,
    onDiscard: editor.discard,
  });

  return (
    <div className="flex flex-col gap-4">
      {editor.fields.map((field) => (
        <RegistrationField
          key={field.key}
          field={field}
          value={editor.answers[field.key]}
          message={editor.fieldError(field.key)}
          onChange={(value) => editor.setAnswer(field.key, value)}
        />
      ))}
      {editor.preview === null ? null : <PriceChangePreview change={editor.preview} isStale={editor.isPreviewStale} />}
      {editor.isPreviewError ? (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
          <span>{t('edit.pricePreviewFailed')}</span>
          <Button type="button" variant="outline" size="sm" onClick={editor.retryPreview}>
            {t('edit.retryPreview')}
          </Button>
        </div>
      ) : null}
      {editor.generalError === null ? null : (
        <p role="alert" className="text-sm text-destructive">
          {editor.generalError}
        </p>
      )}
      {editor.isAdd ? (
        <Button type="button" size="sm" className="self-start" disabled={!editor.canSave} onClick={editor.save}>
          {t('edit.save')}
        </Button>
      ) : null}
    </div>
  );
}
