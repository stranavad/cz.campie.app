import { createFormHook } from '@tanstack/react-form';

import { CheckboxField } from '@/core/form/components/checkbox-field';
import { CodeField } from '@/core/form/components/code-field';
import { DateField } from '@/core/form/components/date-field';
import { DateTimeField } from '@/core/form/components/date-time-field';
import { SelectField } from '@/core/form/components/select-field';
import { SubmitButton } from '@/core/form/components/submit-button';
import { TextAreaField } from '@/core/form/components/text-area-field';
import { TextField } from '@/core/form/components/text-field';
import { UnsavedBadge } from '@/core/form/components/unsaved-badge';
import { UnsavedBar } from '@/core/form/components/unsaved-bar';
import { fieldContext, formContext } from '@/core/form/form.context';

// Register new form components here to use them as `field.X` / `form.X`.
export const { useAppForm, withForm } = createFormHook({
  fieldContext,
  formContext,
  fieldComponents: { TextField, TextAreaField, CheckboxField, SelectField, DateField, DateTimeField, CodeField },
  formComponents: { SubmitButton, UnsavedBar, UnsavedBadge },
});
