export const vedouciKeys = {
  organisation: (organisationId: string) => ['vedouci', organisationId] as const,
  rosters: (organisationId: string) => ['vedouci', organisationId, 'roster'] as const,
  roster: (organisationId: string, campId: string, turnusId?: string) =>
    ['vedouci', organisationId, 'roster', campId, turnusId ?? 'all'] as const,
  detail: (organisationId: string, vedouciId: string) => ['vedouci', organisationId, 'detail', vedouciId] as const,
  export: (organisationId: string, exportId: string) => ['vedouci', organisationId, 'export', exportId] as const,
};
