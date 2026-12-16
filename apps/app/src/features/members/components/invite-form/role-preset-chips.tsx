import { useTranslation } from 'react-i18next';

import type { Permissions } from '@repo/schema/admins';

import { Button } from '@/components/ui/button';
import { matchingRolePreset, ROLE_PRESETS } from '@/features/members/components/invite-form/role-presets.helper';

interface RolePresetChipsProps {
  value: Permissions;
  onSelect: (permissions: Permissions) => void;
}

// Three one-click role presets above PermissionsFieldset that pre-fill sensible least-privilege defaults.
export function RolePresetChips({ value, onSelect }: RolePresetChipsProps) {
  const { t } = useTranslation('members');
  const activeKey = matchingRolePreset(value);

  return (
    <div className="flex flex-col gap-2">
      <span className="text-xs font-medium text-muted-foreground">{t('invite.presets.label')}</span>
      <div className="flex flex-wrap gap-2">
        {ROLE_PRESETS.map((preset) => {
          const isActive = activeKey === preset.key;

          return (
            <Button
              key={preset.key}
              type="button"
              size="sm"
              variant={isActive ? 'default' : 'outline'}
              aria-pressed={isActive}
              onClick={() => onSelect({ ...preset.permissions })}
            >
              {t(`invite.presets.${preset.key}`)}
            </Button>
          );
        })}
      </div>
    </div>
  );
}
