import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockSet, mockGet, mockWhere, mockDoc, mockCollection } = vi.hoisted(() => {
  const mockSet = vi.fn();
  const mockGet = vi.fn();
  const mockWhere = vi.fn(() => ({
    get: mockGet,
  }));
  const mockDoc = vi.fn(() => ({
    set: mockSet,
  }));
  const mockCollection = vi.fn(() => ({
    doc: mockDoc,
    where: mockWhere,
  }));

  return { mockSet, mockGet, mockWhere, mockDoc, mockCollection };
});

vi.mock('./FirebaseAdminConfig', () => ({
  adminDb: {
    collection: mockCollection,
  },
}));

import { FirestoreEventBroadcastEmailRepositoryAdapter } from './FirestoreEventBroadcastEmailRepositoryAdapter';
import { EventBroadcastEmailRecord } from '../../../domain/entities/EventBroadcastEmail';

describe('FirestoreEventBroadcastEmailRepositoryAdapter', () => {
  let adapter: FirestoreEventBroadcastEmailRepositoryAdapter;

  const sampleRecord: EventBroadcastEmailRecord = {
    id: 'evmail_1',
    eventId: 'evt_1',
    eventTitle: 'PRRC Christmas Party 2026',
    subject: 'Welcome & Dress Code',
    markdownBody: 'Arrive at **7:30pm**!',
    includeEventDetails: true,
    fromEmail: 'Peasants Running Club <events@peasants-running-kit.store>',
    recipientCount: 38,
    batchCount: 1,
    status: 'sent',
    messageIds: ['resend_msg_1'],
    sentAt: '2026-12-10T12:00:00.000Z',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    adapter = new FirestoreEventBroadcastEmailRepositoryAdapter();
  });

  it('saves a PII-free broadcast email record to Firestore event_emails collection', async () => {
    mockSet.mockResolvedValueOnce(undefined);

    const saved = await adapter.saveBroadcastRecord(sampleRecord);

    expect(mockCollection).toHaveBeenCalledWith('event_emails');
    expect(mockDoc).toHaveBeenCalledWith('evmail_1');
    expect(mockSet).toHaveBeenCalledWith(sampleRecord);
    expect(saved.recipientCount).toBe(38);
  });

  it('throws descriptive error when Firestore set fails', async () => {
    mockSet.mockRejectedValueOnce(new Error('Permission denied'));

    await expect(adapter.saveBroadcastRecord(sampleRecord)).rejects.toThrow(
      'Failed to save event broadcast email record in Firestore: Permission denied'
    );
  });

  it('lists broadcast records by eventId sorted newest first and falls back to memory on error', async () => {
    const older: EventBroadcastEmailRecord = {
      ...sampleRecord,
      id: 'evmail_older',
      sentAt: '2026-12-01T12:00:00.000Z',
    };
    const newer: EventBroadcastEmailRecord = {
      ...sampleRecord,
      id: 'evmail_newer',
      sentAt: '2026-12-12T12:00:00.000Z',
    };

    mockGet.mockResolvedValueOnce({
      docs: [{ data: () => older }, { data: () => newer }],
    });

    const list = await adapter.listBroadcastRecordsByEvent('evt_1');
    expect(mockWhere).toHaveBeenCalledWith('eventId', '==', 'evt_1');
    expect(list.map((r) => r.id)).toEqual(['evmail_newer', 'evmail_older']);

    mockGet.mockRejectedValueOnce(new Error('Offline'));
    const fallback = await adapter.listBroadcastRecordsByEvent('evt_1');
    expect(Array.isArray(fallback)).toBe(true);
  });
});
