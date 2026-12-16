import { describe, expect, it } from 'vitest';

import { DEFAULT_HEALTH_FORM_DEFINITION } from '../health-form/health-form-definition.ts';
import {
  HEALTH_ATTACHMENT_CONTENT_TYPES,
  HEALTH_ATTACHMENT_MAX_BYTES,
  HEALTH_ATTACHMENT_MAX_COUNT,
  HEALTH_MEDICATION_MAX_COUNT,
} from '../health-sections/health-sections.ts';
import {
  HEALTH_FIELD_CATALOGUE,
  HEALTH_INSURER_CODES,
  HEALTH_SWIMMER_LEVELS,
  isHealthFieldKey,
} from './health-field-catalogue.ts';

const EXPECTED_KEYS = [
  'insurer',
  'insurerOther',
  'gpName',
  'gpPhone',
  'cave',
  'hasEpipen',
  'allergiesFood',
  'allergiesInsect',
  'allergiesMedication',
  'allergiesOther',
  'dietRestrictions',
  'bedwetting',
  'swimmer',
  'chronicConditions',
  'psychologicalNotes',
  'additionalInfo',
] as const;

describe('HEALTH_FIELD_CATALOGUE', () => {
  it('defines all Domino standard keys, all per-Participant and unconditionally health sensitivity', () => {
    expect(Object.keys(HEALTH_FIELD_CATALOGUE)).toEqual([...EXPECTED_KEYS]);

    for (const [key, spec] of Object.entries(HEALTH_FIELD_CATALOGUE)) {
      expect(spec.scope).toBe('participant');
      expect(spec.sensitivity).toBe('health');
      expect(spec.labelKey).toBe(`health.standard.${key}.label`);
      expect(isHealthFieldKey(key)).toBe(true);
    }

    expect(isHealthFieldKey('firstName')).toBe(false);
    expect(isHealthFieldKey('healthNote')).toBe(false);
  });

  it('includes Czech public insurer codes plus other, swimmer levels, and yes/no inputs', () => {
    expect(HEALTH_INSURER_CODES).toEqual(['111', '201', '205', '207', '209', '211', '213', 'other']);
    expect(HEALTH_FIELD_CATALOGUE.insurer.options.map((option) => option.value)).toEqual([...HEALTH_INSURER_CODES]);
    expect(HEALTH_FIELD_CATALOGUE.swimmer.options.map((option) => option.value)).toEqual([...HEALTH_SWIMMER_LEVELS]);
    expect(HEALTH_FIELD_CATALOGUE.hasEpipen.input).toBe('yes_no');
    expect(HEALTH_FIELD_CATALOGUE.bedwetting.input).toBe('yes_no');
  });

  it('seeds Domino defaults with every standard field optional, medications optional, attachments optional', () => {
    expect(DEFAULT_HEALTH_FORM_DEFINITION.standard).toEqual(EXPECTED_KEYS.map((key) => ({ key, state: 'optional' })));
    expect(DEFAULT_HEALTH_FORM_DEFINITION.custom).toEqual([]);
    expect(DEFAULT_HEALTH_FORM_DEFINITION.medications).toBe('optional');
    expect(DEFAULT_HEALTH_FORM_DEFINITION.attachments).toBe('optional');
  });

  it('exposes medication and medical attachment limits matching the spec', () => {
    expect(HEALTH_MEDICATION_MAX_COUNT).toBe(20);
    expect(HEALTH_ATTACHMENT_MAX_COUNT).toBe(10);
    expect(HEALTH_ATTACHMENT_MAX_BYTES).toBe(10 * 1024 * 1024);
    expect(HEALTH_ATTACHMENT_CONTENT_TYPES).toEqual(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);
  });
});
