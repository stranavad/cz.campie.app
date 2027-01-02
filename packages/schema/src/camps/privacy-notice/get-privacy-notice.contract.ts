import { defineEndpoint } from '@repo/schema/shared';

import { campParamsSchema } from '../camp/camp.resource.ts';
import { publicCampParamsSchema } from '../camp/get-public-camp.contract.ts';
import { privacyNoticeSchema } from './privacy-notice.resource.ts';

// The platform's notice as a Camp's saved draft would fill it in, for an admin to read before confirming it.
// Not found where the current text is a draft and may not be used. Camp settings read.
export const getPrivacyNoticeEndpoint = defineEndpoint({
  method: 'GET',
  path: '/camps/:campId/privacy-notice',
  params: campParamsSchema,
  response: privacyNoticeSchema,
});

// The notice guardians read on the Organisation's subdomain. Not found unless the Camp's latest published
// form uses the platform's text.
export const getPublicPrivacyNoticeEndpoint = defineEndpoint({
  method: 'GET',
  path: '/public-camps/:slug/privacy-notice',
  params: publicCampParamsSchema,
  response: privacyNoticeSchema,
});
