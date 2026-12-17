import { useState, type ReactNode } from 'react';

import { UnsavedStore } from '@/core/unsaved/unsaved-store';
import { UnsavedContext } from '@/core/unsaved/unsaved.context';

interface UnsavedProviderProps {
  children: ReactNode;
}

export function UnsavedProvider({ children }: UnsavedProviderProps) {
  const [store] = useState(() => new UnsavedStore());

  return <UnsavedContext value={store}>{children}</UnsavedContext>;
}
