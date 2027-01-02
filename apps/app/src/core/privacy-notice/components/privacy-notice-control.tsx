import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { PRESET_DECLARATION_IDS, type ShownDeclaration } from '@repo/schema/camps';

import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { usePrivacyNoticeQuery } from '@/core/camps';
import { PrivacyNoticeText } from '@/core/privacy-notice/components/privacy-notice-text';

interface PrivacyNoticeControlProps {
  organisationId: string;
  campId: string;
  declaration: ShownDeclaration;
  canWrite: boolean;
  onChange: (declaration: ShownDeclaration) => void;
}

// On the personal data declaration without a document of the Organisation's own: the platform's notice to
// read and confirm, or to stop using. Nothing where the notice is not on offer.
export function PrivacyNoticeControl(props: PrivacyNoticeControlProps) {
  const { declaration } = props;

  return declaration.id === PRESET_DECLARATION_IDS.gdpr && declaration.url === null && declaration.file === null ? (
    <NoticeChoice {...props} />
  ) : null;
}

function NoticeChoice({ organisationId, campId, declaration, canWrite, onChange }: PrivacyNoticeControlProps) {
  const { t } = useTranslation('privacyNotice');
  const { data: notice } = usePrivacyNoticeQuery(organisationId, campId);
  const [isOpen, setOpen] = useState(false);
  const isUsed = declaration.privacyNotice !== undefined;

  if (notice === undefined) {
    return null;
  }

  return (
    <div className="flex flex-col items-start gap-2 rounded-2xl border border-border bg-card p-3.5 text-sm">
      <p>{isUsed ? t('offer.used') : t('offer.text')}</p>
      <div className="flex flex-wrap gap-1.5">
        <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
          {isUsed || !canWrite ? t('offer.read') : t('offer.open')}
        </Button>
        {isUsed && canWrite ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onChange({ ...declaration, privacyNotice: undefined })}
          >
            {t('offer.stop')}
          </Button>
        ) : null}
      </div>
      <Dialog open={isOpen} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl">
          <DialogTitle>{t('offer.dialogTitle')}</DialogTitle>
          <DialogDescription>{t('offer.dialogNote')}</DialogDescription>
          <PrivacyNoticeText notice={notice} />
          <div className="flex flex-col gap-2 border-t border-border-subtle pt-4">
            {isUsed || !canWrite ? null : (
              <>
                <p className="text-sm text-muted-foreground">{t('offer.afterConfirm')}</p>
                <Button
                  type="button"
                  onClick={() => {
                    onChange({ ...declaration, privacyNotice: notice.version });
                    setOpen(false);
                  }}
                >
                  {t('offer.confirm')}
                </Button>
              </>
            )}
            <DialogClose render={<Button type="button" variant="ghost" />}>{t('offer.close')}</DialogClose>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
