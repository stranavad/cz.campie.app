import { PlusIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { OddilBoard } from '@repo/schema/oddily';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { DeleteOddilDialog } from '@/features/oddily/components/delete-oddil-dialog';
import { OddilColumn } from '@/features/oddily/components/oddil-column';
import { OddilFormDialog } from '@/features/oddily/components/oddil-form-dialog';
import { OddilMobileSection } from '@/features/oddily/components/oddil-mobile-section';
import { OddilyNotices } from '@/features/oddily/components/oddily-notices';
import { ParticipantDetailDialog } from '@/features/oddily/components/participant-detail-dialog';
import type { useOddilyPage } from '@/features/oddily/components/use-oddily-page.hook';
import { UNASSIGNED_COLUMN_ID, type BoardIndex } from '@/features/oddily/helpers/oddily.helper';

interface OddilyBoardContentProps {
  page: ReturnType<typeof useOddilyPage>;
  board: OddilBoard;
  index: BoardIndex;
  turnusId: string;
}

export function OddilyBoardContent({ page, board, index, turnusId }: OddilyBoardContentProps) {
  const { t } = useTranslation('oddily');
  const oddilNameById = new Map(board.oddily.map(({ id, name }) => [id, name]));

  return (
    <>
      <OddilyNotices
        genderFieldEnabled={board.genderFieldEnabled}
        hasHealthAccess={page.hasHealthAccess}
        canWrite={page.canWrite}
        actionError={page.actionError}
        onDismissError={page.dismissActionError}
      />

      {/* Desktop & tablet (>= md): collapsible left Nezařazení pane beside a wrapping grid or horizontal board. */}
      <div className="hidden min-w-0 items-start gap-3 md:flex">
        <div className="sticky top-4 shrink-0 self-start">
          <OddilColumn
            oddil={null}
            index={-1}
            totalOddily={board.oddily.length}
            members={index.unassigned}
            participantById={index.participantById}
            siblingRegistrationIds={index.siblingRegistrationIds}
            moveOptions={page.moveOptions}
            canWrite={page.canWrite}
            collapseMode="rail"
            maxBodyHeight
            isCollapsed={page.isUnassignedCollapsed}
            isDragTarget={page.dragOverColumnKey === UNASSIGNED_COLUMN_ID}
            draggingParticipantId={page.draggingParticipantId}
            draggingColumnId={page.draggingColumnId}
            onToggleCollapse={() => page.toggleCollapse(UNASSIGNED_COLUMN_ID)}
            onOpenDetail={page.openDetail}
            onMoveParticipant={page.handleMoveParticipant}
            onDragParticipantStart={page.onDragParticipantStart}
            onDragColumnStart={page.onDragColumnStart}
            onDragEnd={page.onDragEnd}
            onDragOverColumn={page.onDragOverColumn}
            onDragLeaveColumn={page.onDragLeaveColumn}
            onDropParticipant={page.handleMoveParticipant}
            onDropColumn={page.handleDropColumn}
          />
        </div>

        {page.viewMode === 'grid' ? (
          <div className="grid min-w-0 flex-1 items-start gap-3 [grid-template-columns:repeat(auto-fill,minmax(15.5rem,1fr))]">
            {board.oddily.map((oddil, idx) => (
              <OddilColumn
                key={oddil.id}
                oddil={oddil}
                index={idx}
                totalOddily={board.oddily.length}
                members={index.membersByOddilId.get(oddil.id) ?? []}
                participantById={index.participantById}
                siblingRegistrationIds={index.siblingRegistrationIds}
                moveOptions={page.moveOptions}
                canWrite={page.canWrite}
                collapseMode="vertical"
                fillWidth
                isCollapsed={page.collapsed[oddil.id] === true}
                isDragTarget={page.dragOverColumnKey === oddil.id}
                draggingParticipantId={page.draggingParticipantId}
                draggingColumnId={page.draggingColumnId}
                onToggleCollapse={() => page.toggleCollapse(oddil.id)}
                onOpenDetail={page.openDetail}
                onMoveParticipant={page.handleMoveParticipant}
                onDragParticipantStart={page.onDragParticipantStart}
                onDragColumnStart={page.onDragColumnStart}
                onDragEnd={page.onDragEnd}
                onDragOverColumn={page.onDragOverColumn}
                onDragLeaveColumn={page.onDragLeaveColumn}
                onDropParticipant={page.handleMoveParticipant}
                onDropColumn={page.handleDropColumn}
                onRename={page.openRename}
                onDelete={page.openDelete}
                onShiftOrder={page.handleShiftOrder}
                vedouciEnabled={board.vedouciEnabled}
                turnusVedouci={board.turnusVedouci}
                oddilNameById={oddilNameById}
                onAssignVedouci={page.handleAssignVedouci}
              />
            ))}

            {board.oddily.length === 0 ? (
              <Card className="col-span-full flex min-h-40 max-w-sm flex-col items-center justify-center gap-3 p-6 text-center">
                <p className="text-sm text-muted-foreground">
                  {t(page.canWrite ? 'emptyOddily' : 'emptyOddilyReadOnly')}
                </p>
                {page.canWrite ? (
                  <Button type="button" variant="outline" onClick={page.openCreate}>
                    <PlusIcon aria-hidden="true" className="size-4" />
                    {t('createOddil')}
                  </Button>
                ) : null}
              </Card>
            ) : null}
          </div>
        ) : (
          <div className="-mx-1 -mt-1 flex min-w-0 flex-1 items-start gap-3 overflow-x-auto px-1 pt-1 pb-4">
            {board.oddily.map((oddil, idx) => (
              <OddilColumn
                key={oddil.id}
                oddil={oddil}
                index={idx}
                totalOddily={board.oddily.length}
                members={index.membersByOddilId.get(oddil.id) ?? []}
                participantById={index.participantById}
                siblingRegistrationIds={index.siblingRegistrationIds}
                moveOptions={page.moveOptions}
                canWrite={page.canWrite}
                collapseMode="rail"
                isCollapsed={page.collapsed[oddil.id] === true}
                isDragTarget={page.dragOverColumnKey === oddil.id}
                draggingParticipantId={page.draggingParticipantId}
                draggingColumnId={page.draggingColumnId}
                onToggleCollapse={() => page.toggleCollapse(oddil.id)}
                onOpenDetail={page.openDetail}
                onMoveParticipant={page.handleMoveParticipant}
                onDragParticipantStart={page.onDragParticipantStart}
                onDragColumnStart={page.onDragColumnStart}
                onDragEnd={page.onDragEnd}
                onDragOverColumn={page.onDragOverColumn}
                onDragLeaveColumn={page.onDragLeaveColumn}
                onDropParticipant={page.handleMoveParticipant}
                onDropColumn={page.handleDropColumn}
                onRename={page.openRename}
                onDelete={page.openDelete}
                onShiftOrder={page.handleShiftOrder}
                vedouciEnabled={board.vedouciEnabled}
                turnusVedouci={board.turnusVedouci}
                oddilNameById={oddilNameById}
                onAssignVedouci={page.handleAssignVedouci}
              />
            ))}

            {board.oddily.length === 0 ? (
              <Card className="flex min-h-40 w-64 shrink-0 flex-col items-center justify-center gap-3 p-6 text-center">
                <p className="text-sm text-muted-foreground">
                  {t(page.canWrite ? 'emptyOddily' : 'emptyOddilyReadOnly')}
                </p>
                {page.canWrite ? (
                  <Button type="button" variant="outline" onClick={page.openCreate}>
                    <PlusIcon aria-hidden="true" className="size-4" />
                    {t('createOddil')}
                  </Button>
                ) : null}
              </Card>
            ) : null}
          </div>
        )}
      </div>

      {/* Phones (< md): pickers-only stacked collapsible sections, zero drag-and-drop. */}
      <div className="flex flex-col gap-3 md:hidden">
        <OddilMobileSection
          oddil={null}
          index={-1}
          totalOddily={board.oddily.length}
          members={index.unassigned}
          participantById={index.participantById}
          siblingRegistrationIds={index.siblingRegistrationIds}
          moveOptions={page.moveOptions}
          canWrite={page.canWrite}
          isCollapsed={page.isUnassignedCollapsed}
          onToggleCollapse={() => page.toggleCollapse(UNASSIGNED_COLUMN_ID)}
          onOpenDetail={page.openDetail}
          onMoveParticipant={page.handleMoveParticipant}
        />

        {board.oddily.map((oddil, idx) => (
          <OddilMobileSection
            key={oddil.id}
            oddil={oddil}
            index={idx}
            totalOddily={board.oddily.length}
            members={index.membersByOddilId.get(oddil.id) ?? []}
            participantById={index.participantById}
            siblingRegistrationIds={index.siblingRegistrationIds}
            moveOptions={page.moveOptions}
            canWrite={page.canWrite}
            isCollapsed={page.collapsed[oddil.id] === true}
            onToggleCollapse={() => page.toggleCollapse(oddil.id)}
            onOpenDetail={page.openDetail}
            onMoveParticipant={page.handleMoveParticipant}
            onRename={page.openRename}
            onDelete={page.openDelete}
            onShiftOrder={page.handleShiftOrder}
            vedouciEnabled={board.vedouciEnabled}
            turnusVedouci={board.turnusVedouci}
            oddilNameById={oddilNameById}
            onAssignVedouci={page.handleAssignVedouci}
          />
        ))}

        {board.oddily.length === 0 ? (
          <Card className="flex flex-col items-center gap-3 p-6 text-center">
            <p className="text-sm text-muted-foreground">{t(page.canWrite ? 'emptyOddily' : 'emptyOddilyReadOnly')}</p>
            {page.canWrite ? (
              <Button type="button" variant="outline" onClick={page.openCreate}>
                <PlusIcon aria-hidden="true" className="size-4" />
                {t('createOddil')}
              </Button>
            ) : null}
          </Card>
        ) : null}
      </div>

      {page.createOpen ? (
        <OddilFormDialog
          key="create"
          mode="create"
          open
          initialName=""
          isPending={page.isCreating}
          errorMessage={page.dialogError}
          onOpenChange={(open) => {
            if (!open) {
              page.closeCreate();
            }
          }}
          onSubmit={page.handleCreateOddil}
        />
      ) : null}

      {page.renameTarget === null ? null : (
        <OddilFormDialog
          key={page.renameTarget.id}
          mode="rename"
          open
          initialName={page.renameTarget.name}
          isPending={page.isRenaming}
          errorMessage={page.dialogError}
          onOpenChange={(open) => {
            if (!open) {
              page.closeRename();
            }
          }}
          onSubmit={page.handleRenameOddil}
        />
      )}

      <DeleteOddilDialog
        oddil={page.deleteTarget}
        memberCount={page.deleteMemberCount}
        isPending={page.isDeleting}
        errorMessage={page.dialogError}
        onClose={page.closeDelete}
        onConfirm={page.handleDeleteOddil}
      />

      {page.detailParticipant === null ? null : (
        <ParticipantDetailDialog
          key={page.detailParticipant.id}
          organisationId={page.organisationId}
          turnusId={turnusId}
          participant={page.detailParticipant}
          allParticipants={board.participants}
          participantById={index.participantById}
          oddily={board.oddily}
          oddilById={index.oddilById}
          canWrite={page.canWrite}
          onClose={page.closeDetail}
        />
      )}
    </>
  );
}
