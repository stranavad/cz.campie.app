import {
  Building2Icon,
  ClipboardListIcon,
  Columns3Icon,
  HeartPulseIcon,
  HistoryIcon,
  HouseIcon,
  MailIcon,
  MailOpenIcon,
  PrinterIcon,
  ShieldCheckIcon,
  TentIcon,
  UserCheckIcon,
  UsersIcon,
  WebhookIcon,
} from 'lucide-react';

import { membershipAllows, useAccountQuery, useCurrentMembership } from '@/core/account';
import { adminAreaAccess } from '@/core/platform-shell/helpers/admin-area-access.helper';
import { useSelectedTurnus } from '@/core/selected-turnus';
import { useTurnusOverviewQuery } from '@/core/turnus-overview';

// The admin pages this admin may open, grouped cleanly by scope; empty groups and unpermitted areas stay
// hidden. Registrations carries the count of children registered in the Selected Turnus.
export function useAdminNav() {
  const account = useAccountQuery();
  const { membership } = useCurrentMembership();
  const {
    turnusId,
    hasAccess: hasTurnusScope,
    hasHealthFeatures,
    hasOddily,
    hasVedouci,
    hasCampLetters,
  } = useSelectedTurnus();
  const { canReadRegistrations, canOpenHealth, canOpenOddily, canOpenVedouci, canOpenCampLetters, canOpenPrintouts } =
    adminAreaAccess(membership, { hasHealthFeatures, hasOddily, hasVedouci, hasCampLetters });
  const overview = useTurnusOverviewQuery(membership?.organisation.id, turnusId, canReadRegistrations);
  const isOwner = membership?.owner === true;
  const canOpenSupportWebhooks =
    !isOwner && membership?.support?.entered === true && membership.support.allowWebhooks === true;

  const definitions = [
    {
      id: 'turnus',
      // Only label the first group "Turnus" when this admin actually has Turnus-scoped permissions.
      heading: hasTurnusScope ? ('turnus' as const) : null,
      items: [
        { to: '/platform', label: 'home', icon: HouseIcon, exact: true, shown: membership !== undefined },
        {
          to: '/platform/prihlasky',
          label: 'registrations',
          icon: ClipboardListIcon,
          exact: false,
          shown: canReadRegistrations,
          count: overview.data?.registered,
        },
        {
          to: '/platform/zpravy',
          label: 'messages',
          icon: MailIcon,
          exact: false,
          shown: canReadRegistrations,
        },
        {
          to: '/platform/oddily',
          label: 'oddily',
          icon: Columns3Icon,
          exact: false,
          shown: canOpenOddily,
        },
        {
          to: '/platform/zdravotnik',
          label: 'health',
          icon: HeartPulseIcon,
          exact: false,
          shown: canOpenHealth,
        },
        {
          to: '/platform/posta',
          label: 'campLetters',
          icon: MailOpenIcon,
          exact: false,
          shown: canOpenCampLetters,
        },
        {
          to: '/platform/tisk',
          label: 'printouts',
          icon: PrinterIcon,
          exact: false,
          shown: canOpenPrintouts,
        },
      ],
    },
    {
      id: 'campsAndTeam',
      heading: 'campsAndTeam',
      items: [
        {
          to: '/platform/tabory',
          label: 'camps',
          icon: TentIcon,
          exact: false,
          shown: membershipAllows(membership, 'campSettings', 'read'),
        },
        {
          to: '/platform/vedouci',
          label: 'vedouci',
          icon: UserCheckIcon,
          exact: false,
          shown: canOpenVedouci,
        },
        { to: '/platform/uzivatele', label: 'team', icon: UsersIcon, exact: false, shown: isOwner },
      ],
    },
    {
      id: 'organisation',
      heading: 'organisation',
      items: [
        { to: '/platform/nastaveni', label: 'organisation', icon: Building2Icon, exact: false, shown: isOwner },
        {
          to: '/platform/webhooky',
          label: 'webhooks',
          icon: WebhookIcon,
          exact: false,
          shown: canOpenSupportWebhooks,
        },
        { to: '/platform/historie', label: 'auditLog', icon: HistoryIcon, exact: false, shown: isOwner },
      ],
    },
    {
      id: 'platform',
      heading: 'platform',
      items: [
        {
          to: '/platform/konzole',
          label: 'console',
          icon: ShieldCheckIcon,
          exact: false,
          shown: account.data?.operator === true,
        },
      ],
    },
  ] as const;

  return definitions
    .map((group) => ({
      id: group.id,
      heading: group.heading,
      items: group.items
        .filter((item) => item.shown)
        .map((item) => ({ ...item, count: 'count' in item ? item.count : undefined })),
    }))
    .filter((group) => group.items.length > 0);
}
