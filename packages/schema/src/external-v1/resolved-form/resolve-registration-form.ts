import {
  isRegistrationFieldKey,
  REGISTRATION_FIELD_CATALOGUE,
  type Declaration,
  type RegistrationFieldKey,
} from '@repo/schema/camps';
import { CORE_FIELDS, type CoreFieldKey, type FormDefinition } from '@repo/schema/form-engine';

import type {
  ExternalV1FieldOption,
  ExternalV1FieldType,
  ExternalV1RegistrationForm,
  ExternalV1ResolvedField,
} from './resolved-form.resource.ts';

const CORE_FIELD_META: Readonly<Record<CoreFieldKey, { readonly type: ExternalV1FieldType; readonly label: string }>> =
  {
    firstName: { type: 'short_text', label: 'Jméno dítěte' },
    lastName: { type: 'short_text', label: 'Příjmení dítěte' },
    birthDate: { type: 'date', label: 'Datum narození' },
    guardianFirstName: { type: 'short_text', label: 'Jméno zákonného zástupce' },
    guardianLastName: { type: 'short_text', label: 'Příjmení zákonného zástupce' },
    guardianEmail: { type: 'email', label: 'E-mail' },
    guardianPhone: { type: 'phone', label: 'Telefon' },
    secondGuardianFirstName: { type: 'short_text', label: 'Jméno druhého zákonného zástupce' },
    secondGuardianLastName: { type: 'short_text', label: 'Příjmení druhého zákonného zástupce' },
    secondGuardianEmail: { type: 'email', label: 'E-mail druhého zákonného zástupce' },
    secondGuardianPhone: { type: 'phone', label: 'Telefon druhého zákonného zástupce' },
  };

const STANDARD_FIELD_LABELS: Readonly<Record<RegistrationFieldKey, string>> = {
  gender: 'Pohlaví',
  birthNumber: 'Rodné číslo',
  insurer: 'Zdravotní pojišťovna',
  participantAddress: 'Adresa dítěte',
  tshirtSize: 'Velikost trička',
  healthNote: 'Zdravotní stav, alergie a léky',
  campFriend: 'Kamarád do oddílu',
  guardianAddress: 'Adresa zákonného zástupce',
  transport: 'Doprava na tábor',
  howDidYouHear: 'Jak jste se o nás dozvěděli',
};

const STANDARD_FIELD_HINTS: Readonly<Partial<Record<RegistrationFieldKey, string>>> = {
  birthNumber: 'Rodné číslo musí odpovídat datu narození. Ukládáme ho šifrovaně.',
};

const STANDARD_OPTION_LABELS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  gender: {
    boy: 'Chlapec',
    girl: 'Dívka',
  },
  insurer: {
    '111': '111 - Všeobecná zdravotní pojišťovna České republiky',
    '201': '201 - Vojenská zdravotní pojišťovna České republiky',
    '205': '205 - Česká průmyslová zdravotní pojišťovna',
    '207': '207 - Oborová zdravotní pojišťovna zaměstnanců bank, pojišťoven a stavebnictví',
    '209': '209 - Zaměstnanecká pojišťovna Škoda',
    '211': '211 - Zdravotní pojišťovna ministerstva vnitra České republiky',
    '213': '213 - RBP, zdravotní pojišťovna',
  },
  tshirtSize: {
    '116': '116',
    '128': '128',
    '140': '140',
    '152': '152',
    '164': '164',
    xs: 'XS',
    s: 'S',
    m: 'M',
    l: 'L',
    xl: 'XL',
    xxl: 'XXL',
  },
  transport: {
    own: 'Vlastní doprava',
  },
  howDidYouHear: {
    friends: 'Od známých nebo kamarádů',
    returning: 'Jezdíme už dříve',
    internet: 'Internet',
    social: 'Sociální sítě',
    school: 'Škola nebo kroužek',
    print: 'Leták nebo plakát',
    other: 'Jinak',
  },
};

