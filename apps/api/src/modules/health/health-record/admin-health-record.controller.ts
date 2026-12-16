import { Controller, UseGuards } from '@nestjs/common';

import {
  getAdminParticipantHealthRecordEndpoint,
  listTurnusHealthRecordsEndpoint,
  markHealthRecordOnPaperEndpoint,
  removeAdminHealthRecordAttachmentEndpoint,
  reopenHealthRecordEndpoint,
  saveAdminHealthRecordEndpoint,
  uploadAdminHealthRecordAttachmentEndpoint,
  type AdminHealthAttachmentParams,
  type AdminParticipantHealthRecordDetail,
  type AdminParticipantHealthRecordParams,
  type AdminUploadedHealthRecordAttachment,
  type TurnusHealthRecords,
  type TurnusHealthRecordsParams,
} from '@repo/schema/health';
import type { EndpointBody } from '@repo/schema/shared';

import { Access } from '../../../core/access/access.decorator.ts';
import { Requires } from '../../../core/access/permission.ts';
import { RequestActor } from '../../../core/access/request-actor.decorator.ts';
import type { Actor } from '../../../core/audit/actor.ts';
import { FileUploadGuard, UploadedFile, type FileUpload } from '../../../core/files/file-upload.ts';
import { Endpoint, EndpointParams, EndpointBody as ParsedBody } from '../../../core/http/endpoint.decorator.ts';
import { AdminHealthRecordService } from './services/admin-health-record.service.ts';

@Access('admin')
@Controller()
export class AdminHealthRecordController {
  constructor(private readonly healthRecords: AdminHealthRecordService) {}

  @Endpoint(listTurnusHealthRecordsEndpoint)
  @Requires('health', 'read')
  public listByTurnus(
    @RequestActor() actor: Actor,
    @EndpointParams(listTurnusHealthRecordsEndpoint) { turnusId }: TurnusHealthRecordsParams,
  ): Promise<TurnusHealthRecords> {
    return this.healthRecords.listByTurnus(actor, turnusId);
  }

  @Endpoint(getAdminParticipantHealthRecordEndpoint)
  @Requires('health', 'read')
  public getByParticipant(
    @RequestActor() actor: Actor,
    @EndpointParams(getAdminParticipantHealthRecordEndpoint) { participantId }: AdminParticipantHealthRecordParams,
  ): Promise<AdminParticipantHealthRecordDetail> {
    return this.healthRecords.getByParticipant(actor, participantId);
  }

  @Endpoint(saveAdminHealthRecordEndpoint)
  @Requires('health', 'write')
  public save(
    @RequestActor() actor: Actor,
    @EndpointParams(saveAdminHealthRecordEndpoint) { participantId }: AdminParticipantHealthRecordParams,
    @ParsedBody(saveAdminHealthRecordEndpoint) body: EndpointBody<typeof saveAdminHealthRecordEndpoint>,
  ): Promise<AdminParticipantHealthRecordDetail> {
    return this.healthRecords.save(actor, participantId, body);
  }

  @Endpoint(markHealthRecordOnPaperEndpoint)
  @Requires('health', 'write')
  public markOnPaper(
    @RequestActor() actor: Actor,
    @EndpointParams(markHealthRecordOnPaperEndpoint) { participantId }: AdminParticipantHealthRecordParams,
    @ParsedBody(markHealthRecordOnPaperEndpoint) body: EndpointBody<typeof markHealthRecordOnPaperEndpoint>,
  ): Promise<AdminParticipantHealthRecordDetail> {
    return this.healthRecords.markOnPaper(actor, participantId, body);
  }

  @Endpoint(reopenHealthRecordEndpoint)
  @Requires('health', 'write')
  public reopen(
    @RequestActor() actor: Actor,
    @EndpointParams(reopenHealthRecordEndpoint) { participantId }: AdminParticipantHealthRecordParams,
    @ParsedBody(reopenHealthRecordEndpoint) body: EndpointBody<typeof reopenHealthRecordEndpoint>,
  ): Promise<AdminParticipantHealthRecordDetail> {
    return this.healthRecords.reopen(actor, participantId, body);
  }

  @Endpoint(uploadAdminHealthRecordAttachmentEndpoint)
  @Requires('health', 'write')
  @UseGuards(FileUploadGuard)
  public uploadAttachment(
    @RequestActor() actor: Actor,
    @EndpointParams(uploadAdminHealthRecordAttachmentEndpoint) { participantId }: AdminParticipantHealthRecordParams,
    @UploadedFile() upload: FileUpload,
    @ParsedBody(uploadAdminHealthRecordAttachmentEndpoint)
    body: EndpointBody<typeof uploadAdminHealthRecordAttachmentEndpoint>,
  ): Promise<AdminUploadedHealthRecordAttachment> {
    return this.healthRecords.uploadAttachment(actor, participantId, upload, body);
  }

  @Endpoint(removeAdminHealthRecordAttachmentEndpoint)
  @Requires('health', 'write')
  public removeAttachment(
    @RequestActor() actor: Actor,
    @EndpointParams(removeAdminHealthRecordAttachmentEndpoint) params: AdminHealthAttachmentParams,
  ): Promise<void> {
    return this.healthRecords.removeAttachment(actor, params);
  }
}
