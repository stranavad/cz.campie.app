import type { HealthForm } from '@repo/schema/health';

import { useUnsavedEntry } from '@/core/unsaved';
import { HealthBuiltInSectionsCard } from '@/features/camps/components/health-form-section/health-built-in-sections-card';
import { HealthCustomFieldEditor } from '@/features/camps/components/health-form-section/health-custom-field-editor';
import { HealthFormPreview } from '@/features/camps/components/health-form-section/health-form-preview';
import { HealthFormPublishBar } from '@/features/camps/components/health-form-section/health-form-publish-bar';
import { HealthFormSettingsCard } from '@/features/camps/components/health-form-section/health-form-settings-card';
import { HealthStandardFieldsCard } from '@/features/camps/components/health-form-section/health-standard-fields-card';
import { useHealthFormBuilder } from '@/features/camps/components/health-form-section/use-health-form-builder.hook';
import { CustomFieldsCard } from '@/features/camps/components/registration-form-section/custom-fields-card';

interface HealthFormBuilderProps {
  organisationId: string;
  campId: string;
  form: HealthForm;
  canWrite: boolean;
}

// Health record configuration builder: standard fields, Medications/Attachments sections and custom questions
// on the left; lead days & lock explanation or the selected custom question editor on the right.
export function HealthFormBuilder({ organisationId, campId, form, canWrite }: HealthFormBuilderProps) {
  const builder = useHealthFormBuilder(organisationId, campId, form);
  const { selected } = builder;

  useUnsavedEntry({
    id: `health-form-builder-${campId}`,
    isDirty: canWrite && builder.isEdited,
    isSaving: builder.isSaving,
    hideBar: true,
    onSave: builder.save,
  });

  return (
    <div className="flex flex-col gap-4">
      {builder.isPreviewing ? <HealthFormPreview definition={builder.definition} /> : null}
      <div className="grid items-start gap-4 lg:grid-cols-5">
        <div className="flex min-w-0 flex-col gap-3 lg:col-span-3">
          <HealthStandardFieldsCard
            definition={builder.definition}
            canWrite={canWrite}
            onChange={builder.setStandardField}
          />
          <HealthBuiltInSectionsCard
            medications={builder.definition.medications}
            attachments={builder.definition.attachments}
            canWrite={canWrite}
            onMedicationsChange={builder.setMedications}
            onAttachmentsChange={builder.setAttachments}
          />
          <CustomFieldsCard
            fields={builder.definition.custom}
            selectedId={selected?.id ?? null}
            canWrite={canWrite}
            newType={builder.newType}
            onSelect={builder.select}
            onNewTypeChange={builder.setNewType}
            onAdd={builder.addField}
          />
        </div>
        <div className="min-w-0 lg:sticky lg:top-6 lg:col-span-2">
          {selected === null ? (
            <HealthFormSettingsCard
              completeByDaysInput={builder.completeByDaysInput}
              canWrite={canWrite}
              onChange={builder.setCompleteByDaysInput}
            />
          ) : (
            <HealthCustomFieldEditor
              key={selected.id}
              field={selected}
              canWrite={canWrite}
              onChange={builder.updateField}
              onRemove={() => builder.removeField(selected.id)}
              onMove={(by) => builder.moveField(selected.id, by)}
              onDone={() => builder.select(null)}
            />
          )}
        </div>
      </div>
      <HealthFormPublishBar
        latest={form.latest}
        impact={form.impact}
        isEdited={builder.isEdited}
        hasChanges={builder.hasChanges}
        hasDefinitionChanges={builder.hasDefinitionChanges}
        status={builder.status}
        canWrite={canWrite}
        isSaving={builder.isSaving}
        isPreviewing={builder.isPreviewing}
        isConfirmingPublish={builder.isConfirmingPublish}
        onConfirmingPublishChange={builder.setConfirmingPublish}
        onSave={builder.save}
        onRequestPublish={builder.requestPublish}
        onConfirmPublish={builder.confirmPublish}
        onDiscard={builder.discard}
        onTogglePreview={builder.togglePreview}
      />
    </div>
  );
}
