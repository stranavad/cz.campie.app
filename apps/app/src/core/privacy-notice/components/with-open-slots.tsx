import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';

interface WithOpenSlotsProps {
  text: string;
}

// A sentence of a draft notice, with the places a lawyer has yet to fill in marked.
export function WithOpenSlots({ text }: WithOpenSlotsProps) {
  const { t } = useTranslation('privacyNotice');
  const slot = t('openSlot');

  return text.split(slot).map((part, index) => (
    // The parts of one fixed sentence never move.
    <Fragment key={index}>
      {index === 0 ? null : <mark className="rounded bg-warning px-1 text-warning-foreground">{slot}</mark>}
      {part}
    </Fragment>
  ));
}
