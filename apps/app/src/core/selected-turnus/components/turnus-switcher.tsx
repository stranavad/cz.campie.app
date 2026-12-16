import { useTranslation } from 'react-i18next';

import { Select } from '@/components/ui/select';
import { useSelectedTurnus } from '@/core/selected-turnus/hooks/use-selected-turnus.hook';
import { useTurnusOptionLabel } from '@/core/selected-turnus/hooks/use-turnus-option-label.hook';

// The Selected Turnus in the admin sidebar, above the Turnus-scoped navigation group; gated on any
// Turnus-scoped read permission and hidden when the Organisation has no Turnusy. The closed trigger shows
// the Turnus name with its Camp and year; the list adds the start date.
export function TurnusSwitcher() {
  const { t } = useTranslation();
  const { turnusy, turnusId, selectTurnus } = useSelectedTurnus();
  const optionLabel = useTurnusOptionLabel();
  const current = turnusy.find((turnus) => turnus.id === turnusId);

  if (current === undefined) {
    return null;
  }

  return (
    <Select
      variant="sidebar"
      aria-label={t('selectedTurnus.label')}
      value={current.id}
      onValueChange={selectTurnus}
      options={turnusy.map((turnus) => ({ value: turnus.id, label: optionLabel(turnus) }))}
    >
      <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-brand" />
      <span className="flex min-w-0 flex-1 flex-col leading-tight">
        <span className="truncate text-sm font-semibold text-foreground">{current.name}</span>
        <span className="truncate text-xs text-muted-foreground">
          {t('selectedTurnus.context', { camp: current.campName, year: current.startDate.slice(0, 4) })}
        </span>
      </span>
    </Select>
  );
}
