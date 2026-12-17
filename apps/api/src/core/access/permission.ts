import { Reflector } from '@nestjs/core';

import { levelIncludes, type PermissionArea, type PermissionLevel, type Permissions } from '@repo/schema/admins';

// A level a route can require; none is required of nobody.
type RequiredLevel = Exclude<PermissionLevel, 'none'>;

export interface AreaRequirement {
  readonly area: PermissionArea;
  readonly level: RequiredLevel;
}

// What an admin route requires of the membership the request acts through: a level in one area, any of
// several area levels, Webhooks access (Owners or a support grant with allowWebhooks), being an Owner, or
// only being a member, for what every member may see.
export type PermissionRequirement =
  | AreaRequirement
  | { readonly anyOf: readonly AreaRequirement[] }
  | { readonly webhooks: RequiredLevel }
  | { readonly owner: true }
  | { readonly member: true };

// The membership an admin request acts through, as the access guard resolved it.
export interface MemberAccess {
  // Null for the Platform operator under a support grant, who is no member.
  readonly membershipId: string | null;
  readonly owner: boolean;
  readonly permissions: Permissions;
  // Set when the Platform operator acts under a support grant: whether it allows changes, whether it
  // covers Webhooks, which permission areas it covers, the grant and the session, and whether the session
  // is in the Organisation now: entered under the grant and not left since, each recorded in the
  // Organisation's log.
  readonly support?: {
    readonly allowWrites: boolean;
    readonly allowWebhooks: boolean;
    readonly areas: readonly PermissionArea[];
    readonly grantId: string;
    readonly sessionId: string;
    readonly entered: boolean;
  };
}

// Declared on every route of an admin controller, or on the controller for all its routes, where a route's
// own replaces its controller's; the app refuses to boot with an admin route that has none, and with one
// on a controller that is not admin.
export const RequirePermission = Reflector.createDecorator<PermissionRequirement>();

/**
 * Require a level in an area (`'registrations', 'read'`), Webhooks access (`'webhooks', 'read' | 'write'`),
 * being an Owner (`'owner'`), or only being a member (`'member'`).
 * @param requirement the area and its level, or the role
 */
export function Requires(
  ...requirement: [area: PermissionArea, level: RequiredLevel] | ['webhooks', RequiredLevel] | ['owner'] | ['member']
): ClassDecorator & MethodDecorator {
  if (requirement.length === 2) {
    const [target, level] = requirement;

    if (target === 'webhooks') {
      return RequirePermission({ webhooks: level });
    }

    return RequirePermission({ area: target, level });
  }

  return RequirePermission(requirement[0] === 'owner' ? { owner: true } : { member: true });
}

/**
 * Require at least one of the listed area levels (e.g. any Turnus-scoped read permission).
 * @param requirements the area-level alternatives
 */
export function RequiresAny(
  ...requirements: readonly (readonly [area: PermissionArea, level: RequiredLevel])[]
): ClassDecorator & MethodDecorator {
  return RequirePermission({
    anyOf: requirements.map(([area, level]) => ({ area, level })),
  });
}

// Marks the changes the Platform operator makes under a read-only support grant, and before entering:
// entering and leaving.
export const SupportEntry = Reflector.createDecorator<true>();

/**
 * Whether a membership meets a requirement. An Owner meets every one, at write in every area; a Platform
 * operator under a support grant meets only requirements in areas covered by that grant.
 * @param member the membership the request acts through
 * @param requirement what is required
 */
export function allows(member: MemberAccess, requirement: PermissionRequirement): boolean {
  if (member.owner || 'member' in requirement) {
    return true;
  }

  if ('owner' in requirement) {
    return false;
  }

  if ('webhooks' in requirement) {
    return (
      member.support !== undefined &&
      member.support.allowWebhooks &&
      (requirement.webhooks === 'read' || member.support.allowWrites)
    );
  }

  const meets = ({ area, level }: AreaRequirement) =>
    (member.support === undefined || member.support.areas.includes(area)) &&
    levelIncludes(member.permissions[area], level);

  if ('anyOf' in requirement) {
    return requirement.anyOf.some(meets);
  }

  return meets(requirement);
}
