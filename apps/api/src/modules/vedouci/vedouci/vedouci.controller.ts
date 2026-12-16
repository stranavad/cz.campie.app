import { Controller, UseGuards } from '@nestjs/common';

import type { CampParams } from '@repo/schema/camps';
import type { FileLink } from '@repo/schema/files';
import {
  carryoverVedouciVypisEndpoint,
  createVedouciEndpoint,
  deleteVedouciDocumentEndpoint,
  deleteVedouciEndpoint,
  deleteVedouciVypisScanEndpoint,
  getVedouciDocumentLinkEndpoint,
  getVedouciEndpoint,
  getVedouciVypisScanLinkEndpoint,
  listVedouciEndpoint,
  renameVedouciDocumentEndpoint,
  setVedouciTurnusyEndpoint,
  updateVedouciEndpoint,
  updateVedouciVypisEndpoint,
  uploadVedouciDocumentEndpoint,
  uploadVedouciVypisScanEndpoint,
  type CarryoverVedouciVypisBody,
  type CreateVedouciBody,
  type ListVedouciQuery,
  type RenameVedouciDocumentBody,
  type SetVedouciTurnusyBody,
  type SetVedouciTurnusyResponse,
  type UpdateVedouciBody,
  type UpdateVedouciVypisBody,
  type VedouciDetail,
  type VedouciDocument,
  type VedouciDocumentParams,
  type VedouciParams,
  type VedouciRoster,
  type VedouciTurnusAssignment,
  type VedouciTurnusParams,
} from '@repo/schema/vedouci';

import { Access } from '../../../core/access/access.decorator.ts';
import { Requires } from '../../../core/access/permission.ts';
import { RequestActor } from '../../../core/access/request-actor.decorator.ts';
import type { Actor } from '../../../core/audit/actor.ts';
import { FileUploadGuard, UploadedFile, type FileUpload } from '../../../core/files/file-upload.ts';
import { Endpoint, EndpointBody, EndpointParams, EndpointQuery } from '../../../core/http/endpoint.decorator.ts';
import { VedouciService } from './services/vedouci.service.ts';

@Access('admin')
@Controller()
export class VedouciController {
  constructor(private readonly vedouci: VedouciService) {}

  @Endpoint(listVedouciEndpoint)
  @Requires('vedouci', 'read')
  public list(
    @EndpointParams(listVedouciEndpoint) { campId }: CampParams,
    @EndpointQuery(listVedouciEndpoint) query: ListVedouciQuery,
  ): Promise<VedouciRoster> {
    return this.vedouci.list(campId, query);
  }

  @Endpoint(createVedouciEndpoint)
  @Requires('vedouci', 'write')
  public create(
    @RequestActor() actor: Actor,
    @EndpointParams(createVedouciEndpoint) { campId }: CampParams,
    @EndpointBody(createVedouciEndpoint) body: CreateVedouciBody,
  ): Promise<VedouciDetail> {
    return this.vedouci.create(actor, campId, body);
  }

  @Endpoint(getVedouciEndpoint)
  @Requires('vedouci', 'read')
  public get(
    @RequestActor() actor: Actor,
    @EndpointParams(getVedouciEndpoint) { vedouciId }: VedouciParams,
  ): Promise<VedouciDetail> {
    return this.vedouci.get(actor, vedouciId);
  }

  @Endpoint(updateVedouciEndpoint)
  @Requires('vedouci', 'write')
  public update(
    @RequestActor() actor: Actor,
    @EndpointParams(updateVedouciEndpoint) { vedouciId }: VedouciParams,
    @EndpointBody(updateVedouciEndpoint) body: UpdateVedouciBody,
  ): Promise<VedouciDetail> {
    return this.vedouci.update(actor, vedouciId, body);
  }

  @Endpoint(deleteVedouciEndpoint)
  @Requires('vedouci', 'write')
  public remove(
    @RequestActor() actor: Actor,
    @EndpointParams(deleteVedouciEndpoint) { vedouciId }: VedouciParams,
  ): Promise<void> {
    return this.vedouci.remove(actor, vedouciId);
  }

  @Endpoint(setVedouciTurnusyEndpoint)
  @Requires('vedouci', 'write')
  public setTurnusy(
    @RequestActor() actor: Actor,
    @EndpointParams(setVedouciTurnusyEndpoint) { vedouciId }: VedouciParams,
    @EndpointBody(setVedouciTurnusyEndpoint) body: SetVedouciTurnusyBody,
  ): Promise<SetVedouciTurnusyResponse> {
    return this.vedouci.setTurnusy(actor, vedouciId, body);
  }

