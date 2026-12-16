import { LockIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { CORE_FIELDS, coreLabelKey, SECOND_GUARDIAN_FIELDS } from '@repo/schema/form-engine';

import { Badge } from '@/components/ui/badge';

const SECOND_GUARDIAN_SET: ReadonlySet<string> = new Set(SECOND_GUARDIAN_FIELDS);

// Visibly displays the locked core fields every registration form collects, so organisers do not recreate them.
export function LockedCoreFieldsCard() {
  const { t } = useTranslation();
  const childFields = CORE_FIELDS.filter(({ scope }) => scope === 'participant');
  const guardianFields = CORE_FIELDS.filter(
    ({ scope, key }) => scope === 'registration' && !SECOND_GUARDIAN_SET.has(key),
  );

  return (
    <section className="rounded-3xl border border-border bg-muted/50 px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <LockIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          <h3 className="font-display text-base font-bold">{t('form.coreCard.title')}</h3>
        </div>
        <Badge variant="neutral">{t('form.coreCard.badge')}</Badge>
      </div>
      <p className="mt-1 text-[13px] text-muted-foreground">{t('form.coreCard.description')}</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5 rounded-2xl border border-border-subtle bg-card px-3.5 py-2.5">
          <span className="text-xs font-semibold text-muted-foreground">{t('form.coreCard.participant')}</span>
          <ul className="flex flex-wrap gap-1.5">
            {childFields.map(({ key }) => (
              <li key={key}>
                <Badge variant="outline">{t(coreLabelKey(key), key)}</Badge>
              </li>
            ))}
          </ul>
        </div>
        <div className="flex flex-col gap-1.5 rounded-2xl border border-border-subtle bg-card px-3.5 py-2.5">
          <span className="text-xs font-semibold text-muted-foreground">{t('form.coreCard.guardian')}</span>
          <ul className="flex flex-wrap gap-1.5">
            {guardianFields.map(({ key }) => (
              <li key={key}>
                <Badge variant="outline">{t(coreLabelKey(key), key)}</Badge>
              </li>
            ))}
            <li>
              <Badge variant="plain">{t('form.coreCard.secondGuardian')}</Badge>
            </li>
          </ul>
        </div>
      </div>
    </section>
  );
}
