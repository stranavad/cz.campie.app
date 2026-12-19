import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { summarizeFriendLinks, type Oddil, type OddilParticipant } from '@repo/schema/oddily';

import { membershipAllows, useCurrentMembership } from '@/core/account';
import { useSelectedTurnus } from '@/core/selected-turnus';
import {
  useAssignParticipantMutation,
  useAssignVedouciMutation,
  useCreateOddilMutation,
  useDeleteOddilMutation,
  useOddilyBoardQuery,
  useReorderOddilyMutation,
  useUpdateOddilMutation,
} from '@/features/oddily/api/oddily.queries';
import {
  buildBoardIndex,
  oddilIdToSelectValue,
  readOddilErrorCode,
  reorderIds,
  UNASSIGNED_COLUMN_ID,
} from '@/features/oddily/helpers/oddily.helper';
import { toast } from '@/lib/toast';

export type OddilyViewMode = 'grid' | 'board';

export function useOddilyPage() {
  const { t } = useTranslation('oddily');
  const { t: tCommon } = useTranslation();
  const { isSignedOut, isLoading: isMembershipLoading, membership } = useCurrentMembership();
  const { turnusId, turnusy, isPending: isTurnusPending } = useSelectedTurnus();

  const organisationId = membership?.organisation.id ?? '';
  const canRead = membershipAllows(membership, 'oddily', 'read');
  const canWrite = membershipAllows(membership, 'oddily', 'write');
  const hasHealthAccess = membershipAllows(membership, 'health', 'read');
  const selectedTurnus = turnusy.find((item) => item.id === turnusId);
  const isModuleEnabled = selectedTurnus?.hasOddily === true;

  const boardQuery = useOddilyBoardQuery(organisationId, turnusId, canRead && isModuleEnabled);
  const createMutation = useCreateOddilMutation(organisationId, turnusId ?? '');
  const updateMutation = useUpdateOddilMutation(organisationId, turnusId ?? '');
  const reorderMutation = useReorderOddilyMutation(organisationId, turnusId ?? '');
  const deleteMutation = useDeleteOddilMutation(organisationId, turnusId ?? '');
  const assignMutation = useAssignParticipantMutation(organisationId, turnusId ?? '');
  const assignVedouciMutation = useAssignVedouciMutation(organisationId, turnusId ?? '');

  const [syncedTurnusId, setSyncedTurnusId] = useState<string | null>(turnusId);
  const [viewMode, setViewMode] = useState<OddilyViewMode>('grid');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [createOpen, setCreateOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<Oddil | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Oddil | null>(null);
  const [detailParticipantId, setDetailParticipantId] = useState<string | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [draggingParticipantId, setDraggingParticipantId] = useState<string | null>(null);
  const [draggingColumnId, setDraggingColumnId] = useState<string | null>(null);
  const [dragOverColumnKey, setDragOverColumnKey] = useState<string | null>(null);

  if (turnusId !== syncedTurnusId) {
    setSyncedTurnusId(turnusId);
    setCollapsed({});
    setCreateOpen(false);
    setRenameTarget(null);
    setDeleteTarget(null);
    setDetailParticipantId(null);
    setDialogError(null);
    setActionError(null);
    setDraggingParticipantId(null);
    setDraggingColumnId(null);
    setDragOverColumnKey(null);
  }

  const board = boardQuery.data;
  const index = board === undefined ? null : buildBoardIndex(board);
  const friendSummary = board === undefined ? null : summarizeFriendLinks(board.participants);
  const detailParticipant =
    detailParticipantId === null || index === null ? null : (index.participantById.get(detailParticipantId) ?? null);

  const moveOptions =
    board === undefined
      ? []
      : [
          { value: oddilIdToSelectValue(null), label: t('unassigned') },
          ...board.oddily.map((oddil) => ({ value: oddil.id, label: oddil.name })),
        ];

  const translateError = (error: unknown) => {
    const code = readOddilErrorCode(error);

    return code === null ? t('errors.unexpected') : t(`errors.${code}`);
  };

  const isUnassignedCollapsed = collapsed[UNASSIGNED_COLUMN_ID] ?? (index !== null && index.unassigned.length === 0);

  const toggleCollapse = (key: string) => {
    setCollapsed((current) => {
      const currentValue =
        key === UNASSIGNED_COLUMN_ID
          ? (current[key] ?? (index !== null && index.unassigned.length === 0))
          : current[key] === true;

      return { ...current, [key]: !currentValue };
    });
  };

  const clearDragState = () => {
    setDraggingParticipantId(null);
    setDraggingColumnId(null);
    setDragOverColumnKey(null);
  };

  const notifySaved = () => toast.success(tCommon('toast.saved'), { id: 'oddily' });

  const handleAssignVedouci = (vedouciId: string, oddilId: string | null) => {
    setActionError(null);
    assignVedouciMutation.mutate(
      { vedouciId, body: { oddilId } },
      {
        onSuccess: notifySaved,
        onError: (error) => {
          setActionError(translateError(error));
        },
      },
    );
  };

  const handleMoveParticipant = (participantId: string, oddilId: string | null) => {
    const current = index?.participantById.get(participantId);

    if (current === undefined || current.oddilId === oddilId) {
      return;
    }

    setActionError(null);
    assignMutation.mutate(
      { participantId, body: { oddilId, includeFriends: false } },
      {
        onSuccess: notifySaved,
        onError: (error) => {
          setActionError(translateError(error));
        },
      },
    );
  };

  const handleReorder = (nextIds: string[]) => {
    setActionError(null);
    reorderMutation.mutate(
      { oddilIds: nextIds },
      {
        onSuccess: notifySaved,
        onError: (error) => {
          setActionError(translateError(error));
        },
      },
    );
  };

  const handleShiftOrder = (oddilId: string, direction: -1 | 1) => {
    if (board === undefined) {
      return;
    }

    const ids = board.oddily.map((oddil) => oddil.id);
    const currentIndex = ids.indexOf(oddilId);
    const targetIndex = currentIndex + direction;
    const targetId = ids[targetIndex];

    if (currentIndex === -1 || targetId === undefined) {
      return;
    }

    const nextIds = reorderIds(ids, oddilId, targetId);

    if (nextIds !== null) {
      handleReorder(nextIds);
    }
  };

  const handleDropColumn = (sourceOddilId: string, targetOddilId: string) => {
    if (board === undefined) {
      return;
    }

    const nextIds = reorderIds(
      board.oddily.map((oddil) => oddil.id),
      sourceOddilId,
      targetOddilId,
    );

    if (nextIds !== null) {
      handleReorder(nextIds);
    }
  };

  const handleCreateOddil = (name: string) => {
    setDialogError(null);
    createMutation.mutate(
      { name },
      {
        onSuccess: () => {
          setCreateOpen(false);
          notifySaved();
        },
        onError: (error) => {
          setDialogError(translateError(error));
        },
      },
    );
  };

  const handleRenameOddil = (name: string) => {
    if (renameTarget === null) {
      return;
    }

    setDialogError(null);
    updateMutation.mutate(
      { oddilId: renameTarget.id, body: { name } },
      {
        onSuccess: () => {
          setRenameTarget(null);
          notifySaved();
        },
        onError: (error) => {
          setDialogError(translateError(error));
        },
      },
    );
  };

  const handleDeleteOddil = () => {
    if (deleteTarget === null) {
      return;
    }

    setDialogError(null);
    deleteMutation.mutate(deleteTarget.id, {
      onSuccess: () => {
        setDeleteTarget(null);
        notifySaved();
      },
      onError: (error) => {
        setDialogError(translateError(error));
      },
    });
  };

  return {
    isSignedOut,
    isLoading: isMembershipLoading || isTurnusPending,
    organisationId,
    turnusId,
    selectedTurnus,
    isModuleEnabled,
    canRead,
    canWrite,
    hasHealthAccess,
    boardQuery,
    board,
    index,
    friendSummary,
    moveOptions,
    viewMode,
    setViewMode,
    collapsed,
    isUnassignedCollapsed,
    toggleCollapse,
    createOpen,
    openCreate: () => {
      setDialogError(null);
      setCreateOpen(true);
    },
    closeCreate: () => {
      setDialogError(null);
      setCreateOpen(false);
    },
    renameTarget,
    openRename: (oddil: Oddil) => {
      setDialogError(null);
      setRenameTarget(oddil);
    },
    closeRename: () => {
      setDialogError(null);
      setRenameTarget(null);
    },
    deleteTarget,
    deleteMemberCount:
      deleteTarget === null || index === null ? 0 : (index.membersByOddilId.get(deleteTarget.id)?.length ?? 0),
    openDelete: (oddil: Oddil) => {
      setDialogError(null);
      setDeleteTarget(oddil);
    },
    closeDelete: () => {
      setDialogError(null);
      setDeleteTarget(null);
    },
    detailParticipant,
    openDetail: (participant: OddilParticipant) => setDetailParticipantId(participant.id),
    closeDetail: () => setDetailParticipantId(null),
    dialogError,
    actionError,
    dismissActionError: () => setActionError(null),
    isCreating: createMutation.isPending,
    isRenaming: updateMutation.isPending,
    isDeleting: deleteMutation.isPending,
    draggingParticipantId,
    draggingColumnId,
    dragOverColumnKey,
    onDragParticipantStart: (participantId: string) => setDraggingParticipantId(participantId),
    onDragColumnStart: (oddilId: string) => setDraggingColumnId(oddilId),
    onDragEnd: clearDragState,
    onDragOverColumn: (columnKey: string) => setDragOverColumnKey(columnKey),
    onDragLeaveColumn: (columnKey: string) =>
      setDragOverColumnKey((current) => (current === columnKey ? null : current)),
    handleMoveParticipant,
    handleAssignVedouci,
    handleShiftOrder,
    handleDropColumn,
    handleCreateOddil,
    handleRenameOddil,
    handleDeleteOddil,
  };
}
