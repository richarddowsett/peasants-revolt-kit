import { EventTicket, EventTicketStatus } from './ClubEvent';

export const CONFIRMED_EVENT_TICKET_STATUSES: ReadonlyArray<EventTicketStatus> = [
  'payment_successful',
  'completed',
];

export const MAX_RESEND_RECIPIENTS_PER_EMAIL = 50;
export const MAX_BCC_RECIPIENTS_PER_BATCH = MAX_RESEND_RECIPIENTS_PER_EMAIL - 1; // 49 BCC + 1 To

export type EventBroadcastDeliveryStatus = 'sent' | 'partially_sent';

export interface EventEmailRecipient {
  email: string;
  attendeeNames: string[];
  ticketCount: number;
}

/**
 * Stored in Firestore `event_emails` collection.
 * Strictly omits attendee email addresses for UK GDPR PII minimization.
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

export function chunkRecipientsForBcc(
  emails: string[],
  batchSize: number = MAX_BCC_RECIPIENTS_PER_BATCH
): string[][] {
  if (!Number.isInteger(batchSize) || batchSize < 1) {
    throw new Error('BCC batch size must be at least 1.');
  }
  const chunks: string[][] = [];
  for (let i = 0; i < emails.length; i += batchSize) {
    chunks.push(emails.slice(i, i + batchSize));
  }
  return chunks;
}
