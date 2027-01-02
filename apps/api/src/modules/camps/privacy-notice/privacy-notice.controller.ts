import { Controller } from '@nestjs/common';

import { getPrivacyNoticeEndpoint, type CampParams, type PrivacyNotice } from '@repo/schema/camps';

import { Access } from '../../../core/access/access.decorator.ts';
import { Requires } from '../../../core/access/permission.ts';
import { Endpoint, EndpointParams } from '../../../core/http/endpoint.decorator.ts';
import { PrivacyNoticeService } from './services/privacy-notice.service.ts';

@Access('admin')
@Controller()
export class PrivacyNoticeController {
  constructor(private readonly notices: PrivacyNoticeService) {}

  @Endpoint(getPrivacyNoticeEndpoint)
  @Requires('campSettings', 'read')
  public preview(@EndpointParams(getPrivacyNoticeEndpoint) { campId }: CampParams): Promise<PrivacyNotice> {
    return this.notices.preview(campId);
  }
}
