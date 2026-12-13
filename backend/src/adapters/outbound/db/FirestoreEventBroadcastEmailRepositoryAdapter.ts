import { EventBroadcastEmailRepositoryOutboundPort } from '../../../domain/ports/outbound/EventBroadcastEmailRepositoryOutboundPort';
import { EventBroadcastEmailRecord } from '../../../domain/entities/EventBroadcastEmail';
import { adminDb } from './FirebaseAdminConfig';

function stripUndefined<T extends object>(obj: T): T {
  const cleaned: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      cleaned[k] = v;
    }
  }
  return cleaned as T;
}

export class FirestoreEventBroadcastEmailRepositoryAdapter
  implements EventBroadcastEmailRepositoryOutboundPort
{
  private readonly collectionName = 'event_emails';
  private static localMemoryRecords: EventBroadcastEmailRecord[] = [];

  async saveBroadcastRecord(
    record: EventBroadcastEmailRecord
  ): Promise<EventBroadcastEmailRecord> {
    const cleaned = stripUndefined({
      id: record.id,
      eventId: record.eventId,
      eventTitle: record.eventTitle,
      subject: record.subject,
      markdownBody: record.markdownBody,
      includeEventDetails: record.includeEventDetails,
      fromEmail: record.fromEmail,
      replyTo: record.replyTo,
      recipientCount: record.recipientCount,
      failedCount: record.failedCount,
      batchCount: record.batchCount,
      status: record.status,
      messageIds: record.messageIds,
      failureReason: record.failureReason,
      sentAt: record.sentAt,
    });

    try {
      await adminDb.collection(this.collectionName).doc(cleaned.id).set(cleaned);
      console.log(
        `[Firestore DB] Saved event broadcast email record ${cleaned.id} for event ${cleaned.eventId} (recipients: ${cleaned.recipientCount})`
      );
    } catch (err) {
      console.error(
        `[Firestore DB error] Failed to save event broadcast email record ${cleaned.id}:`,
        err
      );
      throw new Error(
        `Failed to save event broadcast email record in Firestore: ${(err as Error).message}`
      );
    }

    FirestoreEventBroadcastEmailRepositoryAdapter.localMemoryRecords.push(cleaned);
    return cleaned;
  }

  async listBroadcastRecordsByEvent(
    eventId: string
  ): Promise<EventBroadcastEmailRecord[]> {
    try {
      const snapshot = await adminDb
        .collection(this.collectionName)
        .where('eventId', '==', eventId)
        .get();
      const records = snapshot.docs.map(
        (doc) => doc.data() as EventBroadcastEmailRecord
      );
      return records.sort(
        (a, b) => new Date(b.sentAt).getTime() - new Date(a.sentAt).getTime()
      );
    } catch (err) {
      console.warn(
        `[Firestore DB notice] Failed to list broadcast email records for event ${eventId}:`,
        err
      );
      return FirestoreEventBroadcastEmailRepositoryAdapter.localMemoryRecords
        .filter((r) => r.eventId === eventId)
        .sort((a, b) => new Date(b.sentAt).getTime() - new Date(a.sentAt).getTime());
    }
  }
}
