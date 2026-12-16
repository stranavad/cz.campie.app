import type { CampSummary } from '@repo/schema/camps';

import { CampBrandingSection } from '@/features/camps/components/camp-branding-section/camp-branding-section';
import { CampForm } from '@/features/camps/components/camp-form/camp-form';
import {
  SECTION_MODULE,
  type CampSettingsSection as Section,
} from '@/features/camps/components/camp-settings/camp-settings-section.constant';
import { HealthNotePublishedBanner } from '@/features/camps/components/camp-settings/health-note-published-banner';
import { ModuleDisabledBanner } from '@/features/camps/components/camp-settings/module-disabled-banner';
import { ConsentsSection } from '@/features/camps/components/consents-section/consents-section';
import { DiscountCodeSection } from '@/features/camps/components/discount-code-section/discount-code-section';
import { DocumentTypesSection } from '@/features/camps/components/document-types-section/document-types-section';
import { EmailTextsSection } from '@/features/camps/components/email-texts-section/email-texts-section';
import { HealthFormSection } from '@/features/camps/components/health-form-section/health-form-section';
import { RegistrationFormSection } from '@/features/camps/components/registration-form-section/registration-form-section';
import { SiblingDiscountSection } from '@/features/camps/components/sibling-discount-section/sibling-discount-section';
import { TurnusSection } from '@/features/camps/components/turnus-section/turnus-section';

interface CampSettingsSectionContentProps {
  section: Section;
  organisationId: string;
  camp: CampSummary;
  canWrite: boolean;
  isOwner: boolean;
  openStarter?: boolean;
}

// One tab's part of the camp settings, preceded by the module activation banner when its module is off.
export function CampSettingsSectionContent({
  section,
  organisationId,
  camp,
  canWrite,
  isOwner,
  openStarter = false,
}: CampSettingsSectionContentProps) {
  const props = { organisationId, campId: camp.id, canWrite };
  const module = SECTION_MODULE[section];
  const banner = module === undefined ? null : <ModuleDisabledBanner {...props} module={module} />;

  switch (section) {
    case 'zaklad':
      return <CampForm {...props} />;
    case 'vzhled':
      return <CampBrandingSection {...props} campName={camp.name} />;
    case 'turnusy':
      return <TurnusSection {...props} isOwner={isOwner} />;
    case 'formular':
      return (
        <>
          <HealthNotePublishedBanner organisationId={organisationId} campId={camp.id} />
          <RegistrationFormSection {...props} />
        </>
      );
    case 'emaily':
      return <EmailTextsSection {...props} />;
    case 'slevy':
      return (
        <>
          <SiblingDiscountSection {...props} />
          <DiscountCodeSection {...props} />
        </>
      );
    case 'souhlasy':
      return (
        <>
          {banner}
          <ConsentsSection {...props} openStarter={openStarter} />
        </>
      );
    case 'dokumenty':
      return (
        <>
          {banner}
          <DocumentTypesSection {...props} />
        </>
      );
    case 'zdravotni-list':
      return (
        <>
          {banner}
          <HealthNotePublishedBanner organisationId={organisationId} campId={camp.id} showFormLink />
          <HealthFormSection {...props} />
        </>
      );
  }
}
