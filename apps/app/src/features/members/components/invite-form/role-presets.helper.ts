import { PERMISSION_AREAS, type Permissions } from '@repo/schema/admins';

export const ROLE_PRESET_KEYS = ['treasurer', 'medic', 'leader'] as const;

export type RolePresetKey = (typeof ROLE_PRESET_KEYS)[number];

export interface RolePreset {
  readonly key: RolePresetKey;
  readonly permissions: Permissions;
}

// Least-privilege starting points for the three common camp team roles; Owners can tweak any area afterwards.
export const ROLE_PRESETS: readonly RolePreset[] = [
  {
    key: 'treasurer',
    permissions: {
      registrations: 'write',
      campSettings: 'read',
      health: 'none',
      oddily: 'none',
      vedouci: 'none',
    },
  },
  {
    key: 'medic',
    permissions: {
      registrations: 'none',
      campSettings: 'none',
      health: 'write',
      oddily: 'none',
      vedouci: 'none',
    },
  },
  {
    key: 'leader',
    permissions: {
      registrations: 'none',
      campSettings: 'none',
      health: 'none',
      oddily: 'write',
      vedouci: 'read',
    },
  },
];

// Identifies which preset matches the current permission selections, or null after a manual override.
export function matchingRolePreset(permissions: Permissions): RolePresetKey | null {
  const match = ROLE_PRESETS.find((preset) =>
    PERMISSION_AREAS.every((area) => preset.permissions[area] === permissions[area]),
  );

  return match?.key ?? null;
}
