import type { AuditSubject } from './audit-actions.ts';

// How a recorded value reads: as it is (text, email), Ano/Ne, Czech money, a Czech date or date and time, a
// translated value of a fixed set, or a list of items.
export const AUDIT_VALUE_KINDS = ['text', 'boolean', 'money', 'date', 'datetime', 'enum', 'list', 'email'] as const;

export type AuditValueKind = (typeof AUDIT_VALUE_KINDS)[number];

interface FieldSpec {
  // The field's name among the app's translations, `fields.<label>`.
  readonly label: string;
  readonly kind: AuditValueKind;
  // The fixed set an enum value, or each item of a list, is translated from, `values.<set>.<value>`.
  readonly values?: string;
}

const text = <L extends string>(label: L) => ({ label, kind: 'text' }) as const;
const email = <L extends string>(label: L) => ({ label, kind: 'email' }) as const;
const yesNo = <L extends string>(label: L) => ({ label, kind: 'boolean' }) as const;
const money = <L extends string>(label: L) => ({ label, kind: 'money' }) as const;
const date = <L extends string>(label: L) => ({ label, kind: 'date' }) as const;
const datetime = <L extends string>(label: L) => ({ label, kind: 'datetime' }) as const;
const oneOf = <L extends string, V extends string>(label: L, values: V) => ({ label, kind: 'enum', values }) as const;
function list<L extends string>(label: L): { readonly label: L; readonly kind: 'list' };
function list<L extends string, V extends string>(
  label: L,
  values: V,
): { readonly label: L; readonly kind: 'list'; readonly values: V };
function list<L extends string, V extends string>(label: L, values?: V) {
  return values === undefined ? ({ label, kind: 'list' } as const) : ({ label, kind: 'list', values } as const);
}

