export interface ClubEvent {
  id: string;
  title: string;
  description: string;
  startDate: string;
  saleStartAt: string;
  saleEndAt?: string;
  maxTickets: number;
  ticketPrice: number;
  isFree?: boolean;
  address: string;
  logoUrl: string;
  fromEmail: string;
  ticketsSold?: number;
  nextTicketSequence?: number;
  createdAt: string;
  updatedAt: string;
}

export interface ClubEventWithStats {
  event: ClubEvent;
  isSaleOpen: boolean;
  isSaleClosed: boolean;
  ticketsSold: number;
  ticketsRemaining: number;
  ticketsCheckedIn: number;
}

export type EventTicketStatus =
  | 'pending_payment'
  | 'payment_successful'
  | 'completed'
  | 'cancelled';

export interface EventTicket {
  id: string;
  eventId: string;
  eventTitle: string;
  eventStartDate: string;
  eventAddress: string;
  eventLogoUrl?: string;
  userName: string;
  userEmail: string;
  userId?: string;
  unitPrice: number;
  isFree?: boolean;
  status: EventTicketStatus;
  paymentLinkUrl: string;
  monzoReference: string;
  ticketUuid: string;
  ticketEmailSentAt?: string;
  checkedIn: boolean;
  checkedInAt?: string;
  cancelledAt?: string;
  cancellationReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface EventTicketVerificationResult {
  valid: boolean;
  status:
    | 'checked_in_now'
    | 'already_checked_in'
    | 'unpaid'
    | 'cancelled'
    | 'wrong_event'
    | 'not_found';
  message: string;
  ticket?: EventTicket;
}

export const DEFAULT_EVENTS_FROM_EMAIL =
  'Peasants Running Club <events@peasants-running-kit.store>';

export function isEventTicketOrderType(orderType?: string): boolean {
  return (
    orderType === 'event_ticket' ||
    (typeof orderType === 'string' && /^christmas_\d{4}_ticket$/.test(orderType))
  );
}

export type EventBroadcastDeliveryStatus = 'sent' | 'partially_sent';

export interface EventEmailRecipient {
  email: string;
  attendeeNames: string[];
  ticketCount: number;
}

export interface EventBroadcastEmailRecord {
  id: string;
  eventId: string;
  eventTitle: string;
  subject: string;
  markdownBody: string;
  includeEventDetails: boolean;
  fromEmail: string;
  replyTo?: string;
  recipientCount: number;
  failedCount?: number;
  batchCount: number;
  status: EventBroadcastDeliveryStatus;
  messageIds: string[];
  failureReason?: string;
  sentAt: string;
}

export interface EventBroadcastEmailPreview {
  eventId: string;
  eventTitle: string;
  fromAddress: string;
  toAddress: string;
  replyTo?: string;
  subject: string;
  includeEventDetails: boolean;
  html: string;
}

export interface EventBroadcastFailedRecipient {
  email: string;
  reason: string;
}

export interface SendEventBroadcastEmailResponse {
  record: EventBroadcastEmailRecord;
  delivery: {
    sentCount: number;
    failedCount: number;
    batchCount: number;
    totalBatches: number;
    messageIds: string[];
    status: EventBroadcastDeliveryStatus;
    failureReason?: string;
    failedRecipients?: EventBroadcastFailedRecipient[];
  };
}

export const RECIPIENT_NAME_PLACEHOLDER = '{{name}}';

export function formatRecipientGreetingName(attendeeNames: string[]): string {
  const cleaned = (attendeeNames || [])
    .map((n) => (n || '').replace(/[\r\n]+/g, ' ').trim())
    .filter(Boolean);
  if (cleaned.length === 0) return 'Runner';
  if (cleaned.length === 1) return cleaned[0];
  if (cleaned.length === 2) return `${cleaned[0]} & ${cleaned[1]}`;
  return `${cleaned.slice(0, -1).join(', ')} & ${cleaned[cleaned.length - 1]}`;
}

export function applyRecipientPersonalization(template: string, sampleName: string): string {
  if (!template) return '';
  return template.replace(/\{\{\s*name\s*\}\}/gi, () => sampleName);
}
