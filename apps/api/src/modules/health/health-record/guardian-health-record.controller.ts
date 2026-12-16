import { Controller, UseGuards } from '@nestjs/common';

import type { FileLink } from '@repo/schema/files';
import {
  completeGuardianHealthRecordEndpoint,
  downloadHealthRecordAttachmentEndpoint,
  getGuardianHealthRecordEndpoint,
  listGuardianHealthRecordsEndpoint,
  removeHealthRecordAttachmentEndpoint,
  saveGuardianHealthRecordEndpoint,
  uploadHealthRecordAttachmentEndpoint,
  type GuardianHealthAttachmentParams,
  type GuardianHealthRecordDetail,
  type GuardianHealthRecordParams,
  type GuardianHealthRecords,
  type GuardianHealthRecordsParams,
  type GuardianParticipantHealthRecord,
  type UploadedHealthRecordAttachment,
} from '@repo/schema/health';
import type { EndpointBody } from '@repo/schema/shared';

import { Access } from '../../../core/access/access.decorator.ts';
import { RequestActor, RequestGuardianEmail } from '../../../core/access/request-actor.decorator.ts';
import type { Actor } from '../../../core/audit/actor.ts';
import { FileUploadGuard, UploadedFile, type FileUpload } from '../../../core/files/file-upload.ts';
import { Endpoint, EndpointParams, EndpointBody as ParsedBody } from '../../../core/http/endpoint.decorator.ts';
import { GuardianHealthRecordService } from './services/guardian-health-record.service.ts';

@Access('guardian')
@Controller()
export class GuardianHealthRecordController {
  constructor(private readonly healthRecords: GuardianHealthRecordService) {}

  @Endpoint(listGuardianHealthRecordsEndpoint)
  public list(
    @RequestGuardianEmail() email: string,
    @EndpointParams(listGuardianHealthRecordsEndpoint) { registrationId }: GuardianHealthRecordsParams,
  ): Promise<GuardianHealthRecords> {
    return this.healthRecords.list(email, registrationId);
  }

  @Endpoint(getGuardianHealthRecordEndpoint)
  public get(
    @RequestGuardianEmail() email: string,
    @EndpointParams(getGuardianHealthRecordEndpoint) params: GuardianHealthRecordParams,
  ): Promise<GuardianHealthRecordDetail> {
    return this.healthRecords.get(email, params);
  }

  @Endpoint(saveGuardianHealthRecordEndpoint)
  public save(
    @RequestActor() actor: Actor,
    @EndpointParams(saveGuardianHealthRecordEndpoint) params: GuardianHealthRecordParams,
    @ParsedBody(saveGuardianHealthRecordEndpoint) body: EndpointBody<typeof saveGuardianHealthRecordEndpoint>,
  ): Promise<GuardianParticipantHealthRecord> {
    return this.healthRecords.save(actor, params, body);
  }

  @Endpoint(completeGuardianHealthRecordEndpoint)
  public complete(
    @RequestActor() actor: Actor,
    @EndpointParams(completeGuardianHealthRecordEndpoint) params: GuardianHealthRecordParams,
    @ParsedBody(completeGuardianHealthRecordEndpoint) body: EndpointBody<typeof completeGuardianHealthRecordEndpoint>,
  ): Promise<GuardianParticipantHealthRecord> {
    return this.healthRecords.complete(actor, params, body);
  }

  @Endpoint(uploadHealthRecordAttachmentEndpoint)
  @UseGuards(FileUploadGuard)
  public uploadAttachment(
    @RequestActor() actor: Actor,
    @EndpointParams(uploadHealthRecordAttachmentEndpoint) params: GuardianHealthRecordParams,
    @UploadedFile() upload: FileUpload,
    @ParsedBody(uploadHealthRecordAttachmentEndpoint) body: EndpointBody<typeof uploadHealthRecordAttachmentEndpoint>,
  ): Promise<UploadedHealthRecordAttachment> {
    return this.healthRecords.uploadAttachment(actor, params, upload, body);
  }

  @Endpoint(downloadHealthRecordAttachmentEndpoint)
  public downloadAttachment(
    @RequestGuardianEmail() email: string,
    @EndpointParams(downloadHealthRecordAttachmentEndpoint) params: GuardianHealthAttachmentParams,
  ): Promise<FileLink> {
    return this.healthRecords.downloadAttachment(email, params);
  }

  @Endpoint(removeHealthRecordAttachmentEndpoint)
  public removeAttachment(
    @RequestActor() actor: Actor,
    @EndpointParams(removeHealthRecordAttachmentEndpoint) params: GuardianHealthAttachmentParams,
  ): Promise<void> {
    return this.healthRecords.removeAttachment(actor, params);
  }
}
