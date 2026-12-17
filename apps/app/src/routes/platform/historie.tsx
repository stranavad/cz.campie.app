import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { z } from 'zod';

import { AUDIT_AREAS, type AuditArea } from '@repo/schema/audit';

import { AuditLogPage } from '@/features/organisation-settings';

const auditLogSearchSchema = z.object({
  area: z.enum(AUDIT_AREAS).optional().catch(undefined),
});

export const Route = createFileRoute('/platform/historie')({
  validateSearch: auditLogSearchSchema,
  component: function AuditLogRoute() {
    const { area } = Route.useSearch();
    const navigate = useNavigate({ from: '/platform/historie' });

    const handleAreaChange = (nextArea: AuditArea | undefined) => {
      void navigate({
        search: (previous) => ({ ...previous, area: nextArea }),
        replace: true,
      });
    };

    return <AuditLogPage area={area} onAreaChange={handleAreaChange} />;
  },
});
