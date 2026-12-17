import { Link } from '@tanstack/react-router';
import { BellIcon, ClipboardCheckIcon, DownloadIcon, FileCheck2Icon, PlusIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button, buttonVariants } from '@/components/ui/button';
import type { ParticipantsPanel } from '@/features/participants/components/participants-search.constant';

interface ParticipantsActionsProps {
  canWrite: boolean;
  hasTurnus: boolean;
  panel: ParticipantsPanel | null;
  onToggle: (panel: ParticipantsPanel) => void;
}

// The list's header actions: a grouped icon toolbar for Turnus-level tools (reminders, confirmations, export,
// consents) visually separated from the primary new-Registration action.
export function ParticipantsActions({ canWrite, hasTurnus, panel, onToggle }: ParticipantsActionsProps) {
  const { t } = useTranslation('participants');

  if (!hasTurnus) {
    return null;
  }

  const tool = (name: ParticipantsPanel) => ({
    type: 'button' as const,
    variant: 'ghost' as const,
    size: 'sm' as const,
    'aria-expanded': panel === name,
    className:
      'rounded-xl text-nav-foreground hover:text-foreground aria-expanded:bg-brand-soft aria-expanded:text-foreground [&_svg]:text-subtle-foreground aria-expanded:[&_svg]:text-brand-soft-foreground',
    onClick: () => onToggle(name),
  });

  return (
    <>
      <div className="flex flex-wrap items-center gap-0.5 rounded-2xl border border-border bg-card p-1">
        {canWrite ? (
          <Button {...tool('reminders')}>
            <BellIcon aria-hidden="true" />
            {t('actions.remind')}
          </Button>
        ) : null}
        {canWrite ? (
          <Button {...tool('confirmations')}>
            <FileCheck2Icon aria-hidden="true" />
            {t('actions.confirmations')}
          </Button>
        ) : null}
        <Button {...tool('export')}>
          <DownloadIcon aria-hidden="true" />
          {t('actions.export')}
        </Button>
        <Button {...tool('consents')}>
          <ClipboardCheckIcon aria-hidden="true" />
          {t('consents.title')}
        </Button>
      </div>
      {canWrite ? (
        <Link to="/platform/prihlasky/nova" className={buttonVariants()}>
          <PlusIcon aria-hidden="true" />
          {t('create.open')}
        </Link>
      ) : null}
    </>
  );
}
