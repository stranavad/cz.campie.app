import { Link } from '@tanstack/react-router';
import { AlertTriangleIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Alert, AlertContent } from '@/components/ui/alert';
import { buttonVariants } from '@/components/ui/button';
import { useCampQuery, useRegistrationFormQuery } from '@/features/camps/api/camps.queries';

interface HealthNotePublishedBannerProps {
  organisationId: string;
  campId: string;
  showFormLink?: boolean;
}

// Persistent amber notice on both Formulář and Zdravotní list when healthRecord is on, healthNote has been
// turned off in the registration form draft, and the currently published registration form still collects it.
export function HealthNotePublishedBanner({
  organisationId,
  campId,
  showFormLink = false,
}: HealthNotePublishedBannerProps) {
  const { t } = useTranslation('camps');
  const camp = useCampQuery(organisationId, campId);
  const registrationForm = useRegistrationFormQuery(organisationId, campId);

  if (camp.data === undefined || !camp.data.modules.healthRecord || registrationForm.data === undefined) {
    return null;
  }

  const draftHealthNote = registrationForm.data.draft.standard.find((field) => field.key === 'healthNote');
  const isDraftOff = draftHealthNote === undefined || draftHealthNote.state === 'off';

  if (!registrationForm.data.publishedHealthNoteEnabled || !isDraftOff) {
    return null;
  }

  return (
    <Alert variant="warning" className="flex-wrap items-center justify-between gap-x-4 gap-y-3">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <AlertTriangleIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <AlertContent>
          <p>{t('healthForm.healthNotePublishedBanner')}</p>
        </AlertContent>
      </div>
      {showFormLink ? (
        <Link
          to="/platform/tabory"
          search={{ tabor: campId, sekce: 'formular' }}
          className={buttonVariants({ variant: 'outline', size: 'sm' })}
        >
          {t('healthForm.openRegistrationForm')}
        </Link>
      ) : null}
    </Alert>
  );
}
