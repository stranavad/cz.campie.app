import { Controller, UseGuards } from '@nestjs/common';

import {
  cancelShareLinkCampLetterEndpoint,
  createCampLetterShareLinkEndpoint,
  createPortalCampLetterEndpoint,
  deletePortalCampLetterEndpoint,
  deletePortalCampLetterPhotoEndpoint,
  getPortalCampLettersEndpoint,
  revokeCampLetterShareLinkEndpoint,
  updatePortalCampLetterEndpoint,
  uploadPortalCampLetterPhotoEndpoint,
  type CreatedCampLetterShareLink,
  type PortalCampLetterBody,
  type PortalCampLetterParams,
  type PortalCampLetterParticipantParams,
  type PortalCampLetters,
  type PortalCampLettersRegistrationParams,
  type PortalCancelShareLinkLetterParams,
  type PortalShareLinkParams,
  type RevokeCampLetterShareLinkResponse,
  type WriterCampLetter,
} from '@repo/schema/camp-letters';

import { Access } from '../../../core/access/access.decorator.ts';
import { RequestActor, RequestGuardianEmail } from '../../../core/access/request-actor.decorator.ts';
import type { Actor } from '../../../core/audit/actor.ts';
import { FileUploadGuard, UploadedFile, type FileUpload } from '../../../core/files/file-upload.ts';
import { Endpoint, EndpointBody, EndpointParams } from '../../../core/http/endpoint.decorator.ts';
import { PortalCampLetterService } from './services/portal-camp-letter.service.ts';

@Access('guardian')
@Controller()
export class PortalCampLetterController {
  constructor(private readonly campLetters: PortalCampLetterService) {}

  @Endpoint(getPortalCampLettersEndpoint)
  public getForRegistration(
    @RequestGuardianEmail() email: string,
    @EndpointParams(getPortalCampLettersEndpoint) { registrationId }: PortalCampLettersRegistrationParams,
  ): Promise<PortalCampLetters> {
    return this.campLetters.getForRegistration(email, registrationId);
  }

  @Endpoint(createPortalCampLetterEndpoint)
  public create(
    @RequestActor() actor: Actor,
    @EndpointParams(createPortalCampLetterEndpoint) { participantId }: PortalCampLetterParticipantParams,
    @EndpointBody(createPortalCampLetterEndpoint) body: PortalCampLetterBody,
  ): Promise<WriterCampLetter> {
    return this.campLetters.create(actor, participantId, body);
  }

  @Endpoint(updatePortalCampLetterEndpoint)
  public update(
    @RequestActor() actor: Actor,
    @EndpointParams(updatePortalCampLetterEndpoint) { letterId }: PortalCampLetterParams,
    @EndpointBody(updatePortalCampLetterEndpoint) body: PortalCampLetterBody,
  ): Promise<WriterCampLetter> {
    return this.campLetters.update(actor, letterId, body);
  }

  @Endpoint(deletePortalCampLetterEndpoint)
  public remove(
    @RequestActor() actor: Actor,
    @EndpointParams(deletePortalCampLetterEndpoint) { letterId }: PortalCampLetterParams,
  ): Promise<void> {
    return this.campLetters.remove(actor, letterId);
  }

  @Endpoint(uploadPortalCampLetterPhotoEndpoint)
  @UseGuards(FileUploadGuard)
  public uploadPhoto(
    @RequestActor() actor: Actor,
    @EndpointParams(uploadPortalCampLetterPhotoEndpoint) { letterId }: PortalCampLetterParams,
    @UploadedFile() upload: FileUpload,
  ): Promise<WriterCampLetter> {
    return this.campLetters.uploadPhoto(actor, letterId, upload);
  }

  @Endpoint(deletePortalCampLetterPhotoEndpoint)
  public removePhoto(
    @RequestActor() actor: Actor,
    @EndpointParams(deletePortalCampLetterPhotoEndpoint) { letterId }: PortalCampLetterParams,
  ): Promise<WriterCampLetter> {
    return this.campLetters.removePhoto(actor, letterId);
  }

  @Endpoint(createCampLetterShareLinkEndpoint)
  public createShareLink(
    @RequestActor() actor: Actor,
    @EndpointParams(createCampLetterShareLinkEndpoint) { participantId }: PortalCampLetterParticipantParams,
  ): Promise<CreatedCampLetterShareLink> {
    return this.campLetters.createShareLink(actor, participantId);
  }

  @Endpoint(revokeCampLetterShareLinkEndpoint)
  public revokeShareLink(
    @RequestActor() actor: Actor,
    @EndpointParams(revokeCampLetterShareLinkEndpoint) { participantId, shareLinkId }: PortalShareLinkParams,
  ): Promise<RevokeCampLetterShareLinkResponse> {
    return this.campLetters.revokeShareLink(actor, participantId, shareLinkId);
  }

  @Endpoint(cancelShareLinkCampLetterEndpoint)
  public cancelShareLinkLetter(
    @RequestActor() actor: Actor,
    @EndpointParams(cancelShareLinkCampLetterEndpoint) { participantId, letterId }: PortalCancelShareLinkLetterParams,
  ): Promise<void> {
    return this.campLetters.cancelShareLinkLetter(actor, participantId, letterId);
  }
}
