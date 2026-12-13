import { EventTicket, EventTicketStatus } from './ClubEvent';

export const CONFIRMED_EVENT_TICKET_STATUSES: ReadonlyArray<EventTicketStatus> = [
  'payment_successful',
  'completed',
];

export const MAX_RESEND_BATCH_EMAILS = 100;

export type EventBroadcastDeliveryStatus = 'sent' | 'partially_sent';

export interface EventEmailRecipient {
  email: string;
  attendeeNames: string[];
  ticketCount: number;
}

export interface EventBroadcastFailedRecipient {
  email: string;
  reason: string;
}

/**
 * Stored in Firestore `event_emails` collection.
 * Strictly omits attendee email addresses (including any failed recipient addresses)
 * for UK GDPR PII minimization.
 */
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

export function isConfirmedEventTicket(ticket: Pick<EventTicket, 'status'>): boolean {
  return CONFIRMED_EVENT_TICKET_STATUSES.includes(ticket.status);
}

export function normalizeRecipientEmail(email: string): string {
  return (email || '').trim().toLowerCase();
}

/**
 * Formats attendee names associated with a recipient email for `{{name}}` personalization:
 * - 0 names -> "Runner"
 * - 1 name  -> "Richard Dowsett"
 * - 2 names -> "Alice Runner & Bob Guest"
 * - 3+      -> "Alice, Bob & Charlie"
 */
export function formatRecipientGreetingName(attendeeNames: string[]): string {
  const cleaned = (attendeeNames || [])
    .map((n) => (n || '').replace(/[\r\n]+/g, ' ').trim())
    .filter(Boolean);

  if (cleaned.length === 0) {
    return 'Runner';
  }
  if (cleaned.length === 1) {
    return cleaned[0];
  }
  if (cleaned.length === 2) {
    return `${cleaned[0]} & ${cleaned[1]}`;
  }
  return `${cleaned.slice(0, -1).join(', ')} & ${cleaned[cleaned.length - 1]}`;
}

/**
 * Replaces `{{name}}` (case-insensitive, optional inner whitespace) with the
 * recipient's formatted attendee name(s).
 */
export function applyRecipientPersonalization(
  template: string,
  attendeeNames: string[]
): string {
  if (!template) return '';
  const resolvedName = formatRecipientGreetingName(attendeeNames);
  return template.replace(/\{\{\s*name\s*\}\}/gi, () => resolvedName);
}

/**
 * Filters an event's tickets to confirmed holders (`payment_successful` and `completed`)
 * and deduplicates case-insensitively by email address.
 */
export function extractConfirmedEventRecipients(
  tickets: EventTicket[]
): EventEmailRecipient[] {
  const byEmail = new Map<
    string,
    {
      email: string;
      namesSet: Set<string>;
      namesList: string[];
      ticketCount: number;
    }
  >();

  for (const ticket of tickets) {
    if (!isConfirmedEventTicket(ticket)) {
      continue;
    }
    const email = normalizeRecipientEmail(ticket.userEmail);
    if (!email || !email.includes('@')) {
      continue;
    }

    const trimmedName = (ticket.userName || '').trim();
    const existing = byEmail.get(email);
    if (!existing) {
      const namesSet = new Set<string>();
      const namesList: string[] = [];
      if (trimmedName) {
        namesSet.add(trimmedName.toLowerCase());
        namesList.push(trimmedName);
      }
      byEmail.set(email, {
        email,
        namesSet,
        namesList,
        ticketCount: 1,
      });
    } else {
      existing.ticketCount += 1;
      if (trimmedName && !existing.namesSet.has(trimmedName.toLowerCase())) {
        existing.namesSet.add(trimmedName.toLowerCase());
        existing.namesList.push(trimmedName);
      }
    }
  }

  return Array.from(byEmail.values())
    .map((entry) => ({
      email: entry.email,
      attendeeNames: entry.namesList,
      ticketCount: entry.ticketCount,
    }))
    .sort((a, b) => a.email.localeCompare(b.email));
}

export function chunkRecipientsForBatch<T>(
  items: T[],
  batchSize: number = MAX_RESEND_BATCH_EMAILS
): T[][] {
  if (!Number.isInteger(batchSize) || batchSize < 1) {
    throw new Error('Batch size must be at least 1.');
  }
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += batchSize) {
    chunks.push(items.slice(i, i + batchSize));
  }
  return chunks;
}
