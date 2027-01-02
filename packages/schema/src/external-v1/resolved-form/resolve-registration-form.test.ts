import { describe, expect, it } from 'vitest';

import { REGISTRATION_FIELD_CATALOGUE } from '@repo/schema/camps';
import { CORE_FIELDS, type FormDefinition } from '@repo/schema/form-engine';

import { resolveExternalV1FormFields, resolveExternalV1RegistrationForm } from './resolve-registration-form.ts';

describe('resolveExternalV1RegistrationForm', () => {
  it('resolves all locked core fields with Czech labels and proper types', () => {
    const fields = resolveExternalV1FormFields({ standard: [], custom: [] });

    expect(fields.map((f) => f.key)).toEqual(CORE_FIELDS.map((f) => f.key));
    expect(fields.every((f) => f.kind === 'core')).toBe(true);
    expect(fields.every((f) => !f.label.includes('form.core.'))).toBe(true);
    expect(fields.find((f) => f.key === 'birthDate')).toMatchObject({
      type: 'date',
      scope: 'participant',
      required: true,
      label: 'Datum narození',
    });
    expect(fields.find((f) => f.key === 'guardianEmail')).toMatchObject({
      type: 'email',
      scope: 'registration',
      required: true,
      label: 'E-mail',
    });
    expect(fields.find((f) => f.key === 'guardianPhone')).toMatchObject({
      type: 'phone',
      scope: 'registration',
      required: true,
      label: 'Telefon',
    });
    expect(fields.find((f) => f.key === 'secondGuardianEmail')).toMatchObject({
      type: 'email',
      scope: 'registration',
      required: false,
    });
  });

  it('omits off standard fields, resolves optional vs required, and provides Czech labels for every catalogue field', () => {
    const allKeys = Object.keys(REGISTRATION_FIELD_CATALOGUE);
    const definition: FormDefinition = {
      standard: allKeys.map((key, index) => ({
        key,
        state: index === 0 ? 'off' : index % 2 === 0 ? 'required' : 'optional',
        ...(key === 'transport'
          ? {
              options: [
                { id: 'praha', label: 'Autobus z Prahy' },
                { id: 'brno', label: 'Autobus z Brna' },
              ],
            }
          : {}),
      })),
      custom: [],
    };

    const resolved = resolveExternalV1FormFields(definition);
    const standardFields = resolved.filter((f) => f.kind === 'standard');

    expect(standardFields).toHaveLength(allKeys.length - 1);
    expect(standardFields.find((f) => f.key === allKeys[0])).toBeUndefined();

    for (const field of standardFields) {
      expect(field.label.length).toBeGreaterThan(0);
      expect(field.label).not.toMatch(/^form\./);
    }

    const optionLabels = standardFields.flatMap((field) => field.options ?? []).map((opt) => opt.label);
    expect(optionLabels.length).toBeGreaterThan(0);

    for (const label of optionLabels) {
      expect(label.length).toBeGreaterThan(0);
      expect(label).not.toMatch(/^form\./);
    }

    const transport = standardFields.find((f) => f.key === 'transport');
    expect(transport).toMatchObject({
      type: 'single_choice',
      scope: 'registration',
      label: 'Doprava na tábor',
      options: [
        { value: 'own', label: 'Vlastní doprava', surcharge: null, needsVerification: false },
        { value: 'praha', label: 'Autobus z Prahy', surcharge: null, needsVerification: false },
        { value: 'brno', label: 'Autobus z Brna', surcharge: null, needsVerification: false },
      ],
    });

    const birthNumber = standardFields.find((f) => f.key === 'birthNumber');
    expect(birthNumber).toMatchObject({
      type: 'birth_number',
      label: 'Rodné číslo',
      hint: 'Rodné číslo musí odpovídat datu narození. Ukládáme ho šifrovaně.',
    });
  });

  it('resolves all custom field types, surcharges, verification flags and declarations with hasFile', () => {
    const customIds = {
      shortText: '01950000-0000-7000-8000-000000000001',
      longText: '01950000-0000-7000-8000-000000000002',
      number: '01950000-0000-7000-8000-000000000003',
      date: '01950000-0000-7000-8000-000000000004',
      yesNo: '01950000-0000-7000-8000-000000000005',
      singleChoice: '01950000-0000-7000-8000-000000000006',
      multipleChoice: '01950000-0000-7000-8000-000000000007',
    };

    const form = resolveExternalV1RegistrationForm({
      privacyNoticeUrl: 'https://tabor.example.com/letni-tabor/osobni-udaje',
      version: 3,
      publishedAt: '2026-12-01T10:00:00.000Z',
      maxParticipants: 4,
      definition: {
        standard: [{ key: 'gender', state: 'required' }],
        custom: [
          {
            id: customIds.shortText,
            type: 'short_text',
            label: 'Přezdívka',
            hint: 'Jak dítěti říkáte',
            required: false,
            scope: 'participant',
            health: false,
          },
          {
            id: customIds.longText,
            type: 'long_text',
            label: 'Poznámka',
            hint: null,
            required: false,
            scope: 'registration',
            health: false,
          },
          {
            id: customIds.number,
            type: 'number',
            label: 'Počet let na táboře',
            hint: null,
            required: false,
            scope: 'participant',
            health: false,
          },
          {
            id: customIds.date,
            type: 'date',
            label: 'Datum odjezdu',
            hint: null,
            required: false,
            scope: 'registration',
            health: false,
          },
          {
            id: customIds.yesNo,
            type: 'yes_no',
            label: 'Věrnostní sleva',
            hint: 'Dítě už s námi jelo',
            required: false,
            scope: 'participant',
            health: false,
            surcharge: -300,
            needsVerification: true,
          },
          {
            id: customIds.singleChoice,
            type: 'single_choice',
            label: 'Strava',
            hint: null,
            required: true,
            scope: 'participant',
            health: false,
            options: [
              { id: 'bezna', label: 'Běžná', surcharge: null, needsVerification: false },
              { id: 'bezlepkova', label: 'Bezlepková', surcharge: 450, needsVerification: false },
            ],
          },
          {
            id: customIds.multipleChoice,
            type: 'multiple_choice',
            label: 'Doplňky',
            hint: null,
            required: false,
            scope: 'participant',
            health: false,
            options: [
              { id: 'tricko', label: 'Tričko', surcharge: 250, needsVerification: false },
              { id: 'ksub', label: 'Kšiltovka', surcharge: 200, needsVerification: false },
            ],
          },
        ],
      },
      declarations: [
        {
          id: '01950000-0000-7000-8000-000000000099',
          text: 'Souhlasím s podmínkami',
          mandatory: true,
          url: 'https://tabor.example.cz/podminky',
          fileId: '01950000-0000-7000-8000-0000000000aa',
        },
        {
          id: '01950000-0000-7000-8000-000000000098',
          text: 'Přihláška je závazná',
          mandatory: true,
          url: null,
          fileId: null,
        },
      ],
    });

    expect(form.version).toBe(3);
    expect(form.maxParticipants).toBe(4);
    expect(form.declarations).toEqual([
      {
        id: '01950000-0000-7000-8000-000000000099',
        text: 'Souhlasím s podmínkami',
        mandatory: true,
        url: 'https://tabor.example.cz/podminky',
        hasFile: true,
      },
      {
        id: '01950000-0000-7000-8000-000000000098',
        text: 'Přihláška je závazná',
        mandatory: true,
        url: null,
        hasFile: false,
      },
    ]);

    const customFields = form.fields.filter((f) => f.kind === 'custom');
    expect(customFields.map((f) => f.key)).toEqual(Object.values(customIds));
    expect(customFields.find((f) => f.key === customIds.yesNo)).toMatchObject({
      type: 'yes_no',
      surcharge: -300,
      needsVerification: true,
      options: null,
    });
    expect(customFields.find((f) => f.key === customIds.singleChoice)?.options).toEqual([
      { value: 'bezna', label: 'Běžná', surcharge: null, needsVerification: false },
      { value: 'bezlepkova', label: 'Bezlepková', surcharge: 450, needsVerification: false },
    ]);
    expect(customFields.find((f) => f.key === customIds.multipleChoice)?.options).toHaveLength(2);
  });
});
