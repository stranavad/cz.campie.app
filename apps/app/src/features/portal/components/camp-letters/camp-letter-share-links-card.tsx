import { CheckIcon, CopyIcon, Link2Icon, Trash2Icon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { CampLetterShareLink, ShareLinkPendingLetter } from '@repo/schema/camp-letters';
import { czechDateTime } from '@repo/schema/shared';

import { Alert, AlertContent } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardTitle } from '@/components/ui/card';
import { formatCzechWeekdayDate } from '@/features/portal/components/camp-letters/camp-letter.helper';
import { useCampLetterShareLinks } from '@/features/portal/components/camp-letters/use-camp-letter-share-links.hook';

interface CampLetterShareLinksCardProps {
  registrationId: string;
  participantId: string;
  participantFirstName: string;
  shareLinksEnabled: boolean;
  canCreate: boolean;
  shareLinks: readonly CampLetterShareLink[];
  pendingLetters: readonly ShareLinkPendingLetter[];
}

export function CampLetterShareLinksCard({
  registrationId,
  participantId,
  participantFirstName,
  shareLinksEnabled,
  canCreate,
  shareLinks,
  pendingLetters,
}: CampLetterShareLinksCardProps) {
  const { t } = useTranslation('portal');
  const state = useCampLetterShareLinks(registrationId, participantId);

  if (!shareLinksEnabled && shareLinks.length === 0 && pendingLetters.length === 0) {
    return null;
  }

  return (
    <Card className="gap-4">
      <div className="flex flex-col gap-1">
        <CardTitle>{t('campLetters.shareLinks.title')}</CardTitle>
        <CardDescription>{t('campLetters.shareLinks.intro', { name: participantFirstName })}</CardDescription>
      </div>

      {state.errorKey === null ? null : (
        <Alert variant="danger" role="alert">
          <AlertContent>{t(`campLetters.failure.${state.errorKey}`)}</AlertContent>
        </Alert>
      )}

      {state.feedback === null ? null : (
        <Alert variant="success">
          <AlertContent>{state.feedback}</AlertContent>
        </Alert>
      )}

      {shareLinksEnabled && canCreate ? (
        <div className="flex flex-col gap-3">
          <div>
            <Button type="button" variant="outline" disabled={state.isCreating} onClick={() => void state.generate()}>
              <Link2Icon aria-hidden="true" />
              {state.isCreating ? t('campLetters.shareLinks.creating') : t('campLetters.shareLinks.create')}
            </Button>
          </div>

          {state.createdUrl === null ? null : (
            <div className="flex flex-col gap-2 rounded-2xl border border-brand bg-brand-soft p-3.5">
              <p className="text-sm font-semibold text-foreground">{t('campLetters.shareLinks.createdTitle')}</p>
              <p className="font-mono text-xs break-all text-foreground">{state.createdUrl}</p>
              <p className="text-xs text-muted-foreground">{t('campLetters.shareLinks.createdHint')}</p>
              <div>
                <Button type="button" variant="brand" size="sm" onClick={() => void state.copyUrl()}>
                  {state.copied ? <CheckIcon aria-hidden="true" /> : <CopyIcon aria-hidden="true" />}
                  {state.copied ? t('campLetters.shareLinks.copied') : t('campLetters.shareLinks.copy')}
                </Button>
              </div>
            </div>
          )}
        </div>
      ) : null}

      {shareLinks.length > 0 ? (
        <div className="flex flex-col gap-2">
          <h4 className="font-sans text-sm font-semibold text-foreground">{t('campLetters.shareLinks.activeList')}</h4>
          <ul className="flex flex-col gap-2">
            {shareLinks.map((link) => (
              <li
                key={link.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border-subtle bg-muted px-3.5 py-2.5"
              >
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-sm font-medium text-foreground">
                    {t('campLetters.shareLinks.createdAt', { date: czechDateTime(link.createdAt) })}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {t('campLetters.shareLinks.pendingCount', { count: link.pendingLettersCount })}
                  </span>
                </div>
                <Button
                  type="button"
                  variant={state.confirmingRevokeId === link.id ? 'destructive' : 'ghost'}
                  size="sm"
                  disabled={state.isRevoking}
                  onClick={() => void state.revoke(link.id)}
                >
                  <Trash2Icon aria-hidden="true" />
                  {state.confirmingRevokeId === link.id
                    ? t('campLetters.shareLinks.revokeConfirm')
                    : t('campLetters.shareLinks.revoke')}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {pendingLetters.length > 0 ? (
        <div className="flex flex-col gap-2 border-t border-border-subtle pt-3">
          <h4 className="font-sans text-sm font-semibold text-foreground">
            {t('campLetters.shareLinks.pendingLettersTitle')}
          </h4>
          <p className="text-xs text-muted-foreground">{t('campLetters.shareLinks.pendingLettersIntro')}</p>
          <ul className="flex flex-col gap-2">
            {pendingLetters.map((letter) => (
              <li
                key={letter.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border-subtle bg-muted px-3.5 py-2.5"
              >
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-foreground">
                    {formatCzechWeekdayDate(letter.targetDeliveryDate)}
                  </span>
                  <Badge variant="brand">{t('campLetters.list.statuses.pending')}</Badge>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={state.isCancellingPending}
                  onClick={() => void state.cancelPendingLetter(letter.id)}
                >
                  <Trash2Icon aria-hidden="true" />
                  {t('campLetters.shareLinks.cancelPendingLetter')}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Card>
  );
}
