// Bezinfekčnost vedoucích input & output: structurally carries only name and optional birthDate
// (deliberately omitting rodné číslo).
export interface BezinfekcnostVedouciLeader {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly birthDate: string | null;
}

export interface BezinfekcnostVedoucichModel {
  readonly leaders: readonly BezinfekcnostVedouciLeader[];
}

/**
 * Sort Turnus-assigned Vedoucí in Czech locale by surname, then first name, preserving optional birthDate
 * (blank writable line on PDF when null) and never carrying rodné číslo.
 * @param leaders Turnus-assigned Vedoucí
 */
export function buildBezinfekcnostVedoucich(
  leaders: readonly BezinfekcnostVedouciLeader[],
): BezinfekcnostVedoucichModel {
  return {
    leaders: [...leaders]
      .map(({ id, firstName, lastName, birthDate }) => ({ id, firstName, lastName, birthDate }))
      .sort(
        (one, other) =>
          one.lastName.localeCompare(other.lastName, 'cs') ||
          one.firstName.localeCompare(other.firstName, 'cs') ||
          one.id.localeCompare(other.id),
      ),
  };
}
