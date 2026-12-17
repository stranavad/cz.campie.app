import { membershipAllows, useCurrentMembership } from '@/core/account';

export function useWebhooksPage() {
  const { membership, isLoading, isSignedOut, isError, hasNoMembership } = useCurrentMembership();
  const isOwner = membership?.owner === true;
  const support = membership?.support ?? null;
  const hasSupportWebhooks = support !== null && support.entered && support.allowWebhooks;
  const canAccess = isOwner || hasSupportWebhooks;
  const canWrite = isOwner || (hasSupportWebhooks && support.allowWrites);
  const canUseFull = isOwner || (canWrite && support !== null && support.areas.includes('health'));
  const canReadCamps = isOwner || membershipAllows(membership, 'campSettings', 'read');

  return {
    organisationId: membership?.organisation.id ?? '',
    organisationStatus: membership?.organisation.status ?? 'pending',
    isSignedOut,
    isLoading,
    isError,
    noAccess: hasNoMembership || (membership !== undefined && !canAccess),
    canWrite,
    canUseFull,
    canReadCamps,
    canOpenAuditLog: isOwner,
  };
}
