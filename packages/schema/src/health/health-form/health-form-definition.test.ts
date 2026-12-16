import { describe, expect, it } from 'vitest';

import type { CustomField } from '@repo/schema/form-engine';

import { healthMedicationsSchema } from '../health-sections/health-sections.ts';
import {
  checkHealthAnswers,
  DEFAULT_HEALTH_FORM_DEFINITION,
  diffHealthVersions,
  healthFormDefinitionSchema,
  healthFormFields,
  type HealthFormDefinition,
} from './health-form-definition.ts';

const CUSTOM_TEXT_ID = '0190a2b4-0000-7000-8000-000000000101';
const CUSTOM_CHOICE_ID = '0190a2b4-0000-7000-8000-000000000102';
const CUSTOM_YES_NO_ID = '0190a2b4-0000-7000-8000-000000000103';

const CUSTOM_TEXT: CustomField = {
  id: CUSTOM_TEXT_ID,
  type: 'short_text',
  label: 'Očkování proti klíšťové encefalitidě',
  hint: 'Rok poslední dávky',
  required: true,
  scope: 'participant',
  health: true,
};

const CUSTOM_CHOICE: CustomField = {
  id: CUSTOM_CHOICE_ID,
  type: 'single_choice',
  label: 'Nošení brýlí',
  hint: null,
  required: false,
  scope: 'participant',
  health: true,
  options: [
    { id: 'never', label: 'Nenosí', surcharge: null, needsVerification: false },
    { id: 'always', label: 'Stále', surcharge: null, needsVerification: false },
  ],
};

const CUSTOM_YES_NO: CustomField = {
  id: CUSTOM_YES_NO_ID,
  type: 'yes_no',
  label: 'Souhlas s podáním běžných analgetik',
  hint: null,
  required: true,
  scope: 'participant',
  health: true,
  surcharge: null,
  needsVerification: false,
};

describe('healthFormDefinitionSchema', () => {
  it('accepts the default preset and valid health custom questions', () => {
    expect(healthFormDefinitionSchema.safeParse(DEFAULT_HEALTH_FORM_DEFINITION).success).toBe(true);
    expect(
      healthFormDefinitionSchema.safeParse({
        ...DEFAULT_HEALTH_FORM_DEFINITION,
        custom: [CUSTOM_TEXT, CUSTOM_CHOICE, CUSTOM_YES_NO],
        medications: 'required',
        attachments: 'off',
      }).success,
    ).toBe(true);
  });

  it('rejects unknown standard keys, non-health custom fields, registration-scoped custom fields, and surcharges', () => {
    const unknownKey = healthFormDefinitionSchema.safeParse({
      ...DEFAULT_HEALTH_FORM_DEFINITION,
      standard: [{ key: 'tshirtSize', state: 'optional' }],
    });
    expect(unknownKey.success).toBe(false);

    const nonHealth = healthFormDefinitionSchema.safeParse({
      ...DEFAULT_HEALTH_FORM_DEFINITION,
      custom: [{ ...CUSTOM_TEXT, health: false }],
    });
    expect(nonHealth.success).toBe(false);
    expect(nonHealth.error?.issues.map((issue) => issue.message)).toContain('health_field_must_be_health');

    const wrongScope = healthFormDefinitionSchema.safeParse({
      ...DEFAULT_HEALTH_FORM_DEFINITION,
      custom: [{ ...CUSTOM_TEXT, scope: 'registration' }],
    });
    expect(wrongScope.success).toBe(false);
    expect(wrongScope.error?.issues.map((issue) => issue.message)).toContain('health_field_scope_participant');

    const choiceSurcharge = healthFormDefinitionSchema.safeParse({
      ...DEFAULT_HEALTH_FORM_DEFINITION,
      custom: [
        {
          ...CUSTOM_CHOICE,
          options: [{ id: 'always', label: 'Stále', surcharge: 150, needsVerification: false }],
        },
      ],
    });
    expect(choiceSurcharge.success).toBe(false);
    expect(choiceSurcharge.error?.issues.map((issue) => issue.message)).toContain('form_health_surcharge');

    const yesNoSurcharge = healthFormDefinitionSchema.safeParse({
      ...DEFAULT_HEALTH_FORM_DEFINITION,
      custom: [{ ...CUSTOM_YES_NO, surcharge: -100, needsVerification: false }],
    });
    expect(yesNoSurcharge.success).toBe(false);
    expect(yesNoSurcharge.error?.issues.map((issue) => issue.message)).toContain('form_health_surcharge');

    const nonHealthWithSurcharge = healthFormDefinitionSchema.safeParse({
      ...DEFAULT_HEALTH_FORM_DEFINITION,
      custom: [{ ...CUSTOM_YES_NO, health: false, surcharge: 200, needsVerification: false }],
    });
    expect(nonHealthWithSurcharge.success).toBe(false);
    expect(nonHealthWithSurcharge.error?.issues.map((issue) => issue.message)).toContain('health_field_must_be_health');

    const insurerOtherWithoutInsurer = healthFormDefinitionSchema.safeParse({
      ...DEFAULT_HEALTH_FORM_DEFINITION,
      standard: DEFAULT_HEALTH_FORM_DEFINITION.standard.map((entry) =>
        entry.key === 'insurer' ? { key: 'insurer', state: 'off' } : entry,
      ),
    });
    expect(insurerOtherWithoutInsurer.success).toBe(false);
    expect(insurerOtherWithoutInsurer.error?.issues.map((issue) => issue.message)).toContain(
      'health_insurer_other_without_insurer',
    );
  });
});

