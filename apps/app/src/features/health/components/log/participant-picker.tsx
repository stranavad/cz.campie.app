import { AlertTriangleIcon, ShieldAlertIcon, UserRoundIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { TurnusHealthRecordItem } from '@repo/schema/health';

import { SearchInput } from '@/components/search-input';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { matchesParticipantSearch } from '@/features/health/helpers/health-triage.helper';

interface ParticipantPickerProps {
  participants: readonly TurnusHealthRecordItem[];
  selectedId: string | null;
  onSelect: (participantId: string | null) => void;
  disabled?: boolean;
}

// Fast searchable Participant picker for 30-second mobile incident and Tick logging (matches name or Oddíl).
export function ParticipantPicker({ participants, selectedId, onSelect, disabled = false }: ParticipantPickerProps) {
  const { t } = useTranslation('health');
  const [query, setQuery] = useState('');

  const selected =
    selectedId === null ? null : (participants.find((item) => item.participantId === selectedId) ?? null);

  if (selected !== null) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-brand bg-brand-soft px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <UserRoundIcon aria-hidden="true" className="size-4 shrink-0 text-brand-text" />
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
            <span className="font-bold break-words">
              {selected.lastName} {selected.firstName}
            </span>
            {selected.ageOnStart === null ? null : (
              <span className="text-xs text-muted-foreground">{t('age', { count: selected.ageOnStart })}</span>
            )}
            {selected.oddil === null ? null : (
              <span className="text-xs text-muted-foreground">{t('oddilTag', { oddil: selected.oddil })}</span>
            )}
          </div>
        </div>
        {disabled ? null : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setQuery('');
              onSelect(null);
            }}
          >
            {t('log.picker.change')}
          </Button>
        )}
      </div>
    );
  }

  const filtered = participants.filter((item) => matchesParticipantSearch(item, query));

  return (
    <div className="flex flex-col gap-2">
      <SearchInput
        value={query}
        placeholder={t('log.picker.searchPlaceholder')}
        onChange={(event) => setQuery(event.target.value)}
      />
      {filtered.length === 0 ? (
        <p className="rounded-2xl border border-border-subtle bg-muted/40 px-3.5 py-4 text-center text-sm text-muted-foreground">
          {t('log.picker.empty')}
        </p>
      ) : (
        <ul className="flex max-h-56 flex-col gap-1.5 overflow-y-auto rounded-2xl border border-border bg-background p-1.5">
          {filtered.map((item) => (
            <li key={item.participantId}>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onSelect(item.participantId)}
                className="flex min-h-11 w-full cursor-pointer flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2 text-left transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                  <span className="font-semibold">
                    {item.lastName} {item.firstName}
                  </span>
                  {item.oddil === null ? null : (
                    <span className="text-xs text-muted-foreground">{t('oddilTag', { oddil: item.oddil })}</span>
                  )}
                </span>
                <span className="flex flex-wrap items-center gap-1">
                  {item.flags.hasEpipen ? (
                    <Badge variant="danger">
                      <ShieldAlertIcon aria-hidden="true" className="size-3" />
                      {t('badges.epipen')}
                    </Badge>
                  ) : null}
                  {item.flags.hasCave ? (
                    <Badge variant="danger">
                      <AlertTriangleIcon aria-hidden="true" className="size-3" />
                      {t('badges.cave')}
                    </Badge>
                  ) : null}
                  {item.flags.hasAllergies ? <Badge variant="warning">{t('badges.allergies')}</Badge> : null}
                  {item.flags.hasMedications ? <Badge variant="warning">{t('badges.medications')}</Badge> : null}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
