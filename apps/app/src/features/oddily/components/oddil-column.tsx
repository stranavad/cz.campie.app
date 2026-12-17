import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  EllipsisVerticalIcon,
  GripVerticalIcon,
  PencilIcon,
  Trash2Icon,
} from 'lucide-react';
import type { DragEvent } from 'react';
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
import { readDragPayload, writeDragPayload } from '@/features/oddily/helpers/oddily.helper';
import { cn } from '@/lib/utils';

interface OddilColumnProps {
  oddil: Oddil | null;
  index: number;
  totalOddily: number;
  members: readonly OddilParticipant[];
  participantById: ReadonlyMap<string, OddilParticipant>;
  siblingRegistrationIds: ReadonlySet<string>;
  moveOptions: readonly SelectOption<string>[];
  canWrite: boolean;
  isCollapsed: boolean;
  isDragTarget: boolean;
  draggingParticipantId: string | null;
  draggingColumnId: string | null;
  onToggleCollapse: () => void;
  onOpenDetail: (participant: OddilParticipant) => void;
  onMoveParticipant: (participantId: string, oddilId: string | null) => void;
  onDragParticipantStart: (participantId: string) => void;
  onDragColumnStart: (oddilId: string) => void;
  onDragEnd: () => void;
  onDragOverColumn: (columnKey: string) => void;
  onDragLeaveColumn: (columnKey: string) => void;
  onDropParticipant: (participantId: string, targetOddilId: string | null) => void;
  onDropColumn: (sourceOddilId: string, targetOddilId: string) => void;
  onRename?: (oddil: Oddil) => void;
  onDelete?: (oddil: Oddil) => void;
  onShiftOrder?: (oddilId: string, direction: -1 | 1) => void;
  vedouciEnabled?: boolean;
  turnusVedouci?: readonly OddilTurnusVedouci[];
  oddilNameById?: ReadonlyMap<string, string>;
  onAssignVedouci?: (vedouciId: string, oddilId: string | null) => void;
}

export function OddilColumn({
  oddil,
  index,
  totalOddily,
  members,
  participantById,
  siblingRegistrationIds,
  moveOptions,
  canWrite,
  isCollapsed,
  isDragTarget,
  draggingParticipantId,
  draggingColumnId,
  onToggleCollapse,
  onOpenDetail,
  onMoveParticipant,
  onDragParticipantStart,
  onDragColumnStart,
  onDragEnd,
  onDragOverColumn,
  onDragLeaveColumn,
  onDropParticipant,
  onDropColumn,
  onRename,
  onDelete,
  onShiftOrder,
  vedouciEnabled = false,
  turnusVedouci = [],
  oddilNameById,
  onAssignVedouci,
}: OddilColumnProps) {
  const { t } = useTranslation('oddily');
  const columnKey = oddil?.id ?? '__unassigned__';
  const title = oddil?.name ?? t('unassigned');
  const isUnassigned = oddil === null;
  const isDraggingSelf = oddil !== null && draggingColumnId === oddil.id;

  const handleDragOver = (event: DragEvent<HTMLElement>) => {
    if (!canWrite) {
      return;
    }

    if (draggingColumnId !== null && (isUnassigned || draggingColumnId === oddil?.id)) {
      return;
    }

    if (draggingParticipantId !== null && members.some((member) => member.id === draggingParticipantId)) {
      return;
    }

    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    onDragOverColumn(columnKey);
  };

  const handleDragLeave = (event: DragEvent<HTMLElement>) => {
    if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
      onDragLeaveColumn(columnKey);
    }
  };

  const handleDrop = (event: DragEvent<HTMLElement>) => {
    if (!canWrite) {
      return;
    }

    event.preventDefault();
    const payload = readDragPayload(event.dataTransfer);
    onDragEnd();

    if (payload === null) {
      return;
    }

    if (payload.kind === 'participant') {
      onDropParticipant(payload.participantId, oddil?.id ?? null);
    } else if (payload.kind === 'column' && oddil !== null && payload.oddilId !== oddil.id) {
      onDropColumn(payload.oddilId, oddil.id);
    }
  };

  const handleColumnDragStart = (event: DragEvent<HTMLButtonElement>) => {
    if (!canWrite || oddil === null) {
      return;
    }

    writeDragPayload(event.dataTransfer, { kind: 'column', oddilId: oddil.id });
    onDragColumnStart(oddil.id);
  };

  return (
    <section
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={cn(
        'flex w-80 shrink-0 flex-col rounded-3xl border transition-[border-color,background-color,opacity]',
        isUnassigned ? 'sticky left-1 z-10 border-border bg-muted' : 'border-border bg-card',
        isDragTarget && 'border-brand bg-brand-soft ring-2 ring-brand',
        isDraggingSelf && 'opacity-50',
      )}
    >
      <header className="flex flex-col gap-2 border-b border-border-subtle px-4 py-3.5">
        <div className="flex items-center gap-1.5">
          {canWrite && oddil !== null ? (
            <button
              type="button"
              draggable
              aria-label={t('column.dragHandle', { name: title })}
              onDragStart={handleColumnDragStart}
              onDragEnd={onDragEnd}
              className="flex size-8 shrink-0 cursor-grab items-center justify-center rounded-xl text-subtle-foreground transition-colors hover:bg-muted hover:text-foreground active:cursor-grabbing"
            >
              <GripVerticalIcon aria-hidden="true" className="size-4" />
            </button>
          ) : null}

          <button
            type="button"
            aria-expanded={!isCollapsed}
            aria-label={t(isCollapsed ? 'column.expand' : 'column.collapse', { name: title })}
            onClick={onToggleCollapse}
            className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-xl py-1 text-left outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {isCollapsed ? (
              <ChevronRightIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
            ) : (
              <ChevronDownIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
            )}
            <h2 className="truncate font-display text-base font-bold text-foreground">{title}</h2>
          </button>

          <Badge variant={isUnassigned && members.length > 0 ? 'warning' : 'neutral'} className="tabular-nums">
            {members.length}
          </Badge>

          {canWrite && oddil !== null ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t('column.actions', { name: title })}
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
                    <ArrowLeftIcon aria-hidden="true" />
                    {t('column.moveLeft')}
                  </DropdownMenuItem>
                ) : null}
                {index < totalOddily - 1 ? (
                  <DropdownMenuItem onClick={() => onShiftOrder?.(oddil.id, 1)}>
                    <ArrowRightIcon aria-hidden="true" />
                    {t('column.moveRight')}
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
        </div>

        <OddilStatsBar members={members} />

        {vedouciEnabled && oddil !== null && oddilNameById !== undefined && onAssignVedouci !== undefined ? (
          <OddilVedouciBar
            oddil={oddil}
            turnusVedouci={turnusVedouci}
            oddilNameById={oddilNameById}
            canWrite={canWrite}
            onAssignVedouci={onAssignVedouci}
          />
        ) : null}
      </header>

      {isCollapsed ? null : (
        <div className="flex min-h-28 flex-1 flex-col gap-2.5 p-3">
          {members.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">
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
                enableDrag
                isDragging={draggingParticipantId === participant.id}
                moveOptions={moveOptions}
                onOpenDetail={onOpenDetail}
                onMove={onMoveParticipant}
                onDragStart={onDragParticipantStart}
                onDragEnd={onDragEnd}
              />
            ))
          )}
        </div>
      )}
    </section>
  );
}
