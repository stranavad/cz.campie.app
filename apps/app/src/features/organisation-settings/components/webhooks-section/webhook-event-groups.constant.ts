import type { WebhookOperationalEventType } from '@repo/schema/webhooks';

export interface WebhookEventGroup {
  readonly id: 'registrations' | 'payments' | 'consents' | 'documents' | 'health' | 'campLetters';
  readonly events: readonly WebhookOperationalEventType[];
}

export const WEBHOOK_EVENT_GROUPS: readonly WebhookEventGroup[] = [
  {
    id: 'registrations',
    events: ['registration.created', 'registration.moved', 'participant.cancelled', 'registration.erased'],
  },
  {
    id: 'payments',
    events: ['payment.recorded', 'invoice_request.created', 'invoice_request.updated', 'invoice_request.invoiced'],
  },
  {
    id: 'consents',
    events: ['consent.signed', 'consent.withdrawn'],
  },
  {
    id: 'documents',
    events: ['document.uploaded', 'document.reviewed'],
  },
  {
    id: 'health',
    events: ['health_record.completed', 'health_record.reopened'],
  },
  {
    id: 'campLetters',
    events: ['camp_letter.submitted'],
  },
] as const;

export const DEFAULT_WEBHOOK_EVENTS: readonly WebhookOperationalEventType[] = [
  'registration.created',
  'payment.recorded',
];
