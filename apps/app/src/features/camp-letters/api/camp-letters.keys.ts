import type { CampLetterQueue } from '@repo/schema/camp-letters';

export const campLettersKeys = {
  all: (organisationId: string, turnusId: string) => ['camp-letters', organisationId, turnusId] as const,
  queue: (organisationId: string, turnusId: string, queue: CampLetterQueue) =>
    ['camp-letters', organisationId, turnusId, queue] as const,
};