describe('checkHealthAnswers', () => {
  const definition: HealthFormDefinition = {
    standard: [
      { key: 'insurer', state: 'required' },
      { key: 'insurerOther', state: 'optional' },
      { key: 'gpName', state: 'optional' },
      { key: 'gpPhone', state: 'off' },
      { key: 'hasEpipen', state: 'required' },
      { key: 'swimmer', state: 'optional' },
    ],
    custom: [CUSTOM_TEXT, CUSTOM_CHOICE],
    medications: 'optional',
    attachments: 'optional',
  };

  it('lists only enabled Health fields without registration core fields', () => {
    const keys = healthFormFields(definition).map((field) => field.key);

    expect(keys).toEqual([
      'insurer',
      'insurerOther',
      'gpName',
      'hasEpipen',
      'swimmer',
      CUSTOM_TEXT_ID,
      CUSTOM_CHOICE_ID,
    ]);
  });

  it('validates and normalises answers and medications in complete mode', () => {
    const result = checkHealthAnswers(definition, {
      answers: {
        insurer: 'other',
        insurerOther: '  Pojišťovna cizinců  ',
        gpName: ' MUDr. Jan Pokusník ',
        hasEpipen: true,
        swimmer: 'weak',
        [CUSTOM_TEXT_ID]: '  2025  ',
        [CUSTOM_CHOICE_ID]: 'always',
      },
      medications: [
        { name: '  Xyzal  ', dosage: ' 1 tbl večer ', purpose: '  Alergie  ', selfAdminister: false },
        { name: 'Ventolin', dosage: '1 vdech při potížích', purpose: '   ', selfAdminister: true },
      ],
    });

    expect(result.errors).toEqual([]);
    expect(result.value).toEqual({
      answers: {
        insurer: 'other',
        insurerOther: 'Pojišťovna cizinců',
        gpName: 'MUDr. Jan Pokusník',
        hasEpipen: true,
        swimmer: 'weak',
        [CUSTOM_TEXT_ID]: '2025',
        [CUSTOM_CHOICE_ID]: 'always',
      },
      medications: [
        { name: 'Xyzal', dosage: '1 tbl večer', purpose: 'Alergie', selfAdminister: false },
        { name: 'Ventolin', dosage: '1 vdech při potížích', purpose: null, selfAdminister: true },
      ],
    });
  });

  it('enforces required fields in complete mode and allows partial answers in draft mode', () => {
    const complete = checkHealthAnswers(definition, { answers: { gpName: 'MUDr. Jana Pokusníková' } });
    expect(complete.errors).toEqual([
      { path: ['answers', 'insurer'], code: 'form_answer_required' },
      { path: ['answers', 'hasEpipen'], code: 'form_answer_required' },
      { path: ['answers', CUSTOM_TEXT_ID], code: 'form_answer_required' },
    ]);

    const draft = checkHealthAnswers(definition, { answers: { gpName: 'MUDr. Jana Pokusníková' } }, { mode: 'draft' });
    expect(draft.errors).toEqual([]);
    expect(draft.value.answers).toEqual({ gpName: 'MUDr. Jana Pokusníková' });
  });

  it('pairs insurer "other" with insurerOther: requires it on complete, drops it for coded insurers', () => {
    const missingOther = checkHealthAnswers(definition, {
      answers: { insurer: 'other', hasEpipen: false, [CUSTOM_TEXT_ID]: '2025' },
    });
    expect(missingOther.errors).toEqual([{ path: ['answers', 'insurerOther'], code: 'form_answer_required' }]);

    const draftMissingOther = checkHealthAnswers(definition, { answers: { insurer: 'other' } }, { mode: 'draft' });
    expect(draftMissingOther.errors).toEqual([]);
    expect(draftMissingOther.value.answers).toEqual({ insurer: 'other' });

    const codedWithStaleOther = checkHealthAnswers(definition, {
      answers: {
        insurer: '111',
        insurerOther: 'Zastaralý text',
        hasEpipen: false,
        [CUSTOM_TEXT_ID]: '2025',
      },
    });
    expect(codedWithStaleOther.errors).toEqual([]);
    expect(codedWithStaleOther.value.answers).toEqual({
      insurer: '111',
      hasEpipen: false,
      [CUSTOM_TEXT_ID]: '2025',
    });

    const requiredOtherWithCodedInsurer = checkHealthAnswers(
      {
        ...definition,
        standard: definition.standard.map((entry) =>
          entry.key === 'insurerOther' ? { key: 'insurerOther', state: 'required' } : entry,
        ),
      },
      { answers: { insurer: '111', hasEpipen: false, [CUSTOM_TEXT_ID]: '2025' } },
    );
    expect(requiredOtherWithCodedInsurer.errors).toEqual([]);
  });

  it('rejects answers to disabled or unknown keys and invalid types or lengths', () => {
    const result = checkHealthAnswers(definition, {
      answers: {
        insurer: '999',
        gpPhone: '+420 111 222 333',
        firstName: 'Petr',
        hasEpipen: 'yes',
        [CUSTOM_TEXT_ID]: 'a'.repeat(201),
      },
    });

    expect(result.errors).toEqual([
      { path: ['answers', 'insurer'], code: 'form_answer_invalid' },
      { path: ['answers', 'hasEpipen'], code: 'form_answer_invalid' },
      { path: ['answers', CUSTOM_TEXT_ID], code: 'form_answer_too_long', params: { max: 200 } },
      { path: ['answers', 'gpPhone'], code: 'form_answer_unknown' },
      { path: ['answers', 'firstName'], code: 'form_answer_unknown' },
    ]);
  });

  it('validates medication items: non-empty name and dosage, max 20 items, required and disabled section rules', () => {
    const emptyFields = checkHealthAnswers(definition, {
      answers: { insurer: '111', hasEpipen: false, [CUSTOM_TEXT_ID]: '2024' },
      medications: [{ name: '   ', dosage: '', purpose: 'x'.repeat(501), selfAdminister: false }],
    });
    expect(emptyFields.errors).toEqual([
      { path: ['medications', 0, 'name'], code: 'form_answer_required' },
      { path: ['medications', 0, 'dosage'], code: 'form_answer_required' },
      { path: ['medications', 0, 'purpose'], code: 'form_answer_too_long', params: { max: 500 } },
    ]);

    const twentyItems = Array.from({ length: 20 }, (_, i) => ({
      name: `Lék ${i + 1}`,
      dosage: '1 tbl',
      selfAdminister: false,
    }));
    expect(healthMedicationsSchema.safeParse(twentyItems).success).toBe(true);
    expect(
      healthMedicationsSchema.safeParse([...twentyItems, { name: 'Lék 21', dosage: '1 tbl', selfAdminister: false }])
        .success,
    ).toBe(false);

    const tooMany = checkHealthAnswers(definition, {
      answers: { insurer: '111', hasEpipen: false, [CUSTOM_TEXT_ID]: '2024' },
      medications: [...twentyItems, { name: 'Lék 21', dosage: '1 tbl', selfAdminister: false }],
    });
    expect(tooMany.errors).toEqual([
      { path: ['medications'], code: 'health_medications_too_many', params: { max: 20 } },
    ]);

    const requiredMeds = checkHealthAnswers(
      { ...definition, medications: 'required' },
      { answers: { insurer: '111', hasEpipen: false, [CUSTOM_TEXT_ID]: '2024' }, medications: [] },
    );
    expect(requiredMeds.errors).toEqual([{ path: ['medications'], code: 'form_answer_required' }]);

    const disabledMeds = checkHealthAnswers(
      { ...definition, medications: 'off' },
      {
        answers: { insurer: '111', hasEpipen: false, [CUSTOM_TEXT_ID]: '2024' },
        medications: [{ name: 'Xyzal', dosage: '1 tbl', selfAdminister: false }],
      },
    );
    expect(disabledMeds.errors).toEqual([{ path: ['medications'], code: 'health_medications_disabled' }]);
  });
});

