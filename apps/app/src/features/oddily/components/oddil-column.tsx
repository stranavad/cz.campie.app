import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  EllipsisVerticalIcon,
  GripVerticalIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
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
  collapseMode?: 'vertical' | 'rail';
  fillWidth?: boolean;
  maxBodyHeight?: boolean;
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
  collapseMode = 'vertical',
  fillWidth = false,
  maxBodyHeight = false,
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

  if (collapseMode === 'rail' && isCollapsed) {
    return (
      <section
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={cn(
          'flex w-12 shrink-0 flex-col items-center rounded-3xl border transition-[border-color,background-color,opacity]',
          isUnassigned ? 'border-border bg-muted' : 'border-border bg-card',
          isDragTarget && 'border-brand bg-brand-soft ring-2 ring-brand',
          isDraggingSelf && 'opacity-50',
        )}
      >
        <button
          type="button"
          aria-expanded={false}
          aria-label={t('column.expand', { name: title })}
          title={t('column.expand', { name: title })}
          onClick={onToggleCollapse}
          className="flex min-h-44 w-full cursor-pointer flex-col items-center gap-2.5 rounded-3xl px-1.5 py-3 outline-none transition-colors hover:bg-muted/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {isUnassigned ? (
            <PanelLeftOpenIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          ) : (
            <ChevronRightIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          )}
          <Badge variant={isUnassigned && members.length > 0 ? 'warning' : 'neutral'} className="px-1.5 tabular-nums">
            {members.length}
          </Badge>
          <span className="max-h-44 rotate-180 truncate font-display text-sm font-bold text-foreground [writing-mode:vertical-rl]">
            {title}
          </span>
        </button>
      </section>
    );
  }

  return (
    <section
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={cn(
        'flex flex-col rounded-3xl border transition-[border-color,background-color,opacity]',
        fillWidth ? 'w-full min-w-0' : 'w-64 shrink-0',
        isUnassigned ? 'border-border bg-muted' : 'border-border bg-card',
        isDragTarget && 'border-brand bg-brand-soft ring-2 ring-brand',
        isDraggingSelf && 'opacity-50',
      )}
    >
      <header className={cn('flex flex-col gap-1.5 px-3 py-2.5', !isCollapsed && 'border-b border-border-subtle')}>
        <div className="flex items-center gap-1">
          {canWrite && oddil !== null ? (
            <button
              type="button"
              draggable
              aria-label={t('column.dragHandle', { name: title })}
              onDragStart={handleColumnDragStart}
              onDragEnd={onDragEnd}
              className="flex size-7 shrink-0 cursor-grab items-center justify-center rounded-xl text-subtle-foreground transition-colors hover:bg-muted hover:text-foreground active:cursor-grabbing"
            >
              <GripVerticalIcon aria-hidden="true" className="size-4" />
            </button>
          ) : null}

          <button
            type="button"
            aria-expanded={!isCollapsed}
            aria-label={t(isCollapsed ? 'column.expand' : 'column.collapse', { name: title })}
            title={t(isCollapsed ? 'column.expand' : 'column.collapse', { name: title })}
            onClick={onToggleCollapse}
            className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-xl py-1 text-left outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {isUnassigned ? (
              <PanelLeftCloseIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
            ) : collapseMode === 'rail' ? (
              <ChevronLeftIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
            ) : isCollapsed ? (
              <ChevronRightIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
            ) : (
              <ChevronDownIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
            )}
            <h2 className="truncate font-display text-[15px] font-bold text-foreground">{title}</h2>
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
        <div
          className={cn(
            'flex min-h-24 flex-1 flex-col gap-2 p-2.5',
            maxBodyHeight && 'max-h-[calc(100dvh-13rem)] overflow-y-auto',
          )}
        >
          {members.length === 0 ? (
            <p className="py-5 text-center text-xs text-muted-foreground">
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