// The fields the audit log names, per subject, since a field such as `status` means different things on
// different records. A recorded field missing here is shown only among an entry's details.
export const AUDIT_FIELDS = {
  admin: {
    email: email('email'),
    emailVerifiedAt: datetime('emailVerifiedAt'),
    firstName: text('firstName'),
    lastName: text('lastName'),
  },
  api_key: {
    name: text('name'),
    keyPrefix: text('apiKeyPrefix'),
    allowedReturnOrigins: list('allowedReturnOrigins'),
    revokedAt: datetime('revokedAt'),
  },
  attendance_confirmation: {
    fromDate: date('fromDate'),
    toDate: date('toDate'),
    amountCzk: money('amount'),
    hasNote: yesNo('hasNote'),
  },
  camp: {
    name: text('name'),
    slug: text('slug'),
    websiteUrl: text('websiteUrl'),
    description: text('description'),
    contactName: text('contactName'),
    contactEmail: email('contactEmail'),
    contactPhone: text('contactPhone'),
    modules: list('modules', 'campModule'),
    siblingDiscountAmount: money('siblingDiscountAmount'),
    siblingDiscountAppliesTo: oneOf('siblingDiscountAppliesTo', 'siblingDiscountMode'),
    notificationEmails: list('notificationEmails'),
    contactEditLockDate: date('contactEditLockDate'),
    guardianRegistrationConfirmationEnabled: yesNo('guardianRegistrationConfirmationEnabled'),
    campLettersShareLinksEnabled: yesNo('campLettersShareLinksEnabled'),
    accentColour: text('accentColour'),
    wizardCompletedAt: datetime('wizardCompletedAt'),
  },
  camp_description: { description: text('description') },
  camp_email_text: {
    type: oneOf('emailType', 'emailType'),
    subject: text('subject'),
    text: text('text'),
    enabled: yesNo('enabled'),
  },
  camp_letter: {
    status: oneOf('campLetterStatus', 'campLetterStatus'),
    targetDeliveryDate: date('targetDeliveryDate'),
    writerKind: oneOf('campLetterWriterKind', 'campLetterWriterKind'),
    hasPhoto: yesNo('hasPhoto'),
    payload: text('campLetterPayload'),
    declineReason: text('campLetterDeclineReason'),
    printMode: oneOf('campLetterPrintMode', 'campLetterPrintMode'),
    letterCount: text('campLetterCount'),
    markPrinted: yesNo('campLetterMarkPrinted'),
  },
  camp_letter_share_link: {
    deletedPendingLetters: text('deletedPendingLetters'),
  },
  claimed_discount: { label: text('discountLabel'), amount: money('amount'), verifiedAt: datetime('verifiedAt') },
  consent: {
    title: text('title'),
    introduction: text('introduction'),
    version: text('version'),
    withdrawable: yesNo('withdrawable'),
    publishedAt: datetime('publishedAt'),
    signerName: text('signerName'),
    signerPlace: text('signerPlace'),
    signerEmail: email('signerEmail'),
    signedAt: datetime('signedAt'),
    withdrawnByEmail: email('withdrawnByEmail'),
    withdrawnAt: datetime('withdrawnAt'),
  },
  discount_code: {
    code: text('code'),
    kind: oneOf('discountKind', 'discountCodeKind'),
    value: text('discountValue'),
    usageLimit: text('usageLimit'),
    expiresOn: date('expiresOn'),
    active: yesNo('active'),
  },
  document_type: {
    kind: oneOf('documentKind', 'documentTypeKind'),
    name: text('name'),
    description: text('description'),
    dueDate: date('dueDate'),
    health: yesNo('health'),
    generatedTemplate: oneOf('generatedTemplate', 'generatedDocumentTemplate'),
    submissionMode: oneOf('submissionMode', 'documentSubmissionMode'),
    openDaysBeforeStart: text('openDaysBeforeStart'),
  },
  document_upload: {
    status: oneOf('uploadStatus', 'uploadStatus'),
    note: text('note'),
    uploadedByEmail: email('uploadedByEmail'),
    uploadedAt: datetime('uploadedAt'),
  },
  health_document: {
    status: oneOf('uploadStatus', 'uploadStatus'),
    note: text('note'),
    uploadedByEmail: email('uploadedByEmail'),
    uploadedAt: datetime('uploadedAt'),
    documentType: text('documentType'),
  },
  health_log: {
    occurredAt: datetime('occurredAt'),
    revisionNumber: text('revisionNumber'),
    visibleToGuardians: yesNo('visibleToGuardians'),
    notifyGuardians: yesNo('notifyGuardians'),
    cancelledAt: datetime('cancelledAt'),
    sequenceNumber: text('sequenceNumber'),
    side: oneOf('tickSide', 'tickSide'),
    removalStatus: oneOf('tickRemovalStatus', 'tickRemovalStatus'),
    foundAt: datetime('foundAt'),
    description: text('healthIncidentDescription'),
    procedure: text('healthIncidentProcedure'),
    signature: text('healthIncidentSignature'),
    guardianDescription: text('healthIncidentGuardianDescription'),
    note: text('note'),
    cancelReason: text('healthLogCancelReason'),
  },
  health_printout: {
    kind: oneOf('printoutKind', 'printoutKind'),
    groupBy: oneOf('printoutGroupBy', 'printoutGroupBy'),
    includeCancelled: yesNo('includeCancelled'),
  },
  health_record: {
    status: oneOf('healthRecordStatus', 'healthRecordStatus'),
    source: oneOf('healthRecordSource', 'healthRecordSource'),
    version: text('version'),
    completedAt: datetime('completedAt'),
    medications: text('medications'),
    attachment: text('attachment'),
    hasNote: yesNo('hasNote'),
  },
  health_record_form: { completeByDaysBeforeStart: text('completeByDaysBeforeStart') },
  health_record_form_version: { version: text('version') },
  internal_document: { uploadedAt: datetime('uploadedAt') },
  export: {
    kind: oneOf('exportKind', 'exportKind'),
    scope: oneOf('exportScope', 'exportScope'),
    columns: list('columns'),
    sensitiveColumns: list('sensitiveColumns'),
    paidFrom: date('paidFrom'),
    paidTo: date('paidTo'),
  },
  export_preset: { name: text('name'), columns: list('columns') },
  generated_document: { template: oneOf('generatedTemplate', 'generatedDocumentTemplate') },
  invitation: { email: email('email'), sentAt: datetime('sentAt'), expiresAt: datetime('expiresAt') },
  legal_acceptance: {
    document: oneOf('legalDocument', 'legalDocument'),
    version: text('version'),
    acceptedAt: datetime('acceptedAt'),
  },
  membership: {
    email: email('email'),
    firstName: text('firstName'),
    lastName: text('lastName'),
    owner: yesNo('owner'),
    totpEnabled: yesNo('totpEnabled'),
  },
  oddil: {
    name: text('name'),
    position: text('position'),
    oddily: list('oddily'),
    oddil: text('oddil'),
    friendCount: text('friendCount'),
    hasNote: yesNo('hasOddilNote'),
    campFriendHandled: yesNo('campFriendHandled'),
  },
  open_items_reminder: { reminded: text('reminded') },
  organisation: {
    subdomain: text('subdomain'),
    status: oneOf('organisationStatus', 'organisationStatus'),
    legalName: text('legalName'),
    ico: text('ico'),
    address: text('address'),
    statutoryRepresentative: text('statutoryRepresentative'),
    vatId: text('vatId'),
    contactEmail: email('contactEmail'),
    contactPhone: text('contactPhone'),
    billingEmail: email('billingEmail'),
    bankAccount: text('bankAccount'),
    displayName: text('displayName'),
    accentColour: text('accentColour'),
    totpRequired: yesNo('totpRequired'),
  },
  participant: {
    status: oneOf('participantStatus', 'participantStatus'),
    firstName: text('firstName'),
    lastName: text('lastName'),
    birthDate: date('birthDate'),
  },
  invoice_file: { uploadedAt: datetime('uploadedAt') },
  invoice_request: {
    companyName: text('companyName'),
    ico: text('ico'),
    dic: text('dic'),
    street: text('street'),
    city: text('city'),
    postcode: text('postcode'),
    email: email('billingEmail'),
    note: text('invoiceNote'),
    amount: money('invoicedAmount'),
    invoicedOn: date('invoicedOn'),
    invoiceNumber: text('invoiceNumber'),
  },
  payment: {
    source: oneOf('paymentSource', 'paymentSource'),
    payer: oneOf('payer', 'payer'),
    amount: money('amount'),
    paidOn: date('paidOn'),
    note: text('note'),
    recordedAt: datetime('recordedAt'),
    gatewayTransactionId: text('gatewayTransactionId'),
  },
  payment_gateway: { merchantId: text('merchantId'), secret: text('secret') },
  payment_reminder: { overdueOnly: yesNo('overdueOnly'), reminded: text('reminded') },
  price_adjustment: { amount: money('amount'), note: text('note') },
  printout: {
    kind: oneOf('printoutKind', 'printoutKind'),
    boardingPlace: text('boardingPlace'),
    includeGuardianPhones: yesNo('includeGuardianPhones'),
  },
  registration: {
    variableSymbol: text('variableSymbol'),
    source: oneOf('registrationSource', 'registrationSource'),
    apiKey: text('apiKey'),
    turnus: text('turnus'),
    paymentChoice: oneOf('paymentChoice', 'paymentChoice'),
    depositTotal: money('depositTotal'),
    depositDueDate: date('depositDueDate'),
    balanceDueDate: date('balanceDueDate'),
    guardians: list('guardians'),
    participants: list('participants'),
    sendConfirmation: yesNo('sendConfirmation'),
    oddilCleared: yesNo('oddilCleared'),
    files: text('files'),
  },
  registration_access_email: { email: email('email') },
  registration_form: { maxParticipants: text('maxParticipants') },
  registration_form_version: { version: text('version'), maxParticipants: text('maxParticipants') },
  registration_guardian: {
    position: text('guardianPosition'),
    firstName: text('firstName'),
    lastName: text('lastName'),
    email: email('email'),
    phone: text('phone'),
  },
  support_access: {
    allowWrites: yesNo('allowWrites'),
    allowWebhooks: yesNo('allowWebhooks'),
    areas: list('areas', 'permissionArea'),
    grantedAt: datetime('grantedAt'),
    expiresAt: datetime('expiresAt'),
    revokedAt: datetime('revokedAt'),
  },
  turnus: {
    name: text('name'),
    startDate: date('startDate'),
    endDate: date('endDate'),
    place: text('place'),
    capacity: text('capacity'),
    minAge: text('minAge'),
    maxAge: text('maxAge'),
    opensAt: datetime('opensAt'),
    closesAt: datetime('closesAt'),
    closedManually: yesNo('closedManually'),
    websiteUrl: text('websiteUrl'),
    basePrice: money('basePrice'),
    earlyBirdPrice: money('earlyBirdPrice'),
    earlyBirdLastDay: date('earlyBirdLastDay'),
    deposit: money('deposit'),
    depositDueDays: text('depositDueDays'),
    balanceDueDate: date('balanceDueDate'),
    categories: list('cleanupCategories', 'cleanupCategory'),
  },
  turnus_message: {
    subject: text('subject'),
    audienceStatus: oneOf('audienceStatus', 'turnusMessageAudienceStatus'),
    recipientCount: text('recipientCount'),
    skippedUndeliverableCount: text('skippedUndeliverableCount'),
  },
  undeliverable_email: {
    email: email('email'),
    reason: oneOf('undeliverableReason', 'undeliverableReason'),
    markedAt: datetime('markedAt'),
  },
  vedouci: {
    firstName: text('firstName'),
    lastName: text('lastName'),
    role: text('vedouciRole'),
    birthDate: date('birthDate'),
    address: text('address'),
    email: email('email'),
    phone: text('phone'),
    bankAccount: text('bankAccount'),
    turnusy: list('turnusy'),
    turnus: text('turnus'),
    sourceTurnus: text('sourceTurnus'),
    vypisStatus: oneOf('vypisStatus', 'vypisStatus'),
    vypisIssueDate: date('vypisIssueDate'),
    hasScan: yesNo('hasVypisScan'),
    copiedScan: yesNo('copiedVypisScan'),
  },
  vedouci_document: {
    name: text('name'),
  },
  webhook: {
    name: text('name'),
    url: text('webhookUrl'),
    enabled: yesNo('enabled'),
    campIds: list('webhookCampIds'),
    events: list('webhookEvents', 'webhookEventType'),
    payloadLevel: oneOf('webhookPayloadLevel', 'webhookPayloadLevel'),
    includeDownloadUrls: yesNo('webhookIncludeDownloadUrls'),
    includedDownloadUrls: yesNo('webhookIncludeDownloadUrls'),
    customHeaderNames: list('webhookCustomHeaderNames'),
    secretPrefix: text('webhookSecretPrefix'),
    secret: text('webhookSecret'),
    previousSecret: text('webhookPreviousSecret'),
    customHeaders: text('webhookCustomHeaders'),
    previousSecretExpiresAt: datetime('webhookPreviousSecretExpiresAt'),
    autoPausedAt: datetime('webhookAutoPausedAt'),
    webhookName: text('webhookName'),
    eventType: oneOf('webhookEventType', 'webhookEventType'),
    httpStatus: text('webhookHttpStatus'),
    errorCode: oneOf('webhookErrorCode', 'webhookErrorCode'),
    status: oneOf('webhookDeliveryStatus', 'webhookDeliveryStatus'),
    attempt: text('webhookAttempt'),
  },
} as const satisfies Partial<Record<AuditSubject, Readonly<Record<string, FieldSpec>>>>;

type AuditFields = typeof AUDIT_FIELDS;

// Every field name the app must translate, `fields.<label>`.
export type AuditFieldLabel = {
  [S in keyof AuditFields]: AuditFields[S][keyof AuditFields[S]] extends { label: infer L } ? L : never;
}[keyof AuditFields];

// Every fixed set whose values the app translates, `values.<set>.<value>`.
export type AuditValueSet = {
  [S in keyof AuditFields]: AuditFields[S][keyof AuditFields[S]] extends infer F
    ? F extends { values: infer V }
      ? V
      : never
    : never;
}[keyof AuditFields];

// How the audit log names one field of a subject and reads its value.
export interface AuditField extends FieldSpec {
  readonly label: AuditFieldLabel;
  readonly values?: AuditValueSet;
}

/**
 * Find how the audit log names a field of a subject, if it does.
 * @param subject what the action changes
 * @param field the recorded field's name
 */
export function auditFieldOf(subject: string, field: string): AuditField | undefined {
  const fields: Readonly<Record<string, Readonly<Record<string, AuditField>>>> = AUDIT_FIELDS;

  return Object.hasOwn(fields, subject) && Object.hasOwn(fields[subject] ?? {}, field)
    ? fields[subject]?.[field]
    : undefined;
}
