import { Toast } from '@base-ui/react/toast';
import { AlertCircleIcon, CheckCircle2Icon, InfoIcon, XIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { toastManager } from '@/lib/toast';
import { cn } from '@/lib/utils';

function ToastIcon({ type }: { type: string | undefined }) {
  if (type === 'success') {
    return (
      <span
        aria-hidden="true"
        className="flex size-6 shrink-0 items-center justify-center rounded-full bg-success text-success-foreground"
      >
        <CheckCircle2Icon className="size-3.5" />
      </span>
    );
  }

  if (type === 'danger') {
    return (
      <span
        aria-hidden="true"
        className="flex size-6 shrink-0 items-center justify-center rounded-full bg-danger text-danger-foreground"
      >
        <AlertCircleIcon className="size-3.5" />
      </span>
    );
  }

  return (
    <span
      aria-hidden="true"
      className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"
    >
      <InfoIcon className="size-3.5" />
    </span>
  );
}

function ToastList() {
  const { t } = useTranslation();
  const { toasts } = Toast.useToastManager();

  return (
    <Toast.Portal>
      <Toast.Viewport
        aria-label={t('toast.region')}
        className="pointer-events-none fixed inset-x-4 top-4 z-[60] flex flex-col items-center gap-2 outline-none sm:inset-x-auto sm:right-5 sm:items-end"
      >
        {toasts.map((item) => (
          <Toast.Root
            key={item.id}
            toast={item}
            swipeDirection={['up', 'right']}
            className={cn(
              'pointer-events-auto flex w-full max-w-sm items-center gap-2.5 rounded-2xl border bg-card px-3.5 py-2.5 text-sm text-foreground shadow-float transition-[transform,opacity] duration-150 ease-out data-ending-style:translate-y-[-0.5rem] data-ending-style:opacity-0 data-starting-style:translate-y-[-0.5rem] data-starting-style:opacity-0 sm:w-auto sm:min-w-64',
              item.type === 'danger' ? 'border-destructive/30' : 'border-border',
            )}
          >
            <ToastIcon type={item.type} />
            <Toast.Content className="flex min-w-0 flex-1 flex-col gap-0.5">
              {item.title === undefined ? null : (
                <Toast.Title className="leading-snug font-semibold text-foreground">{item.title}</Toast.Title>
              )}
              {item.description === undefined ? null : (
                <Toast.Description className="text-xs leading-snug text-muted-foreground">
                  {item.description}
                </Toast.Description>
              )}
            </Toast.Content>
            <Toast.Close
              aria-label={t('toast.close')}
              className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-subtle-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <XIcon aria-hidden="true" className="size-3.5" />
            </Toast.Close>
          </Toast.Root>
        ))}
      </Toast.Viewport>
    </Toast.Portal>
  );
}

// Mounts Base UI's Toast provider at the app root so toasts float above dialogs and sticky action bars.
export function Toaster() {
  return (
    <Toast.Provider toastManager={toastManager} limit={3} timeout={3000}>
      <ToastList />
    </Toast.Provider>
  );
}
