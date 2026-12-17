import type { UseMutationResult } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { FILE_ERROR_CODES, type FileErrorCode } from '@repo/schema/files';
import { MAX_LOGO_BYTES } from '@repo/schema/organisations';

import { HttpError } from '@/lib/api';
import { toast } from '@/lib/toast';

export type LogoFailure = FileErrorCode | 'unexpected';

export interface LogoMutations {
  setLogo: UseMutationResult<unknown, Error, File>;
  removeLogo: UseMutationResult<unknown, Error, void>;
}

export function useLogoField({ setLogo, removeLogo }: LogoMutations) {
  const { t } = useTranslation();
  const [failure, setFailure] = useState<LogoFailure | null>(null);

  const fail = (error: unknown) => {
    const code = error instanceof HttpError ? error.code : undefined;

    setFailure(FILE_ERROR_CODES.find((known) => known === code) ?? 'unexpected');
  };

  // A file over the limit is refused here already, so it is not uploaded for nothing.
  const upload = (file: File) => {
    setFailure(null);

    if (file.size > MAX_LOGO_BYTES) {
      setFailure('file_too_large');

      return;
    }

    setLogo.mutate(file, {
      onSuccess: () => toast.success(t('toast.saved'), { id: 'logo-saved' }),
      onError: fail,
    });
  };

  const remove = () => {
    setFailure(null);
    removeLogo.mutate(undefined, {
      onSuccess: () => toast.success(t('toast.saved'), { id: 'logo-saved' }),
      onError: fail,
    });
  };

  return { upload, remove, failure, isBusy: setLogo.isPending || removeLogo.isPending };
}
