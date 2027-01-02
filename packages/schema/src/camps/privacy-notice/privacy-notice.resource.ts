import { z } from 'zod';

import type { FormDefinition } from '@repo/schema/form-engine';

import type { CampModule } from '../camp/camp.resource.ts';
import { PRIVACY_NOTICE_VERSIONS } from './privacy-notice-version.ts';

// The parts of the notice shown only when the Camp does what they describe.
export const PRIVACY_NOTICE_TOPICS = ['health', 'birthNumber', 'consents', 'cardPayments'] as const;

export type PrivacyNoticeTopic = (typeof PRIVACY_NOTICE_TOPICS)[number];

// What the platform's notice is filled in with: who the controller is, how to reach them, and which of its
// optional parts apply. The wording itself is the frontend's.
export const privacyNoticeSchema = z.object({
  version: z.enum(PRIVACY_NOTICE_VERSIONS),
  campName: z.string(),
  controller: z.object({
    legalName: z.string(),
    ico: z.string(),
    address: z.string(),
    // The Camp's contact, else its Organisation's.
    contactEmail: z.string(),
    contactPhone: z.string().nullable(),
  }),
  topics: z.array(z.enum(PRIVACY_NOTICE_TOPICS)),
});

export type PrivacyNotice = z.infer<typeof privacyNoticeSchema>;

/**
 * Tell which optional parts of the notice a Camp needs.
 * @param camp what its form asks, its modules, and whether its Organisation takes card payments
 */
export function privacyNoticeTopics(camp: {
  readonly definition: FormDefinition;
  readonly modules: readonly CampModule[];
  readonly cardPayments: boolean;
}): PrivacyNoticeTopic[] {
  const asks = (key: string) => camp.definition.standard.some((field) => field.key === key && field.state !== 'off');
  const applies: Record<PrivacyNoticeTopic, boolean> = {
    health:
      asks('healthNote') ||
      camp.definition.custom.some(({ health }) => health) ||
      camp.modules.includes('healthRecord'),
    birthNumber: asks('birthNumber'),
    consents: camp.modules.includes('consents'),
    cardPayments: camp.cardPayments,
  };

  return PRIVACY_NOTICE_TOPICS.filter((topic) => applies[topic]);
}
