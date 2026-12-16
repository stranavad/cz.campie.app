import { FILE_ERROR_CODES, type FileErrorCode } from '@repo/schema/files';
import {
  VEDOUCI_ERROR_CODES,
  type VedouciErrorCode,
  type VedouciTurnusAssignment,
  type VypisComplianceState,
} from '@repo/schema/vedouci';

import { HttpError } from '@/lib/api';

export type VedouciUiErrorCode = VedouciErrorCode | FileErrorCode;

const KNOWN_CODES: ReadonlySet<string> = new Set([...VEDOUCI_ERROR_CODES, ...FILE_ERROR_CODES]);

export const VEDOUCI_FILE_ACCEPT = '.pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp';

export function readVedouciErrorCode(error: unknown): VedouciUiErrorCode | null {
  if (error instanceof HttpError && error.code !== undefined && KNOWN_CODES.has(error.code)) {
    return error.code as VedouciUiErrorCode;
  }

  return null;
}

export function complianceBadgeVariant(state: VypisComplianceState): 'success' | 'brand' | 'danger' | 'warning' {
  switch (state) {
    case 'ok':
      return 'success';
    case 'exempt':
      return 'brand';
    case 'expired_for_turnus':
      return 'danger';
    case 'missing':
      return 'warning';
  }
}

// Priority when summarising compliance across multiple Turnusy: expired > missing > ok > exempt.
const COMPLIANCE_SEVERITY: Record<VypisComplianceState, number> = {
  expired_for_turnus: 3,
  missing: 2,
  ok: 1,
  exempt: 0,
};

export function summarizeCompliance(
  assignments: readonly VedouciTurnusAssignment[],
  turnusId?: string,
): VypisComplianceState | null {
  const relevant = turnusId === undefined ? assignments : assignments.filter((item) => item.turnusId === turnusId);

  if (relevant.length === 0) {
    return null;
  }

  let worst = relevant[0]?.vypisCompliance ?? 'missing';

  for (const item of relevant) {
    if (COMPLIANCE_SEVERITY[item.vypisCompliance] > COMPLIANCE_SEVERITY[worst]) {
      worst = item.vypisCompliance;
    }
  }

  return worst;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }

  if (bytes < 1024 * 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }

  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatCheckerName(
  checker: { firstName: string | null; lastName: string | null } | null,
): string | null {
  if (checker === null) {
    return null;
  }

  const full = [checker.firstName, checker.lastName].filter((part) => part !== null && part.trim() !== '').join(' ');

  return full === '' ? null : full;
}
