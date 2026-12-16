import { AlertTriangleIcon, PhoneIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { UndeliverableParticipant } from '@repo/schema/emails';

import { Alert, AlertContent, AlertTitle } from '@/components/ui/alert';

interface UndeliverableCalloutProps {
  participants: readonly UndeliverableParticipant[];
}

export function UndeliverableCallout({ participants }: UndeliverableCalloutProps) {
  const { t } = useTranslation('turnusMessages');

  if (participants.length === 0) {
    return null;
  }

  return (
    <Alert variant="warning">
      <AlertTriangleIcon aria-hidden="true" />
      <AlertContent>
        <AlertTitle>{t('undeliverable.title', { count: participants.length })}</AlertTitle>
        <p>{t('undeliverable.description')}</p>
        <ul className="mt-1 flex flex-col gap-2">
          {participants.map((item) => (
            <li
              key={item.participantId}
              className="flex flex-col gap-1 rounded-xl border border-border/50 bg-card/60 px-3 py-2 text-foreground sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <p className="font-semibold">{item.participantName}</p>
                {item.guardianNames.length > 0 ? (
                  <p className="text-xs text-muted-foreground">
                    {t('undeliverable.guardians', { names: item.guardianNames.join(', ') })}
                  </p>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {item.guardianPhones.length === 0 ? (
                  <span className="text-xs text-muted-foreground">{t('undeliverable.noPhone')}</span>
                ) : (
                  item.guardianPhones.map((phone) => (
                    <a
                      key={phone}
                      href={`tel:${phone.replaceAll(/\s+/g, '')}`}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-control bg-card px-3 text-xs font-semibold text-foreground transition-colors hover:bg-muted"
                    >
                      <PhoneIcon aria-hidden="true" className="size-3.5 shrink-0" />
                      <span>{phone}</span>
                    </a>
                  ))
                )}
              </div>
            </li>
          ))}
        </ul>
      </AlertContent>
    </Alert>
  );
}
