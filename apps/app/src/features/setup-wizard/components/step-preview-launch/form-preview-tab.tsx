import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  REGISTRATION_FIELD_CATALOGUE,
  type PublicCamp,
  type PublicTurnus,
  type RegistrationForm,
} from '@repo/schema/camps';
import { formFields, type AnswerValue } from '@repo/schema/form-engine';
import { czechDate, czk } from '@repo/schema/shared';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { brandAttributes } from '@/core/branding';
import { DeclarationCheckbox, RegistrationField } from '@/core/registration-form';

interface FormPreviewTabProps {
  camp: PublicCamp;
  turnus: PublicTurnus | null;
  form: RegistrationForm;
  onGoToFormStep: () => void;
}

// Tab (b): interactive live preview of the Camp's real registration form, branded with its accent colour.
export function FormPreviewTab({ camp, turnus, form, onGoToFormStep }: FormPreviewTabProps) {
  const { t } = useTranslation('setupWizard');
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>({});
  const [ticked, setTicked] = useState<readonly string[]>([]);

  const renderSection = (scope: 'participant' | 'registration') =>
    formFields(form.draft, REGISTRATION_FIELD_CATALOGUE, scope).map((field) => (
      <RegistrationField
        key={`${scope}-${field.key}`}
        field={field}
        value={answers[`${scope}-${field.key}`]}
        onChange={(value) => setAnswers((current) => ({ ...current, [`${scope}-${field.key}`]: value }))}
      />
    ));

  return (
    <div className="flex flex-col gap-4">
      {form.latest === null ? (
        <Alert variant="warning">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{t('step5.formTab.unpublishedWarning')}</span>
            <Button type="button" variant="outline" size="sm" onClick={onGoToFormStep}>
              {t('step5.formTab.goToForm')}
            </Button>
          </div>
        </Alert>
      ) : null}

      <div
        {...brandAttributes(camp.accentColour)}
        className="flex flex-col gap-6 rounded-3xl border border-border bg-background p-5 sm:p-6"
      >
        <div className="flex flex-col gap-1 border-b border-border-subtle pb-4">
          <h3 className="font-display text-xl font-extrabold">{t('step5.formTab.heading', { camp: camp.name })}</h3>
          {turnus === null ? null : (
            <p className="text-sm font-medium text-brand-text">
              {t('step5.formTab.turnusInfo', {
                name: turnus.name,
                start: czechDate(turnus.startDate),
                end: czechDate(turnus.endDate),
                price: czk(turnus.basePrice),
              })}
            </p>
          )}
          <p className="text-[13px] text-muted-foreground">{t('step5.formTab.note')}</p>
        </div>

        <div className="flex max-w-xl flex-col gap-5">
          <h4 className="font-display text-lg font-bold">{t('step5.formTab.childSection')}</h4>
          {renderSection('participant')}

          <h4 className="font-display text-lg font-bold">{t('step5.formTab.guardianSection')}</h4>
          {renderSection('registration')}

          {form.declarations.length > 0 ? (
            <div className="flex flex-col gap-3 border-t border-border-subtle pt-4">
              <h4 className="font-display text-lg font-bold">{t('step5.formTab.declarationsSection')}</h4>
              {form.declarations.map((declaration) => (
                <DeclarationCheckbox
                  key={declaration.id}
                  declaration={declaration}
                  checked={ticked.includes(declaration.id)}
                  onChange={(checked) =>
                    setTicked((current) =>
                      checked ? [...current, declaration.id] : current.filter((id) => id !== declaration.id),
                    )
                  }
                />
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
