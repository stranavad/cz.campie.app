import { z } from 'zod';

// The areas an admin's membership grants a level in; an Owner holds write in all of them.
export const PERMISSION_AREAS = ['registrations', 'campSettings', 'health', 'oddily', 'vedouci'] as const;

export type PermissionArea = (typeof PERMISSION_AREAS)[number];

// Areas whose workflows are scoped to a Selected Turnus.
export const TURNUS_SCOPED_AREAS = [
  'registrations',
  'health',
  'oddily',
  'vedouci',
] as const satisfies readonly PermissionArea[];

// Default areas granted for support access: everything except health.
export const DEFAULT_SUPPORT_GRANT_AREAS = [
  'registrations',
  'campSettings',
  'oddily',
  'vedouci',
] as const satisfies readonly PermissionArea[];

// Ordered: each level includes the ones before it.
export const PERMISSION_LEVELS = ['none', 'read', 'write'] as const;

export type PermissionLevel = (typeof PERMISSION_LEVELS)[number];

export type Permissions = Readonly<Record<PermissionArea, PermissionLevel>>;

/**
 * Whether a held level includes a needed one: write includes read, and anything includes none.
 * @param held the level a membership holds
 * @param needed the level something requires
 */
export function levelIncludes(held: PermissionLevel, needed: PermissionLevel): boolean {
  return PERMISSION_LEVELS.indexOf(held) >= PERMISSION_LEVELS.indexOf(needed);
}

// A level in every area, as the API answers and an Owner sets them.
export const permissionsSchema = z.record(z.enum(PERMISSION_AREAS), z.enum(PERMISSION_LEVELS));
