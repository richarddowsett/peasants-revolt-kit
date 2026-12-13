import {
  ClubEvent,
  ClubEventWithStats,
  EventTicket,
  EventTicketStatus,
  EventTicketVerificationResult,
} from '../../entities/ClubEvent';
import {
  EventBroadcastEmailRecord,
  EventEmailRecipient,
} from '../../entities/EventBroadcastEmail';
import { SendEventBroadcastEmailResult } from '../outbound/EmailOutboundPort';

export interface ListEventsInboundPort {
  execute(options?: { includePast?: boolean; now?: Date }): Promise<ClubEventWithStats[]>;
}

export interface GetEventByIdInboundPort {
  execute(eventId: string, now?: Date): Promise<ClubEventWithStats | null>;
}

export interface CreateEventInput {
  title: string;
  description: string;
  startDate: string;
  saleStartAt: string;
  saleEndAt?: string;
  maxTickets: number;
  ticketPrice: number;
  isFree?: boolean;
  address: string;
  logoUrl?: string;
  fromEmail?: string;
}

export interface CreateEventInboundPort {
  execute(input: CreateEventInput): Promise<ClubEvent>;
}

export interface UpdateEventInput {
  title?: string;
  description?: string;
  startDate?: string;
  saleStartAt?: string;
  saleEndAt?: string;
  maxTickets?: number;
  ticketPrice?: number;
  isFree?: boolean;
  address?: string;
  logoUrl?: string;
  fromEmail?: string;
}

export interface UpdateEventInboundPort {
  execute(eventId: string, input: UpdateEventInput): Promise<ClubEvent>;
}

export interface DeleteEventInboundPort {
  execute(eventId: string): Promise<void>;
}

export interface PurchaseEventTicketInput {
  eventId: string;
  userName: string;
  userEmail: string;
  userId?: string;
}

export interface PurchaseEventTicketInboundPort {
  execute(input: PurchaseEventTicketInput, now?: Date): Promise<EventTicket>;
}

export interface UpdateEventTicketStatusInboundPort {
  execute(
    ticketId: string,
    status: EventTicketStatus,
    reason?: string
  ): Promise<EventTicket>;
  resendTicketEmail(ticketId: string): Promise<{ sent: boolean; messageId?: string }>;
}

export interface VerifyAndCheckInEventTicketInboundPort {
  execute(ticketUuid: string, eventId?: string): Promise<EventTicketVerificationResult>;
}

export interface ListEventBroadcastRecipientsInboundPort {
  execute(eventId: string): Promise<EventEmailRecipient[]>;
}

export interface ListEventBroadcastEmailsInboundPort {
  execute(eventId: string): Promise<EventBroadcastEmailRecord[]>;
}

export interface PreviewEventBroadcastEmailInput {
  eventId: string;
  subject: string;
  markdownBody: string;
  includeEventDetails?: boolean;
  replyTo?: string;
  sampleRecipientName?: string;
}

export interface PreviewEventBroadcastEmailOutput {
  eventId: string;
  eventTitle: string;
  fromAddress: string;
  toAddress: string;
  replyTo?: string;
  subject: string;
  includeEventDetails: boolean;
  html: string;
}

export interface PreviewEventBroadcastEmailInboundPort {
  execute(input: PreviewEventBroadcastEmailInput): Promise<PreviewEventBroadcastEmailOutput>;
}

export interface SendEventBroadcastEmailUseCaseInput {
  eventId: string;
  subject: string;
  markdownBody: string;
  includeEventDetails?: boolean;
  replyTo?: string;
  recipientEmails: string[];
}

export interface SendEventBroadcastEmailUseCaseOutput {
  record: EventBroadcastEmailRecord;
  delivery: SendEventBroadcastEmailResult;
}

export interface SendEventBroadcastEmailInboundPort {
  execute(
    input: SendEventBroadcastEmailUseCaseInput,
    now?: Date
  ): Promise<SendEventBroadcastEmailUseCaseOutput>;
}
