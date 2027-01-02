import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { isDraftPrivacyNotice, type PrivacyNotice } from '@repo/schema/camps';

import { Alert } from '@/components/ui/alert';
import { WithOpenSlots } from '@/core/privacy-notice/components/with-open-slots';
import { PLATFORM_DATA_PAGE_URL } from '@/core/privacy-notice/platform-data-page.constant';
import { cn } from '@/lib/utils';

const SUPERVISOR_URL = 'https://uoou.gov.cz';

const linkClassName = 'font-semibold underline underline-offset-4 hover:text-brand-text';

interface PrivacyNoticeTextProps {
  notice: PrivacyNotice;
}

interface NoticeSectionProps {
  heading: string;
  children: ReactNode;
}

function NoticeSection({ heading, children }: NoticeSectionProps) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-xl leading-tight font-bold tracking-[-0.02em]">{heading}</h2>
      {children}
    </section>
  );
}

// The platform's information for guardians on the processing of personal data (GDPR, art. 13 and 14), filled
// in for one Camp: the parts that do not apply to it are left out.
export function PrivacyNoticeText({ notice }: PrivacyNoticeTextProps) {
  const { t } = useTranslation('privacyNotice');
  const { controller, topics } = notice;
  const purposes = [
    'application',
    'secondGuardian',
    'payments',
    'statutory',
    ...(['health', 'birthNumber', 'consents'] as const).filter((topic) => topics.includes(topic)),
    'proof',
  ] as const;

  return (
    <div className="flex min-w-0 flex-col gap-7 text-[15px] leading-relaxed">
      {isDraftPrivacyNotice(notice.version) ? <Alert variant="warning">{t('draft')}</Alert> : null}
      <NoticeSection heading={t('controller.heading')}>
        <p>{t('controller.text', { name: controller.legalName, ico: controller.ico, address: controller.address })}</p>
        <p className="flex flex-wrap gap-x-3">
          <span>{t('controller.contact')}</span>
          <a href={`mailto:${controller.contactEmail}`} className={linkClassName}>
            {controller.contactEmail}
          </a>
          {controller.contactPhone === null ? null : (
            <a href={`tel:${controller.contactPhone}`} className={linkClassName}>
              {controller.contactPhone}
            </a>
          )}
        </p>
      </NoticeSection>
      <NoticeSection heading={t('purposes.heading')}>
        {purposes.map((purpose) => (
          <div key={purpose} className="flex flex-col gap-2.5 rounded-2xl border border-border bg-card p-4">
            <h3 className="leading-snug font-bold">{t(`purposes.${purpose}.title`)}</h3>
            <dl className="flex flex-col gap-2">
              {(['data', 'basis', 'retention'] as const).map((part) => (
                <div key={part} className="grid gap-x-4 sm:grid-cols-[8rem_minmax(0,1fr)]">
                  <dt className="text-sm text-muted-foreground">{t(`purposes.${part}`)}</dt>
                  <dd>
                    <WithOpenSlots text={t(`purposes.${purpose}.${part}`)} />
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </NoticeSection>
      <NoticeSection heading={t('required.heading')}>
        {t('required.paragraphs', { returnObjects: true }).map((paragraph) => (
          <p key={paragraph}>{paragraph}</p>
        ))}
      </NoticeSection>
      <NoticeSection heading={t('recipients.heading')}>
        <ul className="flex list-disc flex-col gap-1.5 pl-5">
          <li>{t('recipients.staff')}</li>
          <li>
            {t('recipients.platform')}
            <a href={PLATFORM_DATA_PAGE_URL} target="_blank" rel="noreferrer" className={cn('ml-1.5', linkClassName)}>
              {t('recipients.platformLink')}
            </a>
          </li>
          {topics.includes('cardPayments') ? <li>{t('recipients.cardPayments')}</li> : null}
          <li>{t('recipients.medical')}</li>
          <li>{t('recipients.authorities')}</li>
          <li>{t('recipients.suppliers')}</li>
        </ul>
        <p>{t('recipients.thirdCountries')}</p>
      </NoticeSection>
      <NoticeSection heading={t('rights.heading')}>
        <ul className="flex list-disc flex-col gap-1.5 pl-5">
          {t('rights.items', { returnObjects: true }).map((item) => (
            <li key={item}>{item}</li>
          ))}
          <li>
            {t('rights.complaint')}
            <a href={SUPERVISOR_URL} target="_blank" rel="noreferrer" className={cn('ml-1.5', linkClassName)}>
              {t('rights.complaintLink')}
            </a>
          </li>
        </ul>
      </NoticeSection>
      <NoticeSection heading={t('source.heading')}>
        {t('source.paragraphs', { returnObjects: true }).map((paragraph) => (
          <p key={paragraph}>{paragraph}</p>
        ))}
      </NoticeSection>
      <p className="text-sm text-muted-foreground">{t('version', { version: notice.version })}</p>
    </div>
  );
}
