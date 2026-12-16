import { ClipboardCheckIcon } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { OWN_BOARDING_PLACE_ID, UNSET_BOARDING_PLACE_ID, type PrintoutBoardingPlace } from '@repo/schema/printouts';

import { Field, FieldLabel } from '@/components/ui/field';
import { Select } from '@/components/ui/select';
import { printoutsService } from '@/features/printouts/api/printouts.service';
import { PrintoutCard } from '@/features/printouts/components/printout-card';

const ALL_PLACES_VALUE = '__all__';

export interface NastupniListinaCardProps {
  organisationId: string;
  turnusId: string;
  transportEnabled: boolean;
  boardingPlaces: readonly PrintoutBoardingPlace[];
}

export function NastupniListinaCard({
  organisationId,
  turnusId,
  transportEnabled,
  boardingPlaces,
}: NastupniListinaCardProps) {
  const { t } = useTranslation('printouts');
  const selectId = useId();
  const [selectedPlace, setSelectedPlace] = useState(ALL_PLACES_VALUE);

  const options = [
    { value: ALL_PLACES_VALUE, label: t('boardingPlace.all') },
    ...boardingPlaces.map((place) => ({
      value: place.id,
      label:
        place.id === OWN_BOARDING_PLACE_ID
          ? t('boardingPlace.own')
          : place.id === UNSET_BOARDING_PLACE_ID
            ? t('boardingPlace.unset')
            : (place.label ?? place.id),
    })),
  ];

  const validSelected = options.some(({ value }) => value === selectedPlace) ? selectedPlace : ALL_PLACES_VALUE;
  const boardingPlaceId = validSelected === ALL_PLACES_VALUE ? null : validSelected;

  return (
    <PrintoutCard
      icon={<ClipboardCheckIcon className="size-5" />}
      title={t('cards.nastupni_listina.title')}
      description={t('cards.nastupni_listina.description')}
      formatLabel={t('formats.landscapeA4')}
      organisationId={organisationId}
      scopeKey={['printout', organisationId, turnusId, 'nastupni_listina', boardingPlaceId ?? 'all']}
      start={() => printoutsService.requestNastupniListina(organisationId, turnusId, boardingPlaceId)}
      controls={
        transportEnabled && boardingPlaces.length > 0 ? (
          <Field>
            <FieldLabel htmlFor={selectId}>{t('boardingPlace.label')}</FieldLabel>
            <Select
              id={selectId}
              value={validSelected}
              onValueChange={(value) => setSelectedPlace(value ?? ALL_PLACES_VALUE)}
              options={options}
            />
          </Field>
        ) : undefined
      }
    />
  );
}
