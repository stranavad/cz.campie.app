import { useTranslation } from 'react-i18next';

import { Badge } from '@/components/ui/badge';
import { useFormContext } from '@/core/form/form.context';

// Subtle inline badge rendered next to a section title while the enclosing form has unsaved edits.
export function UnsavedBadge() {
  const { t } = useTranslation();
  const form = useFormContext();

  return (
    <form.Subscribe selector={(state) => !state.isDefaultValue}>
      {(isDirty) => (isDirty ? <Badge variant="warning">{t('unsaved.badge')}</Badge> : null)}
    </form.Subscribe>
  );
}
