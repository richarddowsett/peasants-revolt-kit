import { EventBroadcastEmailRecord } from '../../entities/EventBroadcastEmail';

export interface EventBroadcastEmailRepositoryOutboundPort {
  saveBroadcastRecord(
    record: EventBroadcastEmailRecord
  ): Promise<EventBroadcastEmailRecord>;
  listBroadcastRecordsByEvent(
    eventId: string
  ): Promise<EventBroadcastEmailRecord[]>;
}
