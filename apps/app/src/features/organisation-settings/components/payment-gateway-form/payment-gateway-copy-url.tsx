import { CheckIcon, CopyIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';

interface PaymentGatewayCopyUrlProps {
  label: string;
  description: string;
  url: string;
}

const COPIED_RESET_MS = 2500;

export function PaymentGatewayCopyUrl({ label, description, url }: PaymentGatewayCopyUrlProps) {
  const { t } = useTranslation('organisationSettings');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) {
      return;
    }

    const timer = window.setTimeout(() => setCopied(false), COPIED_RESET_MS);

    return () => window.clearTimeout(timer);
  }, [copied]);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(url);
    setCopied(true);
  };

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-col gap-0.5">
        <span className="text-xs font-semibold text-foreground">{label}</span>
        <span className="text-xs text-muted-foreground">{description}</span>
      </div>
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card px-3 py-2">
        <code className="min-w-0 flex-1 break-all font-mono text-xs text-foreground select-all">{url}</code>
        <Button type="button" size="sm" variant="outline" onClick={() => void handleCopy()}>
          {copied ? (
            <>
              <CheckIcon aria-hidden="true" className="size-3.5" />
              {t('paymentGateway.guide.copied')}
            </>
          ) : (
            <>
              <CopyIcon aria-hidden="true" className="size-3.5" />
              {t('paymentGateway.guide.copy')}
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
