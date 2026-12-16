import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  TURNUS_MESSAGE_AUDIENCE_STATUSES,
  TURNUS_MESSAGE_BODY_MAX_LENGTH,
  TURNUS_MESSAGE_SUBJECT_MAX_LENGTH,
  type TurnusMessageAudienceFilter,
  type TurnusMessageAudienceStatus,
} from '@repo/schema/emails';

import {
  useSendTestTurnusMessageMutation,
  useSendTurnusMessageMutation,
  useTurnusMessagePreviewQuery,
} from '@/features/turnus-messages/api/turnus-messages.queries';
import { HttpError } from '@/lib/api';
import { readErrorResponse } from '@/lib/api/error-response.helper';

const ALL_BOARDING_PLACES = '__all__';
const ALL_ODDILY = '__all__';

export function useComposeMessage(organisationId: string, turnusId: string) {
  const { t } = useTranslation('turnusMessages');
  const [status, setStatus] = useState<TurnusMessageAudienceStatus>('all');
  const [boardingPlaceValue, setBoardingPlaceValue] = useState<string>(ALL_BOARDING_PLACES);
  const [oddilValue, setOddilValue] = useState<string>(ALL_ODDILY);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [submittedOnce, setSubmittedOnce] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [sentCount, setSentCount] = useState<number | null>(null);

  const filter: TurnusMessageAudienceFilter = {
    status,
    ...(boardingPlaceValue === ALL_BOARDING_PLACES ? {} : { boardingPlaceId: boardingPlaceValue }),
    ...(oddilValue === ALL_ODDILY ? {} : { oddilId: oddilValue }),
  };

  const preview = useTurnusMessagePreviewQuery(organisationId, turnusId, filter, true);
  const sendMutation = useSendTurnusMessageMutation(organisationId, turnusId);
  const testMutation = useSendTestTurnusMessageMutation(organisationId, turnusId);

  // Drop a stale Oddíl filter if the module was turned off or the Oddíl was deleted.
  if (
    preview.data !== undefined &&
    oddilValue !== ALL_ODDILY &&
    (!preview.data.availableFilters.oddily || !preview.data.oddily.some((oddil) => oddil.id === oddilValue))
  ) {
    setOddilValue(ALL_ODDILY);
  }

  const trimmedSubject = subject.trim();
  const trimmedBody = body.trim();

  const subjectError =
    trimmedSubject === ''
      ? t('compose.subjectErrorRequired')
      : /[\r\n]/.test(trimmedSubject)
        ? t('compose.subjectErrorOneLine')
        : trimmedSubject.length > TURNUS_MESSAGE_SUBJECT_MAX_LENGTH
          ? t('compose.subjectErrorTooLong', { max: TURNUS_MESSAGE_SUBJECT_MAX_LENGTH })
          : null;

  const bodyError =
    trimmedBody === ''
      ? t('compose.bodyErrorRequired')
      : trimmedBody.length > TURNUS_MESSAGE_BODY_MAX_LENGTH
        ? t('compose.bodyErrorTooLong', { max: TURNUS_MESSAGE_BODY_MAX_LENGTH })
        : null;

  const availableStatuses = TURNUS_MESSAGE_AUDIENCE_STATUSES.filter((key) => {
    const flags = preview.data?.availableFilters;

    if (flags === undefined) {
      return true;
    }

    if (key === 'unsigned_consents') {
      return flags.consents;
    }

    if (key === 'missing_documents') {
      return flags.documents;
    }

    if (key === 'unfinished_health_record') {
      return flags.healthRecord;
    }

    return true;
  });

  const boardingPlaceOptions =
    preview.data === undefined || preview.data.boardingPlaces.length === 0
      ? []
      : [
          { value: ALL_BOARDING_PLACES, label: t('compose.boardingPlaceAll') },
          ...preview.data.boardingPlaces.map((place) => ({
            value: place.id,
            label: place.id === 'own' || place.label === null ? t('compose.ownTransport') : place.label,
          })),
        ];

  const oddilOptions =
    preview.data === undefined || !preview.data.availableFilters.oddily || preview.data.oddily.length === 0
      ? []
      : [
          { value: ALL_ODDILY, label: t('compose.oddilAll') },
          ...preview.data.oddily.map((oddil) => ({
            value: oddil.id,
            label: oddil.name,
          })),
        ];

  const sendCode =
    sendMutation.error instanceof HttpError ? readErrorResponse(sendMutation.error.details)?.code : undefined;
  const sendFailure = !sendMutation.isError
    ? null
    : sendCode === 'organisation_suspended'
      ? t('compose.errors.organisation_suspended')
      : sendCode === 'requests_throttled'
        ? t('compose.errors.requests_throttled')
        : sendCode === 'turnus_message_no_recipients'
          ? t('compose.errors.turnus_message_no_recipients')
          : t('compose.errors.unexpected');

  const testCode =
    testMutation.error instanceof HttpError ? readErrorResponse(testMutation.error.details)?.code : undefined;
  const testFailure = !testMutation.isError
    ? null
    : testCode === 'organisation_suspended'
      ? t('compose.errors.organisation_suspended')
      : testCode === 'requests_throttled'
        ? t('compose.testErrors.requests_throttled')
        : t('compose.testErrors.unexpected');

  const isDraftValid = subjectError === null && bodyError === null;
  const recipientCount = preview.data?.recipientCount ?? 0;

  const handleStatusChange = (next: TurnusMessageAudienceStatus) => {
    setStatus(next);
    setSentCount(null);
    sendMutation.reset();
  };

  const handleBoardingPlaceChange = (next: string) => {
    setBoardingPlaceValue(next);
    setSentCount(null);
    sendMutation.reset();
  };

  const handleOddilChange = (next: string) => {
    setOddilValue(next);
    setSentCount(null);
    sendMutation.reset();
  };

  const handleTestSend = () => {
    setSubmittedOnce(true);

    if (!isDraftValid) {
      return;
    }

    testMutation.mutate({ subject: trimmedSubject, body: trimmedBody });
  };

  const handleOpenConfirm = () => {
    setSubmittedOnce(true);

    if (!isDraftValid || recipientCount === 0) {
      return;
    }

    sendMutation.reset();
    setConfirmOpen(true);
  };

  const handleConfirmSend = () => {
    sendMutation.mutate(
      { audienceFilter: filter, subject: trimmedSubject, body: trimmedBody },
      {
        onSuccess: (created) => {
          setConfirmOpen(false);
          setSentCount(created.recipientCount);
          setSubject('');
          setBody('');
          setSubmittedOnce(false);
          testMutation.reset();
        },
        onError: () => {
          setConfirmOpen(false);
        },
      },
    );
  };

  return {
    status,
    availableStatuses,
    boardingPlaceValue,
    boardingPlaceOptions,
    oddilValue,
    oddilOptions,
    subject,
    body,
    setSubject: (value: string) => {
      setSubject(value);
      setSentCount(null);
    },
    setBody: (value: string) => {
      setBody(value);
      setSentCount(null);
    },
    subjectError: submittedOnce ? subjectError : null,
    bodyError: submittedOnce ? bodyError : null,
    preview,
    recipientCount,
    confirmOpen,
    setConfirmOpen,
    sentCount,
    sendFailure,
    testFailure,
    testSent: testMutation.isSuccess,
    isSending: sendMutation.isPending,
    isSendingTest: testMutation.isPending,
    canSend: recipientCount > 0 && !preview.isPending && !sendMutation.isPending,
    handleStatusChange,
    handleBoardingPlaceChange,
    handleOddilChange,
    handleTestSend,
    handleOpenConfirm,
    handleConfirmSend,
  };
}
