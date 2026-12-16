import { CheckIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { cn } from '@/lib/utils';

interface SeasonalChecklistRowProps {
  title: string;
  detail: string;
  done: boolean;
  actions?: ReactNode;
}

// One seasonal preparation milestone: live status badge, concise explanation, and its action controls.
export function SeasonalChecklistRow({ title, detail, done, actions }: SeasonalChecklistRowProps) {
  const { t } = useTranslation('adminHome');

  return (
    <li className="flex flex-wrap items-center gap-x-3.5 gap-y-2.5 px-4 py-3.5">
      <span
        className={cn(
          'flex size-10 shrink-0 items-center justify-center rounded-xl',
          done ? 'bg-success text-success-foreground' : 'bg-muted text-nav-foreground',
        )}
      >
        {done ? <CheckIcon aria-hidden="true" className="size-5" strokeWidth={3} /> : null}
        <span className="sr-only">{t(done ? 'setup.done' : 'setup.missing')}</span>
      </span>
      <span className="flex min-w-0 flex-[1_1_12rem] flex-col leading-snug">
        <span className={cn('font-semibold', done && 'text-muted-foreground line-through')}>{title}</span>
        <span className="text-[13px] text-muted-foreground">{detail}</span>
      </span>
      {actions === undefined ? null : <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </li>
  );
}
