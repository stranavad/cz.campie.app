import { Link } from '@tanstack/react-router';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { CountPill } from '@/components/count-pill';
import { useAdminNav } from '@/core/platform-shell/components/use-admin-nav.hook';
import { TurnusSwitcher } from '@/core/selected-turnus';

// Grouped sidebar links; the Selected Turnus sits above the Turnus-scoped group for any Turnus-scoped role.
export function AdminNav() {
  const { t } = useTranslation();
  const groups = useAdminNav();
  const navId = useId();

  return (
    <nav aria-label={t('platformShell.nav.label')} className="flex flex-col gap-5">
      <TurnusSwitcher />
      {groups.map((group) => {
        const headingId = `${navId}-${group.id}`;

        return (
          <div key={group.id} className="flex flex-col gap-1">
            {group.heading === null ? null : (
              <span
                id={headingId}
                className="px-3 pb-0.5 text-[11px] font-bold tracking-[0.06em] text-subtle-foreground uppercase"
              >
                {t(`platformShell.nav.groups.${group.heading}`)}
              </span>
            )}
            <ul aria-labelledby={group.heading === null ? undefined : headingId} className="flex flex-col gap-0.5">
              {group.items.map((item) => (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    activeOptions={{ exact: item.exact }}
                    className="group flex h-11 items-center gap-3 rounded-xl px-3 font-medium text-nav-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground data-[status=active]:bg-brand-soft data-[status=active]:font-bold data-[status=active]:text-foreground"
                  >
                    <item.icon
                      aria-hidden="true"
                      className="size-[18px] shrink-0 group-data-[status=active]:text-brand-soft-foreground"
                    />
                    <span className="min-w-0 truncate">{t(`platformShell.nav.${item.label}`)}</span>
                    {item.count === undefined ? null : (
                      <>
                        <CountPill count={item.count} aria-hidden="true" className="ml-auto" />
                        <span className="sr-only">{t('platformShell.nav.registered', { count: item.count })}</span>
                      </>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}
