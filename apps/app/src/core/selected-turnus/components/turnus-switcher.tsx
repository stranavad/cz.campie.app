import { useTranslation } from 'react-i18next';

import { Select } from '@/components/ui/select';
import { useSelectedTurnus } from '@/core/selected-turnus/hooks/use-selected-turnus.hook';
import { useTurnusOptionLabel } from '@/core/selected-turnus/hooks/use-turnus-option-label.hook';

interface TurnusSwitcherProps {
  compact?: boolean;
}

// The Selected Turnus in the admin sidebar (and compact pill in the mobile top bar); gated on any
// Turnus-scoped read permission and hidden when the Organisation has no Turnusy.
export function TurnusSwitcher({ compact = false }: TurnusSwitcherProps) {
  const { t } = useTranslation();
  const { turnusy, turnusId, selectTurnus } = useSelectedTurnus();
  const optionLabel = useTurnusOptionLabel();
  const current = turnusy.find((turnus) => turnus.id === turnusId);

  if (current === undefined) {
    return null;
  }

  return (
    <Select
      variant={compact ? 'chip' : 'sidebar'}
      aria-label={t('selectedTurnus.label')}
      value={current.id}
      onValueChange={selectTurnus}
      options={turnusy.map((turnus) => ({ value: turnus.id, label: optionLabel(turnus) }))}
      className={compact ? 'max-w-1/2 min-w-0' : undefined}
    >
      <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-brand" />
      {compact ? (
        <span className="min-w-0 truncate">{current.name}</span>
      ) : (
        <span className="flex min-w-0 flex-1 flex-col leading-tight">
          <span className="truncate text-sm font-semibold text-foreground">{current.name}</span>
          <span className="truncate text-xs text-muted-foreground">
            {t('selectedTurnus.context', { camp: current.campName, year: current.startDate.slice(0, 4) })}
          </span>
        </span>
      )}
    </Select>
  );
}
