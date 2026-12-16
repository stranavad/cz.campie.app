import { TentIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { brandAttributes } from '@/core/branding';

interface CampMiniCardPreviewProps {
  campName: string;
  description: string;
  accentColour: string;
  photoUrl: string | null;
}

// Live mini-card preview of the Camp's public card as description, photo and accent colour change.
export function CampMiniCardPreview({ campName, description, accentColour, photoUrl }: CampMiniCardPreviewProps) {
  const { t } = useTranslation('setupWizard');
  const trimmed = description.trim();

  return (
    <div className="flex flex-col gap-3 rounded-3xl border border-border bg-muted/40 p-5">
      <span className="font-display text-base font-bold">{t('step2.preview.title')}</span>
      <div {...brandAttributes(accentColour)} className="overflow-hidden rounded-2xl border border-border bg-card">
        {photoUrl === null ? (
          <div className="flex items-center gap-3 bg-brand px-5 py-6 text-brand-foreground">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-background/15">
              <TentIcon aria-hidden="true" className="size-5" />
            </span>
            <p className="font-display text-xl font-extrabold break-words">{campName}</p>
          </div>
        ) : (
          <div className="relative">
            <img src={photoUrl} alt={t('step2.photoAlt')} className="aspect-[16/9] w-full object-cover" />
            <div className="bg-brand px-5 py-3 text-brand-foreground">
              <p className="font-display text-lg font-extrabold break-words">{campName}</p>
            </div>
          </div>
        )}
        <div className="flex flex-col gap-4 p-5">
          <p className={trimmed === '' ? 'text-sm text-muted-foreground' : 'line-clamp-4 text-sm whitespace-pre-line'}>
            {trimmed === '' ? t('step2.preview.emptyDescription') : trimmed}
          </p>
          <span className="inline-flex h-10 items-center justify-center self-start rounded-full bg-brand px-5 text-sm font-bold text-brand-foreground">
            {t('step2.preview.cta')}
          </span>
        </div>
      </div>
    </div>
  );
}
