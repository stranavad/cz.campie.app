import { describe, expect, it } from 'vitest';

import { computeHealthTriageFlags, EMPTY_TRIAGE_FLAGS, resolveClinicalInsurer } from './health-record-triage.ts';

describe('computeHealthTriageFlags', () => {
  it('returns empty flags when no answers or medications are present', () => {
    expect(computeHealthTriageFlags({}, [])).toEqual(EMPTY_TRIAGE_FLAGS);
  });

  it('sets hasEpipen independently of cave even when cave is empty or whitespace', () => {
    const flags = computeHealthTriageFlags({ hasEpipen: true, cave: '   ' }, []);

    expect(flags.hasEpipen).toBe(true);
    expect(flags.hasCave).toBe(false);
  });

  it('detects allergies across any of the four allergy fields', () => {
    expect(computeHealthTriageFlags({ allergiesFood: 'Arašídy' }, []).hasAllergies).toBe(true);
    expect(computeHealthTriageFlags({ allergiesInsect: 'Vosa' }, []).hasAllergies).toBe(true);
    expect(computeHealthTriageFlags({ allergiesMedication: 'Penicilin' }, []).hasAllergies).toBe(true);
    expect(computeHealthTriageFlags({ allergiesOther: 'Pyl' }, []).hasAllergies).toBe(true);
    expect(computeHealthTriageFlags({ allergiesFood: '  ', allergiesInsect: '' }, []).hasAllergies).toBe(false);
  });

  it('extracts cave, medications, diet, swimmer level and bedwetting accurately', () => {
    const flags = computeHealthTriageFlags(
      {
        cave: 'Anafylaxe po bodnutí vosou',
        hasEpipen: true,
        dietRestrictions: 'Bezlepková dieta',
        swimmer: 'no',
        bedwetting: true,
      },
      [{ name: 'Ventolin', dosage: '2 vdechy dle potřeby', purpose: 'Astma', selfAdminister: false }],
    );

    expect(flags).toEqual({
      hasCave: true,
      hasEpipen: true,
      hasAllergies: false,
      hasMedications: true,
      hasDiet: true,
      swimmer: 'no',
      bedwetting: true,
    });
  });

  it('ignores unexpected swimmer values and preserves explicit false bedwetting', () => {
    const flags = computeHealthTriageFlags({ swimmer: 'invalid', bedwetting: false }, []);

    expect(flags.swimmer).toBeNull();
    expect(flags.bedwetting).toBe(false);
  });
});

describe('resolveClinicalInsurer', () => {
  it('prefers the Health record insurer code over the registration answer', () => {
    expect(resolveClinicalInsurer({ insurer: '205' }, { insurer: '111' })).toBe('205');
  });

  it('resolves custom insurerOther when Health record insurer is other', () => {
    expect(
      resolveClinicalInsurer({ insurer: 'other', insurerOther: '  Slavia pojišťovna  ' }, { insurer: '111' }),
    ).toBe('Slavia pojišťovna');
    expect(resolveClinicalInsurer({ insurer: 'other' }, {})).toBe('other');
  });

  it('falls back to registration insurer when Health record has none', () => {
    expect(resolveClinicalInsurer({}, { insurer: '111' })).toBe('111');
    expect(resolveClinicalInsurer({}, {})).toBeNull();
  });
});
