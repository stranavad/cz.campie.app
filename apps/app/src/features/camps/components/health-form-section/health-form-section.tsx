import { useTranslation } from 'react-i18next';

import { Alert } from '@/components/ui/alert';
import { useHealthFormQuery } from '@/features/camps/api/camps.queries';
import { HealthFormBuilder } from '@/features/camps/components/health-form-section/health-form-builder';

interface HealthFormSectionProps {
  organisationId: string;
  campId: string;
  canWrite: boolean;
}

// The Camp's Health record configuration: standard fields, Medications & Attachments sections, custom
// questions, recommended complete-by lead days, Guardian preview, and publishing.
export function HealthFormSection({ organisationId, campId, canWrite }: HealthFormSectionProps) {
  const { t } = useTranslation('camps');
  const form = useHealthFormQuery(organisationId, campId);

  if (form.isPending) {
    return <p className="text-muted-foreground">{t('loading')}</p>;
  }

  if (form.data === undefined) {
    return <Alert variant="danger">{t('error')}</Alert>;
  }

  return <HealthFormBuilder organisationId={organisationId} campId={campId} form={form.data} canWrite={canWrite} />;
}
