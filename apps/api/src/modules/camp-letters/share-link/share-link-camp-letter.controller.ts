import { Controller, Ip, Req, Res, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';

import {
  createShareLinkCampLetterEndpoint,
  deleteShareLinkCampLetterEndpoint,
  deleteShareLinkCampLetterPhotoEndpoint,
  getShareLinkCampLettersEndpoint,
  updateShareLinkCampLetterEndpoint,
  uploadShareLinkCampLetterPhotoEndpoint,
  type ShareLinkCampLetterBody,
  type ShareLinkCampLetters,
  type ShareLinkLetterParams,
  type ShareLinkTokenParams,
  type UpdateShareLinkCampLetterBody,
  type WriterCampLetter,
} from '@repo/schema/camp-letters';

import { Access } from '../../../core/access/access.decorator.ts';
import { FileUploadGuard, UploadedFile, type FileUpload } from '../../../core/files/file-upload.ts';
import { Endpoint, EndpointBody, EndpointParams } from '../../../core/http/endpoint.decorator.ts';
import { readShareWriterCookie, writeShareWriterCookie } from '../camp-letter-crypto.ts';
import { ShareLinkCampLetterService } from './services/share-link-camp-letter.service.ts';

@Access('public')
@Controller()
export class ShareLinkCampLetterController {
  constructor(private readonly shareLinks: ShareLinkCampLetterService) {}

  @Endpoint(getShareLinkCampLettersEndpoint)
  public async get(
    @EndpointParams(getShareLinkCampLettersEndpoint) { token }: ShareLinkTokenParams,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<ShareLinkCampLetters> {
    const { data, issuedCookie } = await this.shareLinks.get(token, readShareWriterCookie(request));

    if (issuedCookie !== null) {
      writeShareWriterCookie(response, issuedCookie.token, issuedCookie.now);
    }

    return data;
  }

  @Endpoint(createShareLinkCampLetterEndpoint)
  public async create(
    @EndpointParams(createShareLinkCampLetterEndpoint) { token }: ShareLinkTokenParams,
    @EndpointBody(createShareLinkCampLetterEndpoint) body: ShareLinkCampLetterBody,
    @Ip() ipAddress: string,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<WriterCampLetter> {
    const { letter, issuedCookie } = await this.shareLinks.create(
      token,
      readShareWriterCookie(request),
      body,
      ipAddress,
    );

    if (issuedCookie !== null) {
      writeShareWriterCookie(response, issuedCookie.token, issuedCookie.now);
    }

    return letter;
  }

  @Endpoint(updateShareLinkCampLetterEndpoint)
  public update(
    @EndpointParams(updateShareLinkCampLetterEndpoint) { token, letterId }: ShareLinkLetterParams,
    @EndpointBody(updateShareLinkCampLetterEndpoint) body: UpdateShareLinkCampLetterBody,
    @Ip() ipAddress: string,
    @Req() request: Request,
  ): Promise<WriterCampLetter> {
    return this.shareLinks.update(token, readShareWriterCookie(request), letterId, body, ipAddress);
  }

  @Endpoint(deleteShareLinkCampLetterEndpoint)
  public remove(
    @EndpointParams(deleteShareLinkCampLetterEndpoint) { token, letterId }: ShareLinkLetterParams,
    @Ip() ipAddress: string,
    @Req() request: Request,
  ): Promise<void> {
    return this.shareLinks.remove(token, readShareWriterCookie(request), letterId, ipAddress);
  }

  @Endpoint(uploadShareLinkCampLetterPhotoEndpoint)
  @UseGuards(FileUploadGuard)
  public uploadPhoto(
    @EndpointParams(uploadShareLinkCampLetterPhotoEndpoint) { token, letterId }: ShareLinkLetterParams,
    @UploadedFile() upload: FileUpload,
    @Ip() ipAddress: string,
    @Req() request: Request,
  ): Promise<WriterCampLetter> {
    return this.shareLinks.uploadPhoto(token, readShareWriterCookie(request), letterId, upload, ipAddress);
  }

  @Endpoint(deleteShareLinkCampLetterPhotoEndpoint)
  public removePhoto(
    @EndpointParams(deleteShareLinkCampLetterPhotoEndpoint) { token, letterId }: ShareLinkLetterParams,
    @Ip() ipAddress: string,
    @Req() request: Request,
  ): Promise<WriterCampLetter> {
    return this.shareLinks.removePhoto(token, readShareWriterCookie(request), letterId, ipAddress);
  }
}
