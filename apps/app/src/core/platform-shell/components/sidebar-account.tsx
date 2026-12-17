import { Link, useNavigate } from '@tanstack/react-router';
import { LogOutIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { ThemeToggle } from '@/components/theme-toggle';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { personName, useAccountQuery, useLogOutMutation } from '@/core/account';

// The signed-in admin at the bottom of the sidebar: their account page, the theme and logging out.
export function SidebarAccount() {
  const { t } = useTranslation();
  const account = useAccountQuery();
  const logOut = useLogOutMutation();
  const navigate = useNavigate();

  if (account.data === undefined) {
    return null;
  }

  const name = personName(account.data);

  // Use mutateAsync rather than mutate(..., { onSuccess }): resetting the account query unmounts the admin
  // layout (and this component) before the per-call onSuccess fires, which would skip the navigation.
  const handleLogOut = async () => {
    try {
      await logOut.mutateAsync();
      await navigate({ to: '/platform/prihlaseni', replace: true });
    } catch {
      // Keep the admin on the current page when the sign-out request fails.
    }
  };

  return (
    <div className="mt-auto flex items-center gap-1 border-t border-border-subtle pt-4">
      <Link
        to="/platform/ucet"
        className="flex min-w-0 flex-1 items-center gap-2.5 rounded-2xl p-2 transition-colors hover:bg-muted data-[status=active]:bg-brand-soft"
      >
        <Avatar name={name} className="size-8.5" />
        <span className="flex min-w-0 flex-col text-sm leading-tight">
          <span className="truncate font-semibold">{name}</span>
          <span className="text-xs text-muted-foreground">{t('platformShell.account')}</span>
        </span>
      </Link>
      <ThemeToggle />
      <Button
        variant="ghost"
        size="icon"
        className="text-muted-foreground hover:text-foreground"
        aria-label={t('platformShell.logOut')}
        title={t('platformShell.logOut')}
        disabled={logOut.isPending}
        onClick={() => void handleLogOut()}
      >
        <LogOutIcon className="size-5" />
      </Button>
    </div>
  );
}
