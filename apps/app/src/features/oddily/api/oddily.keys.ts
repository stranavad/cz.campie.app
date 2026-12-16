export const oddilyKeys = {
  all: ['oddily'] as const,
  board: (organisationId: string, turnusId: string) => ['oddily', organisationId, turnusId, 'board'] as const,
};
