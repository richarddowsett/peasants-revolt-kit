import {
  ListEventBroadcastEmailsInboundPort,
  ListEventBroadcastRecipientsInboundPort,
  PreviewEventBroadcastEmailInboundPort,
  PreviewEventBroadcastEmailInput,
  PreviewEventBroadcastEmailOutput,
  SendEventBroadcastEmailInboundPort,
  SendEventBroadcastEmailUseCaseInput,
  SendEventBroadcastEmailUseCaseOutput,
} from '../ports/inbound/EventInboundPorts';
import { EventRepositoryOutboundPort } from '../ports/outbound/EventRepositoryOutboundPort';
import { EventTicketRepositoryOutboundPort } from '../ports/outbound/EventTicketRepositoryOutboundPort';
import { EventBroadcastEmailRepositoryOutboundPort } from '../ports/outbound/EventBroadcastEmailRepositoryOutboundPort';
import { EmailOutboundPort } from '../ports/outbound/EmailOutboundPort';
import { resolveEventFromEmail } from '../entities/ClubEvent';
import {
  applyRecipientPersonalization,
  EventBroadcastEmailRecord,
  EventEmailRecipient,
  extractConfirmedEventRecipients,
  normalizeRecipientEmail,
} from '../entities/EventBroadcastEmail';
import { buildEventBroadcastEmailHtml } from '../utils/eventBroadcastEmailTemplate';

const SIMPLE_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MAX_BROADCAST_SUBJECT_LENGTH = 200;

export const EVENT_BROADCAST_VALIDATION_ERRORS = [
  'Event not found.',
  'Please enter an email subject.',
  `Email subject must be ${MAX_BROADCAST_SUBJECT_LENGTH} characters or fewer.`,
  'Please enter an email message body.',
  'Please enter a valid Reply-To email address.',
  'Please select at least one ticket holder recipient.',
  'There are no confirmed ticket holders for this event.',
  'One or more selected recipients do not hold a confirmed ticket for this event.',
] as const;

export function isEventBroadcastBusinessValidationError(message: string): boolean {
  const trimmed = (message || '').trim();
  return EVENT_BROADCAST_VALIDATION_ERRORS.some((msg) => trimmed === msg);
}

interface ValidatedBroadcastDraft {
  subject: string;
  markdownBody: string;
  includeEventDetails: boolean;
  replyTo?: string;
}

function validateBroadcastDraft(input: {
  subject?: string;
  markdownBody?: string;
  includeEventDetails?: boolean;
  replyTo?: string;
}): ValidatedBroadcastDraft {
  const subject = (input.subject || '').replace(/[\r\n]+/g, ' ').trim();
  if (!subject) {
    throw new Error('Please enter an email subject.');
  }
  if (subject.length > MAX_BROADCAST_SUBJECT_LENGTH) {
    throw new Error(
      `Email subject must be ${MAX_BROADCAST_SUBJECT_LENGTH} characters or fewer.`
    );
  }

  const markdownBody = (input.markdownBody || '').trim();
  if (!markdownBody) {
    throw new Error('Please enter an email message body.');
  }

  let replyTo: string | undefined;
  if (input.replyTo !== undefined && input.replyTo.trim() !== '') {
    const cleanReplyTo = input.replyTo.replace(/[\r\n]+/g, '').trim();
    if (!SIMPLE_EMAIL_REGEX.test(cleanReplyTo)) {
      throw new Error('Please enter a valid Reply-To email address.');
    }
    replyTo = cleanReplyTo;
  }

  return {
    subject,
    markdownBody,
    includeEventDetails: input.includeEventDetails !== false,
    replyTo,
  };
}

export class ListEventBroadcastRecipientsUseCase
  implements ListEventBroadcastRecipientsInboundPort
{
  constructor(
    private eventRepo: EventRepositoryOutboundPort,
    private ticketRepo: EventTicketRepositoryOutboundPort
  ) {}

  async execute(eventId: string): Promise<EventEmailRecipient[]> {
    const event = await this.eventRepo.getEventById(eventId);
    if (!event) {
      throw new Error('Event not found.');
    }
    const tickets = await this.ticketRepo.listTicketsByEvent(eventId);
    return extractConfirmedEventRecipients(tickets);
  }
}

export class ListEventBroadcastEmailsUseCase
  implements ListEventBroadcastEmailsInboundPort
{
  constructor(
    private eventRepo: EventRepositoryOutboundPort,
    private broadcastRepo: EventBroadcastEmailRepositoryOutboundPort
  ) {}

  async execute(eventId: string): Promise<EventBroadcastEmailRecord[]> {
    const event = await this.eventRepo.getEventById(eventId);
    if (!event) {
      throw new Error('Event not found.');
    }
    return this.broadcastRepo.listBroadcastRecordsByEvent(eventId);
  }
}

