import { PlusIcon, UserPlusIcon, XIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { Oddil, OddilTurnusVedouci } from '@repo/schema/oddily';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

interface OddilVedouciBarProps {
  oddil: Oddil;
  turnusVedouci: readonly OddilTurnusVedouci[];
  oddilNameById: ReadonlyMap<string, string>;
  canWrite: boolean;
  onAssignVedouci: (vedouciId: string, oddilId: string | null) => void;
}

// Displays assigned Vedoucí chips on an Oddíl column header (read-only for oddily: read,
// with assign/unassign controls for oddily: write; never requires vedouci: read).
export function OddilVedouciBar({
  oddil,
  turnusVedouci,
  oddilNameById,
  canWrite,
  onAssignVedouci,
}: OddilVedouciBarProps) {
  const { t } = useTranslation('oddily');
  const assignedIds = new Set(oddil.vedouci.map(({ id }) => id));
  const candidates = turnusVedouci.filter(({ id }) => !assignedIds.has(id));

  if (!canWrite && oddil.vedouci.length === 0) {
    return null;
  }

  return (
    <div aria-label={t('vedouci.label')} className="flex flex-wrap items-center gap-1">
      {oddil.vedouci.map((person) => {
        const fullName = t('participantName', { first: person.firstName, last: person.lastName });

        return (
          <span
            key={person.id}
            className="inline-flex max-w-full items-center gap-1 rounded-full bg-brand-soft px-2 py-0.5 text-xs font-medium text-brand-text"
          >
            <span className="truncate">{fullName}</span>
            {person.role !== null ? (
              <span className="truncate text-[0.7rem] font-normal text-muted-foreground">{person.role}</span>
            ) : null}
            {canWrite ? (
              <button
                type="button"
                aria-label={t('vedouci.remove', { name: fullName })}
                onClick={() => onAssignVedouci(person.id, null)}
                className="-mr-1 inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-full text-brand-text transition-colors hover:bg-card hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
              >
                <XIcon aria-hidden="true" className="size-3" />
              </button>
            ) : null}
          </span>
        );
      })}

      {canWrite ? (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <button
                type="button"
                aria-label={t('vedouci.add')}
                title={t('vedouci.add')}
                className={
                  oddil.vedouci.length === 0
                    ? 'inline-flex h-6 cursor-pointer items-center gap-1 rounded-full border border-dashed border-border px-2 text-xs font-medium text-muted-foreground transition-colors hover:border-foreground/30 hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring'
                    : 'inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full border border-dashed border-border text-muted-foreground transition-colors hover:border-foreground/30 hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring'
                }
              />
            }
          >
            {oddil.vedouci.length === 0 ? (
              <>
                <UserPlusIcon aria-hidden="true" className="size-3.5" />
                <span>{t('vedouci.add')}</span>
              </>
            ) : (
              <PlusIcon aria-hidden="true" className="size-3.5" />
            )}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="max-h-64 overflow-y-auto">
            {candidates.length === 0 ? (
              <DropdownMenuItem disabled>{t('vedouci.noneAvailable')}</DropdownMenuItem>
            ) : (
              candidates.map((candidate) => {
                const fullName = t('participantName', { first: candidate.firstName, last: candidate.lastName });
                const currentOddilName = candidate.oddilId === null ? undefined : oddilNameById.get(candidate.oddilId);

                return (
                  <DropdownMenuItem key={candidate.id} onClick={() => onAssignVedouci(candidate.id, oddil.id)}>
                    <span className="truncate">
                      {currentOddilName === undefined
                        ? fullName
                        : t('vedouci.inOtherOddil', { name: fullName, oddil: currentOddilName })}
                    </span>
                  </DropdownMenuItem>
                );
              })
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </div>
  );
}
