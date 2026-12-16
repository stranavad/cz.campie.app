import { useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import type { GeneratedPdfJob } from '@repo/schema/documents';
import type { ClinicalPrintoutGroupBy } from '@repo/schema/printouts';

import { Field, FieldLabel } from '@/components/ui/field';
import { Select } from '@/components/ui/select';
import { PrintoutCard } from '@/features/printouts/components/printout-card';

export interface GroupedClinicalPrintoutCardProps {
  icon: ReactNode;
  kind: 'health_summary_medic' | 'medication_schedule';
  title: string;
  description: string;
  formatLabel: string;
  organisationId: string;
  turnusId: string;
  oddilyEnabled: boolean;
  start: (groupBy: ClinicalPrintoutGroupBy) => Promise<GeneratedPdfJob>;
}

export function GroupedClinicalPrintoutCard({
  icon,
  kind,
  title,
  description,
  formatLabel,
  organisationId,
  turnusId,
  oddilyEnabled,
  start,
}: GroupedClinicalPrintoutCardProps) {
  const { t } = useTranslation('printouts');
  const selectId = useId();
  const [groupBy, setGroupBy] = useState<ClinicalPrintoutGroupBy>('alphabetical');
  const effectiveGroupBy: ClinicalPrintoutGroupBy = oddilyEnabled ? groupBy : 'alphabetical';

  const options: { value: ClinicalPrintoutGroupBy; label: string }[] = [
    { value: 'alphabetical', label: t('groupBy.alphabetical') },
    { value: 'oddil', label: t('groupBy.oddil') },
  ];

  return (
    <PrintoutCard
      icon={icon}
      title={title}
      description={description}
      formatLabel={formatLabel}
      organisationId={organisationId}
      scopeKey={['printout', organisationId, turnusId, kind, effectiveGroupBy]}
      start={() => start(effectiveGroupBy)}
      controls={
        oddilyEnabled ? (
          <Field>
            <FieldLabel htmlFor={selectId}>{t('groupBy.label')}</FieldLabel>
            <Select
              id={selectId}
              value={effectiveGroupBy}
              onValueChange={(value) => {
                if (value === 'alphabetical' || value === 'oddil') {
                  setGroupBy(value);
                }
              }}
              options={options}
            />
          </Field>
        ) : undefined
      }
    />
  );
}