describe('diffHealthVersions', () => {
  it('detects added, removed, changed custom fields, newly required fields, and section toggles', () => {
    const v1: HealthFormDefinition = {
      standard: [
        { key: 'insurer', state: 'optional' },
        { key: 'cave', state: 'required' },
        { key: 'bedwetting', state: 'optional' },
        { key: 'swimmer', state: 'off' },
      ],
      custom: [CUSTOM_TEXT, CUSTOM_CHOICE],
      medications: 'optional',
      attachments: 'optional',
    };

    const v2: HealthFormDefinition = {
      standard: [
        { key: 'insurer', state: 'required' },
        { key: 'cave', state: 'required' },
        { key: 'bedwetting', state: 'off' },
        { key: 'swimmer', state: 'required' },
      ],
      custom: [{ ...CUSTOM_TEXT, type: 'long_text' }, { ...CUSTOM_CHOICE, required: true }, CUSTOM_YES_NO],
      medications: 'required',
      attachments: 'off',
    };

    expect(diffHealthVersions(v1, v2)).toEqual({
      added: ['swimmer', CUSTOM_YES_NO_ID],
      removed: ['bedwetting'],
      changed: [CUSTOM_TEXT_ID],
      requiredAdded: ['insurer', 'swimmer', CUSTOM_CHOICE_ID, CUSTOM_YES_NO_ID],
      medications: { from: 'optional', to: 'required' },
      attachments: { from: 'optional', to: 'off' },
    });
  });

  it('reports no section changes when medications and attachments keep their state', () => {
    expect(diffHealthVersions(DEFAULT_HEALTH_FORM_DEFINITION, DEFAULT_HEALTH_FORM_DEFINITION)).toEqual({
      added: [],
      removed: [],
      changed: [],
      requiredAdded: [],
      medications: null,
      attachments: null,
    });
  });
});
