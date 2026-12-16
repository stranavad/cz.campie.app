export const printoutsKeys = {
  turnus: (organisationId: string, turnusId: string) => ['printouts', organisationId, turnusId] as const,
};
