import { Controller } from '@nestjs/common';

import { getPublicPrivacyNoticeEndpoint, type PrivacyNotice, type PublicCampParams } from '@repo/schema/camps';

import { Access } from '../../../core/access/access.decorator.ts';
import { Endpoint, EndpointParams } from '../../../core/http/endpoint.decorator.ts';
import { PrivacyNoticeService } from './services/privacy-notice.service.ts';

@Access('public')
@Controller()
export class PublicPrivacyNoticeController {
  constructor(private readonly notices: PrivacyNoticeService) {}

  @Endpoint(getPublicPrivacyNoticeEndpoint)
  public get(@EndpointParams(getPublicPrivacyNoticeEndpoint) { slug }: PublicCampParams): Promise<PrivacyNotice> {
    return this.notices.getPublic(slug);
  }
}
