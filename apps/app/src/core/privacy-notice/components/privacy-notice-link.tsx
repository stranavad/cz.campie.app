import { ShieldCheckIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { privacyNoticePath } from '@/core/privacy-notice/privacy-notice-path.helper';

interface PrivacyNoticeLinkProps {
  campSlug: string;
}

// The way to a Camp's privacy notice before anything is filled in. It opens apart, so nothing typed is lost.
export function PrivacyNoticeLink({ campSlug }: PrivacyNoticeLinkProps) {
  const { t } = useTranslation('privacyNotice');

  return (
    <a
      href={privacyNoticePath(campSlug)}
      target="_blank"
      rel="noreferrer"
      className="inline-flex min-h-11 items-center gap-2 self-start px-1 text-sm font-semibold underline underline-offset-4 transition-colors hover:text-brand-text"
    >
      <ShieldCheckIcon aria-hidden="true" className="size-4 shrink-0" />
      {t('link')}
    </a>
  );
}
