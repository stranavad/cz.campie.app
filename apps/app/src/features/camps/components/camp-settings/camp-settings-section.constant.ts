import type { CampModule } from '@repo/schema/camps';

// The tabs of a Camp's settings, in their order; the address names the open one (?sekce=turnusy).
export const CAMP_SETTINGS_SECTIONS = [
  'zaklad',
  'vzhled',
  'turnusy',
  'formular',
  'emaily',
  'slevy',
  'souhlasy',
  'dokumenty',
  'zdravotni-list',
] as const;

export type CampSettingsSection = (typeof CAMP_SETTINGS_SECTIONS)[number];

const SECTION_MODULES = {
  souhlasy: 'consents',
  dokumenty: 'documents',
  'zdravotni-list': 'healthRecord',
} as const satisfies Partial<Record<CampSettingsSection, CampModule>>;

export type SectionCampModule = (typeof SECTION_MODULES)[keyof typeof SECTION_MODULES];

// Tabs gated by a Camp module switch. Registering a tab here badges it while off and displays the 1-click
// activation banner at the top of the tab.
export const SECTION_MODULE: Partial<Record<CampSettingsSection, SectionCampModule>> = SECTION_MODULES;
