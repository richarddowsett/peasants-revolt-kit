import { ClubEvent, EventTicket } from '../../entities/ClubEvent';
import { EventBroadcastDeliveryStatus } from '../../entities/EventBroadcastEmail';

export interface SendEventBroadcastEmailInput {
  event: ClubEvent;
  fromAddress: string;
  replyTo?: string;
  subject: string;
  markdownBody: string;
  includeEventDetails: boolean;
  bccRecipients: string[];
}

export interface SendEventBroadcastEmailResult {
  sentCount: number;
  batchCount: number;
  totalBatches: number;
  messageIds: string[];
  status: EventBroadcastDeliveryStatus;
  failureReason?: string;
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