export class PreviewEventBroadcastEmailUseCase
  implements PreviewEventBroadcastEmailInboundPort
{
  constructor(private eventRepo: EventRepositoryOutboundPort) {}

  async execute(
    input: PreviewEventBroadcastEmailInput
  ): Promise<PreviewEventBroadcastEmailOutput> {
    const event = await this.eventRepo.getEventById(input.eventId);
    if (!event) {
      throw new Error('Event not found.');
    }

    const draft = validateBroadcastDraft(input);
    const sampleNames = [
      (input.sampleRecipientName || '').trim() || 'Jane Runner',
    ];
    const previewSubject = applyRecipientPersonalization(draft.subject, sampleNames);
    const previewMarkdown = applyRecipientPersonalization(
      draft.markdownBody,
      sampleNames
    );

    const fromAddress = resolveEventFromEmail(event);
    const html = buildEventBroadcastEmailHtml({
      event,
      subject: previewSubject,
      markdownBody: previewMarkdown,
      includeEventDetails: draft.includeEventDetails,
      logoMode: 'browser_preview',
    });

    return {
      eventId: event.id,
      eventTitle: event.title,
      fromAddress,
      toAddress: 'Each selected ticket holder (sent individually)',
      replyTo: draft.replyTo,
      subject: previewSubject,
      includeEventDetails: draft.includeEventDetails,
      html,
    };
  }
}

export class SendEventBroadcastEmailUseCase
  implements SendEventBroadcastEmailInboundPort
{
  constructor(
    private eventRepo: EventRepositoryOutboundPort,
    private ticketRepo: EventTicketRepositoryOutboundPort,
    private broadcastRepo: EventBroadcastEmailRepositoryOutboundPort,
    private emailPort: EmailOutboundPort
  ) {}

  async execute(
    input: SendEventBroadcastEmailUseCaseInput,
    now: Date = new Date()
  ): Promise<SendEventBroadcastEmailUseCaseOutput> {
    const event = await this.eventRepo.getEventById(input.eventId);
    if (!event) {
      throw new Error('Event not found.');
    }

    const draft = validateBroadcastDraft(input);

    const rawEmails = Array.isArray(input.recipientEmails) ? input.recipientEmails : [];
    const uniqueSelectedEmails = Array.from(
      new Set(rawEmails.map((e) => normalizeRecipientEmail(e)).filter(Boolean))
    );

    if (uniqueSelectedEmails.length === 0) {
      throw new Error('Please select at least one ticket holder recipient.');
    }

    const tickets = await this.ticketRepo.listTicketsByEvent(event.id);
    const confirmedRecipients = extractConfirmedEventRecipients(tickets);
    if (confirmedRecipients.length === 0) {
      throw new Error('There are no confirmed ticket holders for this event.');
    }

    const confirmedByEmail = new Map(
      confirmedRecipients.map((r) => [r.email, r])
    );

    const selectedRecipients: EventEmailRecipient[] = [];
    for (const selectedEmail of uniqueSelectedEmails) {
      const confirmed = confirmedByEmail.get(selectedEmail);
      if (!confirmed) {
        throw new Error(
          'One or more selected recipients do not hold a confirmed ticket for this event.'
        );
      }
      selectedRecipients.push(confirmed);
    }

    const fromAddress = resolveEventFromEmail(event);
    const delivery = await this.emailPort.sendEventBroadcastEmail({
      event,
      fromAddress,
      replyTo: draft.replyTo,
      subject: draft.subject,
      markdownBody: draft.markdownBody,
      includeEventDetails: draft.includeEventDetails,
      recipients: selectedRecipients,
    });

    const sentAtIso = now.toISOString();
    const record: EventBroadcastEmailRecord = {
      id: `evmail_${now.getTime()}_${Math.random().toString(36).substring(2, 7)}`,
      eventId: event.id,
      eventTitle: event.title,
      subject: draft.subject,
      markdownBody: draft.markdownBody,
      includeEventDetails: draft.includeEventDetails,
      fromEmail: fromAddress,
      ...(draft.replyTo ? { replyTo: draft.replyTo } : {}),
      recipientCount: delivery.sentCount,
      ...(delivery.failedCount > 0 ? { failedCount: delivery.failedCount } : {}),
      batchCount: delivery.batchCount,
      status: delivery.status,
      messageIds: delivery.messageIds,
      ...(delivery.failureReason ? { failureReason: delivery.failureReason } : {}),
      sentAt: sentAtIso,
    };

    const savedRecord = await this.broadcastRepo.saveBroadcastRecord(record);

    return {
      record: savedRecord,
      delivery,
    };
  }
}
