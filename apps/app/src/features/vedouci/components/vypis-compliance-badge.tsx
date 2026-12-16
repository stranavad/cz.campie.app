import { useTranslation } from 'react-i18next';

import type { VypisComplianceState } from '@repo/schema/vedouci';

import { Badge } from '@/components/ui/badge';
import { complianceBadgeVariant } from '@/features/vedouci/helpers/vedouci.helper';

interface VypisComplianceBadgeProps {
  state: VypisComplianceState;
}

export function VypisComplianceBadge({ state }: VypisComplianceBadgeProps) {
  const { t } = useTranslation('vedouci');

  return (
    <Badge variant={complianceBadgeVariant(state)} dot>
      {t(`compliance.${state}`)}
    </Badge>
  );
}
