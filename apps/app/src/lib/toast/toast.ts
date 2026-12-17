import { Toast } from '@base-ui/react/toast';

export type ToastTone = 'success' | 'danger' | 'info';

export interface ToastOptions {
  description?: string;
  id?: string;
  timeout?: number;
}

export const toastManager = Toast.createToastManager();

function show(type: ToastTone, title: string, options?: ToastOptions) {
  return toastManager.add({
    id: options?.id,
    title,
    description: options?.description,
    type,
    timeout: options?.timeout ?? (type === 'danger' ? 5000 : 3000),
    priority: type === 'danger' ? 'high' : 'low',
  });
}

// App-wide transient feedback for auto-saves and completed saves. Uses Base UI's Toast manager so any
// hook or mutation callback can trigger a notification without plumbing React context through callers.
export const toast = {
  success: (title: string, options?: ToastOptions) => show('success', title, options),
  error: (title: string, options?: ToastOptions) => show('danger', title, options),
  info: (title: string, options?: ToastOptions) => show('info', title, options),
  close: (id?: string) => toastManager.close(id),
};
