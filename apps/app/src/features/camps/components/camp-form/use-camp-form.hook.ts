import { useEffect, useRef, useState } from 'react';

import { CAMP_MODULES, type Camp } from '@repo/schema/camps';

import { config } from '@/config';
import { useCurrentMembership } from '@/core/account';
import { useAppForm } from '@/core/form';
import { useUpdateCampMutation } from '@/features/camps/api/camps.queries';
import { campChangeOf, campFormOptions, campFormValues } from '@/features/camps/components/camp-form/camp-form.schema';
import { HttpError } from '@/lib/api';

export function useCampForm(organisationId: string, camp: Camp) {
  const { membership } = useCurrentMembership();
  const update = useUpdateCampMutation(organisationId, camp.id);
  const [status, setStatus] = useState<'saved' | 'failed' | null>(null);
  const previousModules = useRef(camp.modules);

  const form = useAppForm({
    ...campFormOptions,
    defaultValues: campFormValues(camp),
    onSubmit: async ({ value, formApi }) => {
      setStatus(null);

      try {
        const saved = await update.mutateAsync(campChangeOf(value));

        previousModules.current = saved.modules;
        formApi.reset(campFormValues(saved));
        setStatus('saved');
      } catch (error) {
        // A slug another Camp has or had is shown at the slug; the form keeps its values.
        if (error instanceof HttpError && error.code === 'camp_slug_taken') {
          formApi.setFieldMeta('slug', (meta) => ({ ...meta, errorMap: { ...meta.errorMap, onSubmit: error.code } }));
        } else {
          setStatus('failed');
        }
      }
    },
  });

  // Keep module switches in sync when another tab's activation banner enables a module while this tab stays mounted.
  useEffect(() => {
    const previous = previousModules.current;

    if (previous === camp.modules) {
      return;
    }

    for (const module of CAMP_MODULES) {
      if (previous[module] !== camp.modules[module]) {
        form.setFieldValue(`modules.${module}`, camp.modules[module]);
      }
    }

    previousModules.current = camp.modules;
  }, [camp.modules, form]);

  return {
    form,
    status,
    // Where the Camp's page lives, up to its slug.
    pagesAddress: `${membership?.organisation.subdomain ?? ''}.${config.platformDomain}/`,
  };
}
