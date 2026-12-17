import { createContext, useContext } from 'react';

import type { UnsavedStore } from '@/core/unsaved/unsaved-store';

export const UnsavedContext = createContext<UnsavedStore | null>(null);

export function useUnsavedStore() {
  return useContext(UnsavedContext);
}
