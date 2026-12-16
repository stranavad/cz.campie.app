import { BookHeartIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { SettingSwitch } from '@/components/setting-switch';
import { printoutsService } from '@/features/printouts/api/printouts.service';
import { PrintoutCard } from '@/features/printouts/components/printout-card';

export interface HealthLogPrintoutCardProps {
  organisationId: string;
  turnusId: string;
}

export function HealthLogPrintoutCard({ organisationId, turnusId }: HealthLogPrintoutCardProps) {
  const { t } = useTranslation('printouts');
  const [includeCancelled, setIncludeCancelled] = useState(true);

  return (
    <PrintoutCard
      icon={<BookHeartIcon className="size-5" />}
      title={t('cards.health_log.title')}
      description={t('cards.health_log.description')}
      formatLabel={t('formats.portraitA4')}
      organisationId={organisationId}
      scopeKey={['printout', organisationId, turnusId, 'health_log', includeCancelled]}
      start={() => printoutsService.requestHealthLog(organisationId, turnusId, includeCancelled)}
      controls={
        <SettingSwitch
          label={t('healthLog.includeCancelled')}
          checked={includeCancelled}
          onCheckedChange={setIncludeCancelled}
        />
      }
    />
  );
}
