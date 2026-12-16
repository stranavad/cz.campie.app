import { ChevronDownIcon, ChevronUpIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { ConsoleOrganisation } from '@repo/schema/console';
import { czechStorageSize } from '@repo/schema/shared';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { TableCell, TableRow } from '@/components/ui/table';
import { OrganisationActions } from '@/features/console/components/organisation-table/organisation-actions';
import { ORGANISATION_STATUS_BADGE } from '@/features/console/components/organisation-table/organisation-status.constant';
import { OrganisationUsageDetails } from '@/features/console/components/organisation-table/organisation-usage-details';
import { useOrganisationRow } from '@/features/console/components/organisation-table/use-organisation-row.hook';

interface OrganisationTableRowProps {
  organisation: ConsoleOrganisation;
}

const COLUMN_COUNT = 9;

// One Organisation: its name and IČO, address, usage summary (Participants, modules, storage), signup date,
// status, actions and an expandable per-Turnus breakdown.
export function OrganisationTableRow({ organisation }: OrganisationTableRowProps) {
  const { t } = useTranslation(['console', 'camps']);
  const row = useOrganisationRow(organisation);
  const [expanded, setExpanded] = useState(false);
  const { usage } = organisation;

  return (
    <>
      <TableRow>
        <TableCell className="w-12 pr-0">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-expanded={expanded}
            aria-label={t(expanded ? 'usage.collapse' : 'usage.expand', { organisation: organisation.displayName })}
            onClick={() => setExpanded((current) => !current)}
          >
            {expanded ? <ChevronUpIcon aria-hidden="true" /> : <ChevronDownIcon aria-hidden="true" />}
          </Button>
        </TableCell>
        <TableCell className="py-3.5">
          <span className="flex flex-col leading-snug">
            <span className="font-semibold break-words">{organisation.displayName}</span>
            <span className="text-[13px] text-muted-foreground">
              {t('organisations.ico', { ico: organisation.ico })}
            </span>
          </span>
        </TableCell>
        <TableCell className="break-all text-muted-foreground">
          {t('fields.addressValue', { subdomain: organisation.subdomain })}
        </TableCell>
        <TableCell className="whitespace-nowrap">
          <span className="flex flex-col leading-snug">
            <span className="font-semibold tabular-nums">
              {t('usage.count', { value: usage.registeredParticipants })}
            </span>
            {usage.cancelledParticipants > 0 ? (
              <span className="text-xs text-muted-foreground">
                {t('usage.cancelledSummary', { count: usage.cancelledParticipants })}
              </span>
            ) : null}
          </span>
        </TableCell>
        <TableCell>
          {usage.activeModules.length === 0 ? (
            <span className="text-muted-foreground">{t('usage.noModulesShort')}</span>
          ) : (
            <div className="flex max-w-xs flex-wrap gap-1">
              {usage.activeModules.map((module) => (
                <Badge key={module} variant="neutral" className="h-6 px-2 text-xs">
                  {t(`modules.${module}`, { ns: 'camps' })}
                </Badge>
              ))}
            </div>
          )}
        </TableCell>
        <TableCell className="whitespace-nowrap text-muted-foreground tabular-nums">
          {czechStorageSize(usage.storedFileBytes)}
        </TableCell>
        <TableCell className="whitespace-nowrap text-muted-foreground">{row.signedUpOn}</TableCell>
        <TableCell>
          <Badge variant={ORGANISATION_STATUS_BADGE[organisation.status]}>{t(`status.${organisation.status}`)}</Badge>
        </TableCell>
        <TableCell className="text-right">
          <OrganisationActions organisation={organisation} row={row} />
        </TableCell>
      </TableRow>
      {expanded ? (
        <TableRow className="bg-muted/30 hover:bg-muted/30">
          <TableCell colSpan={COLUMN_COUNT} className="p-4">
            <OrganisationUsageDetails usage={usage} />
          </TableCell>
        </TableRow>
      ) : null}
    </>
  );
}
