import { Controller, UseGuards } from '@nestjs/common';

import {
  addInternalDocumentEndpoint,
  approveDocumentEndpoint,
  downloadDocumentUploadEndpoint,
  getRegistrationDocumentsEndpoint,
  markDocumentOnPaperEndpoint,
  openInternalDocumentEndpoint,
  removeInternalDocumentEndpoint,
  returnDocumentEndpoint,
  uploadDocumentOnBehalfEndpoint,
  type AdminUpload,
  type ChildParams,
  type ChildRequirementParams,
  type DocumentUploadParams,
  type InternalDocument,
  type InternalDocumentParams,
  type RegistrationDocuments,
  type RegistrationDocumentsParams,
  type ReturnDocumentBody,
} from '@repo/schema/documents';
import type { FileLink } from '@repo/schema/files';

import { Access } from '../../../core/access/access.decorator.ts';
import { Requires, RequiresAny, type MemberAccess } from '../../../core/access/permission.ts';
import { RequestActor, RequestMember } from '../../../core/access/request-actor.decorator.ts';
import type { Actor } from '../../../core/audit/actor.ts';
import { FileUploadGuard, UploadedFile, type FileUpload } from '../../../core/files/file-upload.ts';
import { Endpoint, EndpointBody, EndpointParams } from '../../../core/http/endpoint.decorator.ts';
import { DocumentReviewService } from './services/document-review.service.ts';

@Access('admin')
@Controller()
export class DocumentReviewController {
  constructor(private readonly reviews: DocumentReviewService) {}

  @Endpoint(getRegistrationDocumentsEndpoint)
  @RequiresAny(['registrations', 'read'], ['health', 'read'])
  public ofRegistration(
    @RequestMember() member: MemberAccess,
    @EndpointParams(getRegistrationDocumentsEndpoint) { registrationId }: RegistrationDocumentsParams,
  ): Promise<RegistrationDocuments> {
    return this.reviews.ofRegistration(registrationId, member);
  }

  @Endpoint(downloadDocumentUploadEndpoint)
  @RequiresAny(['registrations', 'read'], ['health', 'read'])
  public downloadUpload(
    @RequestActor() actor: Actor,
    @RequestMember() member: MemberAccess,
    @EndpointParams(downloadDocumentUploadEndpoint) { uploadId }: DocumentUploadParams,
  ): Promise<FileLink> {
    return this.reviews.downloadUpload(actor, member, uploadId);
  }

  @Endpoint(approveDocumentEndpoint)
  @RequiresAny(['registrations', 'write'], ['health', 'write'])
  public approve(
    @RequestActor() actor: Actor,
    @RequestMember() member: MemberAccess,
    @EndpointParams(approveDocumentEndpoint) { uploadId }: DocumentUploadParams,
  ): Promise<AdminUpload> {
    return this.reviews.approve(actor, member, uploadId);
  }

  @Endpoint(returnDocumentEndpoint)
  @RequiresAny(['registrations', 'write'], ['health', 'write'])
  public returnUpload(
    @RequestActor() actor: Actor,
    @RequestMember() member: MemberAccess,
    @EndpointParams(returnDocumentEndpoint) { uploadId }: DocumentUploadParams,
    @EndpointBody(returnDocumentEndpoint) body: ReturnDocumentBody,
  ): Promise<AdminUpload> {
    return this.reviews.returnUpload(actor, member, uploadId, body);
  }

  @Endpoint(uploadDocumentOnBehalfEndpoint)
  @RequiresAny(['registrations', 'write'], ['health', 'write'])
  @UseGuards(FileUploadGuard)
  public uploadOnBehalf(
    @RequestActor() actor: Actor,
    @RequestMember() member: MemberAccess,
    @EndpointParams(uploadDocumentOnBehalfEndpoint) params: ChildRequirementParams,
    @UploadedFile() upload: FileUpload,
  ): Promise<AdminUpload> {
    return this.reviews.uploadOnBehalf(actor, member, params, upload);
  }

  @Endpoint(markDocumentOnPaperEndpoint)
  @RequiresAny(['registrations', 'write'], ['health', 'write'])
  public markOnPaper(
    @RequestActor() actor: Actor,
    @RequestMember() member: MemberAccess,
    @EndpointParams(markDocumentOnPaperEndpoint) params: ChildRequirementParams,
  ): Promise<AdminUpload> {
    return this.reviews.markOnPaper(actor, member, params);
  }

  @Endpoint(addInternalDocumentEndpoint)
  @Requires('registrations', 'write')
  @UseGuards(FileUploadGuard)
  public addInternal(
    @RequestActor() actor: Actor,
    @EndpointParams(addInternalDocumentEndpoint) params: ChildParams,
    @UploadedFile() upload: FileUpload,
  ): Promise<InternalDocument> {
    return this.reviews.addInternal(actor, params, upload);
  }

  @Endpoint(openInternalDocumentEndpoint)
  @Requires('registrations', 'read')
  public openInternal(
    @RequestActor() actor: Actor,
    @EndpointParams(openInternalDocumentEndpoint) { internalDocumentId }: InternalDocumentParams,
  ): Promise<FileLink> {
    return this.reviews.openInternal(actor, internalDocumentId);
  }

  @Endpoint(removeInternalDocumentEndpoint)
  @Requires('registrations', 'write')
  public removeInternal(
    @RequestActor() actor: Actor,
    @EndpointParams(removeInternalDocumentEndpoint) { internalDocumentId }: InternalDocumentParams,
  ): Promise<void> {
    return this.reviews.removeInternal(actor, internalDocumentId);
  }
}
