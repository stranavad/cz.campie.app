import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { TabNav, tabNavItemClassName } from '@/components/ui/tab-nav';
import { useCampQuery } from '@/features/camps/api/camps.queries';
import {
  CAMP_SETTINGS_SECTIONS,
  SECTION_MODULE,
  type CampSettingsSection,
} from '@/features/camps/components/camp-settings/camp-settings-section.constant';

interface CampSettingsTabsProps {
  organisationId: string;
  campId: string;
  section: CampSettingsSection;
}

// One tab per part of the Camp's settings; each is a link, so a reload or a shared address keeps the tab.
// Tabs backed by an inactive module display a muted "· vypnuto" indicator so organisers see what is hidden.
export function CampSettingsTabs({ organisationId, campId, section }: CampSettingsTabsProps) {
  const { t } = useTranslation('camps');
  const camp = useCampQuery(organisationId, campId);

  return (
    <TabNav aria-label={t('settings.nav')}>
      {CAMP_SETTINGS_SECTIONS.map((tab) => {
        const module = SECTION_MODULE[tab];
        const isModuleOff = module !== undefined && camp.data !== undefined && !camp.data.modules[module];

        return (
          <Link
            key={tab}
            to="/platform/tabory"
            search={{ tabor: campId, sekce: tab }}
            aria-current={tab === section ? 'page' : undefined}
            className={tabNavItemClassName}
          >
            {isModuleOff ? (
              <span className="inline-flex items-center gap-1">
                <span>{t(`settings.tabs.${tab}`)}</span>
                <span className="text-xs font-normal text-muted-foreground">{t('settings.moduleOffSuffix')}</span>
              </span>
            ) : (
              t(`settings.tabs.${tab}`)
            )}
          </Link>
        );
      })}
    </TabNav>
  );
}
