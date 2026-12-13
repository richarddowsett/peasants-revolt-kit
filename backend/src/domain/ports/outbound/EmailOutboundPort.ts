import { ClubEvent, EventTicket } from '../../entities/ClubEvent';
import {
  EventBroadcastDeliveryStatus,
  EventBroadcastFailedRecipient,
  EventEmailRecipient,
} from '../../entities/EventBroadcastEmail';

export interface SendEventBroadcastEmailInput {
  event: ClubEvent;
  fromAddress: string;
  replyTo?: string;
  subject: string;
  markdownBody: string;
  includeEventDetails: boolean;
  recipients: EventEmailRecipient[];
}

export interface SendEventBroadcastEmailResult {
  sentCount: number;
  failedCount: number;
  batchCount: number;
  totalBatches: number;
  messageIds: string[];
  status: EventBroadcastDeliveryStatus;
  failureReason?: string;
  failedRecipients?: EventBroadcastFailedRecipient[];
}

export interface EmailOutboundPort {
  sendEventTicketEmail(
    ticket: EventTicket,
    event: ClubEvent
  ): Promise<{ sent: boolean; messageId?: string }>;
  sendEventBroadcastEmail(
    input: SendEventBroadcastEmailInput
  ): Promise<SendEventBroadcastEmailResult>;
}