  @Endpoint(updateVedouciVypisEndpoint)
  @Requires('vedouci', 'write')
  public updateVypis(
    @RequestActor() actor: Actor,
    @EndpointParams(updateVedouciVypisEndpoint) { vedouciId, turnusId }: VedouciTurnusParams,
    @EndpointBody(updateVedouciVypisEndpoint) body: UpdateVedouciVypisBody,
  ): Promise<VedouciTurnusAssignment> {
    return this.vedouci.updateVypis(actor, vedouciId, turnusId, body);
  }

  @Endpoint(uploadVedouciVypisScanEndpoint)
  @Requires('vedouci', 'write')
  @UseGuards(FileUploadGuard)
  public uploadVypisScan(
    @RequestActor() actor: Actor,
    @EndpointParams(uploadVedouciVypisScanEndpoint) { vedouciId, turnusId }: VedouciTurnusParams,
    @UploadedFile() upload: FileUpload,
  ): Promise<VedouciTurnusAssignment> {
    return this.vedouci.uploadVypisScan(actor, vedouciId, turnusId, upload);
  }

  @Endpoint(getVedouciVypisScanLinkEndpoint)
  @Requires('vedouci', 'read')
  public getVypisScanLink(
    @RequestActor() actor: Actor,
    @EndpointParams(getVedouciVypisScanLinkEndpoint) { vedouciId, turnusId }: VedouciTurnusParams,
  ): Promise<FileLink> {
    return this.vedouci.getVypisScanLink(actor, vedouciId, turnusId);
  }

  @Endpoint(deleteVedouciVypisScanEndpoint)
  @Requires('vedouci', 'write')
  public deleteVypisScan(
    @RequestActor() actor: Actor,
    @EndpointParams(deleteVedouciVypisScanEndpoint) { vedouciId, turnusId }: VedouciTurnusParams,
  ): Promise<VedouciTurnusAssignment> {
    return this.vedouci.deleteVypisScan(actor, vedouciId, turnusId);
  }

  @Endpoint(carryoverVedouciVypisEndpoint)
  @Requires('vedouci', 'write')
  public carryoverVypis(
    @RequestActor() actor: Actor,
    @EndpointParams(carryoverVedouciVypisEndpoint) { vedouciId, turnusId }: VedouciTurnusParams,
    @EndpointBody(carryoverVedouciVypisEndpoint) body: CarryoverVedouciVypisBody,
  ): Promise<VedouciTurnusAssignment> {
    return this.vedouci.carryoverVypis(actor, vedouciId, turnusId, body);
  }

  @Endpoint(uploadVedouciDocumentEndpoint)
  @Requires('vedouci', 'write')
  @UseGuards(FileUploadGuard)
  public uploadDocument(
    @RequestActor() actor: Actor,
    @EndpointParams(uploadVedouciDocumentEndpoint) { vedouciId }: VedouciParams,
    @UploadedFile() upload: FileUpload,
  ): Promise<VedouciDocument> {
    return this.vedouci.uploadDocument(actor, vedouciId, upload);
  }

  @Endpoint(renameVedouciDocumentEndpoint)
  @Requires('vedouci', 'write')
  public renameDocument(
    @RequestActor() actor: Actor,
    @EndpointParams(renameVedouciDocumentEndpoint) { vedouciId, documentId }: VedouciDocumentParams,
    @EndpointBody(renameVedouciDocumentEndpoint) body: RenameVedouciDocumentBody,
  ): Promise<VedouciDocument> {
    return this.vedouci.renameDocument(actor, vedouciId, documentId, body);
  }

  @Endpoint(getVedouciDocumentLinkEndpoint)
  @Requires('vedouci', 'read')
  public getDocumentLink(
    @RequestActor() actor: Actor,
    @EndpointParams(getVedouciDocumentLinkEndpoint) { vedouciId, documentId }: VedouciDocumentParams,
  ): Promise<FileLink> {
    return this.vedouci.getDocumentLink(actor, vedouciId, documentId);
  }

  @Endpoint(deleteVedouciDocumentEndpoint)
  @Requires('vedouci', 'write')
  public removeDocument(
    @RequestActor() actor: Actor,
    @EndpointParams(deleteVedouciDocumentEndpoint) { vedouciId, documentId }: VedouciDocumentParams,
  ): Promise<void> {
    return this.vedouci.removeDocument(actor, vedouciId, documentId);
  }
}