function standardFieldType(
  input: (typeof REGISTRATION_FIELD_CATALOGUE)[RegistrationFieldKey]['input'],
): ExternalV1FieldType {
  switch (input) {
    case 'text':
      return 'short_text';
    case 'long_text':
      return 'long_text';
    case 'birth_number':
      return 'birth_number';
    case 'choice':
    case 'camp_choice':
      return 'single_choice';
  }
}

/**
 * Resolve a published form definition into an ordered, self-describing field list with Czech labels and
 * merged platform + Camp options for external API v1 consumers.
 * @param definition the Camp's published FormDefinition
 */
export function resolveExternalV1FormFields(definition: FormDefinition): ExternalV1ResolvedField[] {
  const fields: ExternalV1ResolvedField[] = [];

  for (const core of CORE_FIELDS) {
    const meta = CORE_FIELD_META[core.key];

    fields.push({
      key: core.key,
      kind: 'core',
      scope: core.scope,
      type: meta.type,
      label: meta.label,
      hint: null,
      required: core.required,
      surcharge: null,
      needsVerification: false,
      options: null,
    });
  }

  for (const entry of definition.standard) {
    if (entry.state === 'off' || !isRegistrationFieldKey(entry.key)) {
      continue;
    }

    const spec = REGISTRATION_FIELD_CATALOGUE[entry.key];
    let resolvedOptions: ExternalV1FieldOption[] | null = null;

    if (spec.input === 'choice' || spec.input === 'camp_choice') {
      const optionLabels = STANDARD_OPTION_LABELS[entry.key] ?? {};
      const platformOptions: ExternalV1FieldOption[] = spec.options.map((opt) => ({
        value: opt.value,
        label: optionLabels[opt.value] ?? opt.value,
        surcharge: null,
        needsVerification: false,
      }));
      const campOptions: ExternalV1FieldOption[] =
        spec.input === 'camp_choice'
          ? (entry.options ?? []).map((opt) => ({
              value: opt.id,
              label: opt.label,
              surcharge: null,
              needsVerification: false,
            }))
          : [];

      resolvedOptions = [...platformOptions, ...campOptions];
    }

    fields.push({
      key: entry.key,
      kind: 'standard',
      scope: spec.scope,
      type: standardFieldType(spec.input),
      label: STANDARD_FIELD_LABELS[entry.key],
      hint: STANDARD_FIELD_HINTS[entry.key] ?? null,
      required: entry.state === 'required',
      surcharge: null,
      needsVerification: false,
      options: resolvedOptions,
    });
  }

  for (const custom of definition.custom) {
    const options: ExternalV1FieldOption[] | null =
      custom.type === 'single_choice' || custom.type === 'multiple_choice'
        ? custom.options.map((opt) => ({
            value: opt.id,
            label: opt.label,
            surcharge: opt.surcharge,
            needsVerification: opt.needsVerification,
          }))
        : null;

    fields.push({
      key: custom.id,
      kind: 'custom',
      scope: custom.scope,
      type: custom.type,
      label: custom.label,
      hint: custom.hint,
      required: custom.required,
      surcharge: custom.type === 'yes_no' ? custom.surcharge : null,
      needsVerification: custom.type === 'yes_no' ? custom.needsVerification : false,
      options,
    });
  }

  return fields;
}

/**
 * Resolve a published RegistrationFormVersion into the external API v1 wire format.
 * @param input version metadata, definition, declarations and the address of the Camp's privacy notice
 */
export function resolveExternalV1RegistrationForm(input: {
  readonly version: number;
  readonly publishedAt: string;
  readonly maxParticipants: number;
  readonly definition: FormDefinition;
  readonly declarations: readonly Declaration[];
  readonly privacyNoticeUrl: string;
}): ExternalV1RegistrationForm {
  return {
    version: input.version,
    publishedAt: input.publishedAt,
    maxParticipants: input.maxParticipants,
    fields: resolveExternalV1FormFields(input.definition),
    declarations: input.declarations.map((declaration) => ({
      id: declaration.id,
      text: declaration.text,
      mandatory: declaration.mandatory,
      url: declaration.privacyNotice === undefined ? declaration.url : input.privacyNoticeUrl,
      hasFile: declaration.fileId !== null,
    })),
  };
}
