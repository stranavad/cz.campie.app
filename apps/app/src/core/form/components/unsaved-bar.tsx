import { useFormContext } from '@/core/form/form.context';
import { useUnsavedEntry } from '@/core/unsaved';

interface UnsavedBarRegistrationProps {
  id?: string;
  label?: string;
  saveLabel?: string;
  isDirty: boolean;
  isSaving: boolean;
  onSave: () => void | Promise<unknown>;
  onDiscard: () => void;
}

function UnsavedBarRegistration(props: UnsavedBarRegistrationProps) {
  useUnsavedEntry(props);

  return null;
}

export interface UnsavedBarProps {
  id?: string;
  label?: string;
  saveLabel?: string;
}

// Registers the enclosing TanStack Form with the layout's floating UnsavedDock whenever its values differ
// from defaultValues. Includes a hidden submit button so pressing Enter inside a form input still submits.
export function UnsavedBar({ id, label, saveLabel }: UnsavedBarProps) {
  const form = useFormContext();

  return (
    <>
      <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      <form.Subscribe selector={(state) => ({ isDirty: !state.isDefaultValue, isSubmitting: state.isSubmitting })}>
        {({ isDirty, isSubmitting }) => (
          <UnsavedBarRegistration
            id={id}
            label={label}
            saveLabel={saveLabel}
            isDirty={isDirty}
            isSaving={isSubmitting}
            onSave={() => form.handleSubmit()}
            onDiscard={() => form.reset()}
          />
        )}
      </form.Subscribe>
    </>
  );
}
