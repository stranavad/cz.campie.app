import { ArrowLeftIcon, ArrowRightIcon, CheckCircle2Icon, PencilIcon, PlusIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { Turnus } from '@repo/schema/camps';
import { czechDate, czk } from '@repo/schema/shared';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardTitle } from '@/components/ui/card';
import { useTurnusyQuery } from '@/core/camp-list';
import { WizardTurnusForm } from '@/features/setup-wizard/components/step-turnus/wizard-turnus-form';

interface StepTurnusProps {
  organisationId: string;
  campId: string;
  isPendingApproval: boolean;
  canWrite: boolean;
  onBack: () => void;
  onNext: () => void;
}

type FormMode = { kind: 'closed' } | { kind: 'new'; template: Turnus | null } | { kind: 'edit'; turnus: Turnus };

// Step 3: first Turnus with plain choices, and "+ Přidat další turnus" pre-filling place/capacity/ages/prices.
export function StepTurnus({ organisationId, campId, isPendingApproval, canWrite, onBack, onNext }: StepTurnusProps) {
  const { t } = useTranslation('setupWizard');
  const query = useTurnusyQuery(organisationId, campId);
  const [mode, setMode] = useState<FormMode | null>(null);
  const [justSaved, setJustSaved] = useState(false);

  if (query.isPending) {
    return <p className="text-muted-foreground">{t('loading')}</p>;
  }

  const turnusy = query.data ?? [];
  const activeMode: FormMode =
    mode ?? (turnusy.length === 0 && canWrite ? { kind: 'new', template: null } : { kind: 'closed' });
  const lastTurnus = turnusy.at(-1) ?? null;

  return (
    <Card className="gap-6">
      <div className="flex flex-col gap-1">
        <CardTitle>{t('step3.title')}</CardTitle>
        <CardDescription>{t('step3.description')}</CardDescription>
      </div>

      {justSaved ? (
        <Alert variant="success">
          <CheckCircle2Icon aria-hidden="true" />
          <span>{t('step3.savedNotice')}</span>
        </Alert>
      ) : null}

      {turnusy.length > 0 ? (
        <div className="flex flex-col gap-3">
          <span className="text-sm font-semibold">{t('step3.savedListTitle')}</span>
          <ul className="flex flex-col gap-2.5">
            {turnusy.map((turnus) => (
              <li
                key={turnus.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-muted/35 px-4 py-3"
              >
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="font-semibold break-words">{turnus.name}</span>
                  <span className="text-[13px] text-muted-foreground">
                    {[
                      t('step3.summary.dates', {
                        start: czechDate(turnus.startDate),
                        end: czechDate(turnus.endDate),
                      }),
                      turnus.place,
                      t('step3.summary.capacity', { capacity: turnus.capacity }),
                      czk(turnus.basePrice),
                      turnus.deposit !== null && turnus.deposit > 0
                        ? t('step3.summary.deposit', { amount: czk(turnus.deposit) })
                        : t('step3.summary.noDeposit'),
                    ].join(' · ')}
                  </span>
                </div>
                {canWrite && activeMode.kind === 'closed' ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setJustSaved(false);
                      setMode({ kind: 'edit', turnus });
                    }}
                  >
                    <PencilIcon aria-hidden="true" />
                    {t('step3.editTurnus')}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
          {canWrite && activeMode.kind === 'closed' ? (
            <Button
              type="button"
              variant="dashed"
              className="self-start"
              onClick={() => {
                setJustSaved(false);
                setMode({ kind: 'new', template: lastTurnus });
              }}
            >
              <PlusIcon aria-hidden="true" />
              {t('step3.addAnother')}
            </Button>
          ) : null}
        </div>
      ) : null}

      {canWrite && activeMode.kind !== 'closed' ? (
        <WizardTurnusForm
          key={activeMode.kind === 'edit' ? activeMode.turnus.id : `new-${activeMode.template?.id ?? 'first'}`}
          organisationId={organisationId}
          campId={campId}
          isPendingApproval={isPendingApproval}
          editing={activeMode.kind === 'edit' ? activeMode.turnus : null}
          template={activeMode.kind === 'new' ? activeMode.template : null}
          canCancel={turnusy.length > 0}
          onCancel={() => setMode({ kind: 'closed' })}
          onSaved={() => {
            setJustSaved(true);
            setMode({ kind: 'closed' });
          }}
        />
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-4">
        <Button type="button" variant="ghost" onClick={onBack}>
          <ArrowLeftIcon aria-hidden="true" />
          {t('nav.back')}
        </Button>
        <Button type="button" variant={turnusy.length > 0 ? 'default' : 'ghost'} onClick={onNext}>
          {t(turnusy.length > 0 ? 'step3.continueToForm' : 'nav.skip')}
          <ArrowRightIcon aria-hidden="true" />
        </Button>
      </div>
    </Card>
  );
}
