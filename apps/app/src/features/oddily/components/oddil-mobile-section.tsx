import {
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  EllipsisVerticalIcon,
  PencilIcon,
  Trash2Icon,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { Oddil, OddilParticipant, OddilTurnusVedouci } from '@repo/schema/oddily';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { SelectOption } from '@/components/ui/select';
import { OddilStatsBar } from '@/features/oddily/components/oddil-stats-bar';
import { OddilVedouciBar } from '@/features/oddily/components/oddil-vedouci-bar';
import { ParticipantCard } from '@/features/oddily/components/participant-card';
import { cn } from '@/lib/utils';

interface OddilMobileSectionProps {
  oddil: Oddil | null;
  index: number;
  totalOddily: number;
  members: readonly OddilParticipant[];
  participantById: ReadonlyMap<string, OddilParticipant>;
  siblingRegistrationIds: ReadonlySet<string>;
  moveOptions: readonly SelectOption<string>[];
  canWrite: boolean;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  onOpenDetail: (participant: OddilParticipant) => void;
  onMoveParticipant: (participantId: string, oddilId: string | null) => void;
  onRename?: (oddil: Oddil) => void;
  onDelete?: (oddil: Oddil) => void;
  onShiftOrder?: (oddilId: string, direction: -1 | 1) => void;
  vedouciEnabled?: boolean;
  turnusVedouci?: readonly OddilTurnusVedouci[];
  oddilNameById?: ReadonlyMap<string, string>;
  onAssignVedouci?: (vedouciId: string, oddilId: string | null) => void;
}

// Phone (< md) stacked collapsible section: pickers-only, zero drag-and-drop.
export function OddilMobileSection({
  oddil,
  index,
  totalOddily,
  members,
  participantById,
  siblingRegistrationIds,
  moveOptions,
  canWrite,
  isCollapsed,
  onToggleCollapse,
  onOpenDetail,
  onMoveParticipant,
  onRename,
  onDelete,
  onShiftOrder,
  vedouciEnabled = false,
  turnusVedouci = [],
  oddilNameById,
  onAssignVedouci,
}: OddilMobileSectionProps) {
  const { t } = useTranslation('oddily');
  const title = oddil?.name ?? t('unassigned');
  const isUnassigned = oddil === null;

  return (
    <section className={cn('flex flex-col rounded-3xl border border-border', isUnassigned ? 'bg-muted/45' : 'bg-card')}>
      <header className="flex items-start gap-2 px-4 py-3">
        <button
          type="button"
          aria-expanded={!isCollapsed}
          aria-label={t(isCollapsed ? 'column.expand' : 'column.collapse', { name: title })}
          onClick={onToggleCollapse}
          className="flex min-h-11 min-w-0 flex-1 cursor-pointer flex-col justify-center gap-1 rounded-xl text-left outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <div className="flex items-center gap-2">
            {isCollapsed ? (
              <ChevronRightIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
            ) : (
              <ChevronDownIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
            )}
            <h2 className="truncate font-display text-base font-bold text-foreground">{title}</h2>
            <Badge variant={isUnassigned && members.length > 0 ? 'warning' : 'neutral'} className="tabular-nums">
              {members.length}
            </Badge>
          </div>
          <div className="pl-6">
            <OddilStatsBar members={members} />
          </div>
        </button>

        {canWrite && oddil !== null ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={t('column.actions', { name: title })}
                  className="shrink-0"
                />
              }
            >
              <EllipsisVerticalIcon aria-hidden="true" className="size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => onRename?.(oddil)}>
                <PencilIcon aria-hidden="true" />
                {t('column.rename')}
              </DropdownMenuItem>
              {index > 0 ? (
                <DropdownMenuItem onClick={() => onShiftOrder?.(oddil.id, -1)}>
                  <ArrowUpIcon aria-hidden="true" />
                  {t('column.moveUp')}
                </DropdownMenuItem>
              ) : null}
              {index < totalOddily - 1 ? (
                <DropdownMenuItem onClick={() => onShiftOrder?.(oddil.id, 1)}>
                  <ArrowDownIcon aria-hidden="true" />
                  {t('column.moveDown')}
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onClick={() => onDelete?.(oddil)}>
                <Trash2Icon aria-hidden="true" />
                {t('column.delete')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </header>

      {vedouciEnabled && oddil !== null && oddilNameById !== undefined && onAssignVedouci !== undefined ? (
        <div className="px-4 pb-3">
          <OddilVedouciBar
            oddil={oddil}
            turnusVedouci={turnusVedouci}
            oddilNameById={oddilNameById}
            canWrite={canWrite}
            onAssignVedouci={onAssignVedouci}
          />
        </div>
      ) : null}

      {isCollapsed ? null : (
        <div className="flex flex-col gap-2.5 border-t border-border-subtle p-3">
          {members.length === 0 ? (
            <p className="py-4 text-center text-xs text-muted-foreground">
              {isUnassigned ? t('emptyUnassigned') : t('emptyColumn')}
            </p>
          ) : (
            members.map((participant) => (
              <ParticipantCard
                key={participant.id}
                participant={participant}
                participantById={participantById}
                isSibling={siblingRegistrationIds.has(participant.registrationId)}
                canWrite={canWrite}
                enableDrag={false}
                isDragging={false}
                moveOptions={moveOptions}
                onOpenDetail={onOpenDetail}
                onMove={onMoveParticipant}
              />
            ))
          )}
        </div>
      )}
    </section>
  );
}
