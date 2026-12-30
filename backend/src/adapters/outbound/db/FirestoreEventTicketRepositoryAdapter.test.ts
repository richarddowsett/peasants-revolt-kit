import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockSet, mockGet, mockDoc, mockCollection, mockRunTransaction } = vi.hoisted(() => {
  const mockSet = vi.fn();
  const mockGet = vi.fn();
  const mockDoc = vi.fn(() => ({
    set: mockSet,
    get: mockGet,
  }));
  const mockCollection = vi.fn(() => ({
    doc: mockDoc,
    get: mockGet,
    where: vi.fn().mockReturnThis(),
  }));
  const mockRunTransaction = vi.fn();

  return { mockSet, mockGet, mockDoc, mockCollection, mockRunTransaction };
});

vi.mock('./FirebaseAdminConfig', () => ({
  adminDb: {
    collection: mockCollection,
    runTransaction: mockRunTransaction,
  },
}));

import { FirestoreEventTicketRepositoryAdapter } from './FirestoreEventTicketRepositoryAdapter';
import { EventTicket } from '../../../domain/entities/ClubEvent';

describe('FirestoreEventTicketRepositoryAdapter', () => {
  let adapter: FirestoreEventTicketRepositoryAdapter;

  const sampleTicket: EventTicket = {
    id: 'PRRC-EVT-2026-0001',
    eventId: 'evt_1',
    eventTitle: 'Christmas Party',
    eventStartDate: '2026-12-19T19:30:00.000Z',
    eventAddress: 'Brentwood',
    ticketUuid: 'uuid-1234-5678',
    userName: 'Jane Runner',
    userEmail: 'jane@example.com',
    unitPrice: 25,
    status: 'payment_successful',
    monzoReference: 'PRRC-EVT-0001',
    paymentLinkUrl: 'https://monzo.me',
    checkedIn: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    adapter = new FirestoreEventTicketRepositoryAdapter();
  });

  describe('createTicket', () => {
    it('persists ticket to firestore and local memory', async () => {
      mockSet.mockResolvedValueOnce(undefined);

      const created = await adapter.createTicket(sampleTicket);
      expect(mockDoc).toHaveBeenCalledWith('PRRC-EVT-2026-0001');
      expect(mockSet).toHaveBeenCalledWith(sampleTicket);
      expect(created.id).toBe('PRRC-EVT-2026-0001');
    });

    it('throws error when firestore set fails', async () => {
      mockSet.mockRejectedValueOnce(new Error('Write permission denied'));

      await expect(adapter.createTicket(sampleTicket)).rejects.toThrow('Failed to create event ticket in Firestore');
    });
  });

  describe('getTicketById', () => {
    it('returns ticket when found in firestore', async () => {
      mockGet.mockResolvedValueOnce({
        exists: true,
        data: () => sampleTicket,
      });

      const ticket = await adapter.getTicketById('PRRC-EVT-2026-0001');
      expect(ticket?.id).toBe('PRRC-EVT-2026-0001');
    });

    it('returns null when ticket does not exist', async () => {
      mockGet.mockResolvedValueOnce({ exists: false });

      const ticket = await adapter.getTicketById('missing');
      expect(ticket).toBeNull();
    });

    it('falls back to local memory store when firestore throws', async () => {
      mockGet.mockRejectedValueOnce(new Error('Network error'));

      const ticket = await adapter.getTicketById('PRRC-EVT-2026-0001');
      expect(ticket?.id).toBe('PRRC-EVT-2026-0001');
    });
  });

  describe('getTicketByUuid', () => {
    it('returns ticket by uuid from firestore query', async () => {
      mockGet.mockResolvedValueOnce({
        empty: false,
        docs: [{ data: () => sampleTicket }],
      });

      const ticket = await adapter.getTicketByUuid('uuid-1234-5678');
      expect(ticket?.ticketUuid).toBe('uuid-1234-5678');
    });

    it('returns null when query returns empty', async () => {
      mockGet.mockResolvedValueOnce({ empty: true, docs: [] });

      const ticket = await adapter.getTicketByUuid('unknown-uuid');
      expect(ticket).toBeNull();
    });

    it('falls back to local memory store on error', async () => {
      mockGet.mockRejectedValueOnce(new Error('Query error'));

      const ticket = await adapter.getTicketByUuid('uuid-1234-5678');
      expect(ticket?.ticketUuid).toBe('uuid-1234-5678');
    });
  });

  describe('listTicketsByEvent', () => {
    it('returns tickets for the event', async () => {
      mockGet.mockResolvedValueOnce({
        docs: [{ data: () => sampleTicket }],
      });

      const tickets = await adapter.listTicketsByEvent('evt_1');
      expect(tickets).toHaveLength(1);
    });

    it('falls back to local memory store on error', async () => {
      mockGet.mockRejectedValueOnce(new Error('Fetch error'));

      const tickets = await adapter.listTicketsByEvent('evt_1');
      expect(Array.isArray(tickets)).toBe(true);
    });
  });

  describe('updateTicket', () => {
    it('updates ticket in firestore and local memory', async () => {
      mockGet.mockResolvedValueOnce({
        exists: true,
        data: () => sampleTicket,
      });
      mockSet.mockResolvedValueOnce(undefined);

      const updated = await adapter.updateTicket('PRRC-EVT-2026-0001', {
        checkedIn: true,
      });

      expect(mockSet).toHaveBeenCalledWith(expect.objectContaining({ checkedIn: true }), { merge: true });
      expect(updated.checkedIn).toBe(true);
    });
  });

  describe('reserveAndCreateTicket', () => {
    const sampleEvent = {
      id: 'evt_xmas',
      title: 'Xmas Party',
      description: 'Party',
      startDate: '2026-12-19T19:30:00.000Z',
      saleStartAt: '2026-11-01T09:00:00.000Z',
      maxTickets: 50,
      ticketPrice: 25,
      address: 'Brentwood',
      logoUrl: '',
      fromEmail: 'events@test.com',
      createdAt: '2026-10-01T00:00:00.000Z',
      updatedAt: '2026-10-01T00:00:00.000Z',
      ticketsSold: 0,
      nextTicketSequence: 1,
    };

    it('reserves and creates ticket inside a transaction when capacity is available', async () => {
      const mockTx = {
        get: vi
          .fn()
          // 1. eventRef
          .mockResolvedValueOnce({
            exists: true,
            data: () => sampleEvent,
          })
          // 2. counterRef
          .mockResolvedValueOnce({
            exists: false,
          })
          // 3. ticketRef
          .mockResolvedValueOnce({
            exists: false,
          }),
        create: vi.fn(),
        set: vi.fn(),
      };
      mockRunTransaction.mockImplementationOnce(async (cb) => cb(mockTx));

      const ticket = await adapter.reserveAndCreateTicket({
        event: sampleEvent,
        userName: 'John Runner',
        userEmail: 'john@example.com',
        paymentLinkGenerator: (ref, price) => `https://monzo.me/${price}?d=${ref}`,
        now: new Date('2026-11-10T12:00:00.000Z'),
      });

      expect(ticket.id).toBe('PRRC-EVT-2026-0001');
      expect(mockTx.create).toHaveBeenCalled();
      expect(mockTx.set).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ nextSequence: 2 }),
        { merge: true }
      );
    });

    it('reserves and creates ticket for free event with status payment_successful, £0 unitPrice, and empty payment link', async () => {
      const freeEvent = {
        ...sampleEvent,
        id: 'evt_free',
        title: 'Free 5k Social',
        ticketPrice: 0,
        isFree: true,
      };

      const mockTx = {
        get: vi
          .fn()
          // 1. eventRef
          .mockResolvedValueOnce({
            exists: true,
            data: () => freeEvent,
          })
          // 2. counterRef
          .mockResolvedValueOnce({
            exists: false,
          })
          // 3. ticketRef
          .mockResolvedValueOnce({
            exists: false,
          }),
        create: vi.fn(),
        set: vi.fn(),
      };
      mockRunTransaction.mockImplementationOnce(async (cb) => cb(mockTx));
      const paymentLinkGenerator = vi.fn();

      const ticket = await adapter.reserveAndCreateTicket({
        event: freeEvent,
        userName: 'Free Runner',
        userEmail: 'free@example.com',
        paymentLinkGenerator,
        now: new Date('2026-11-10T12:00:00.000Z'),
      });

      expect(ticket.id).toBe('PRRC-EVT-2026-0001');
      expect(ticket.isFree).toBe(true);
      expect(ticket.unitPrice).toBe(0);
      expect(ticket.status).toBe('payment_successful');
      expect(ticket.paymentLinkUrl).toBe('');
      expect(paymentLinkGenerator).not.toHaveBeenCalled();
      expect(mockTx.create).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          isFree: true,
          unitPrice: 0,
          status: 'payment_successful',
          paymentLinkUrl: '',
        })
      );
    });

    it('throws sold out error when ticketsSold reaches maxTickets', async () => {
      const soldOutEvent = { ...sampleEvent, ticketsSold: 50, maxTickets: 50 };
      const mockTx = {
        get: vi.fn().mockResolvedValueOnce({
          exists: true,
          data: () => soldOutEvent,
        }),
        create: vi.fn(),
        set: vi.fn(),
      };
      mockRunTransaction.mockImplementationOnce(async (cb) => cb(mockTx));

      await expect(
        adapter.reserveAndCreateTicket({
          event: soldOutEvent,
          userName: 'John Runner',
          userEmail: 'john@example.com',
          paymentLinkGenerator: () => 'link',
          now: new Date('2026-11-10T12:00:00.000Z'),
        })
      ).rejects.toThrow('Sorry, this event is sold out!');
    });

    it('throws closed error when saleEndAt is reached', async () => {
      const closedEvent = {
        ...sampleEvent,
        saleEndAt: '2026-11-15T00:00:00.000Z',
      };
      const mockTx = {
        get: vi.fn().mockResolvedValueOnce({
          exists: true,
          data: () => closedEvent,
        }),
        create: vi.fn(),
        set: vi.fn(),
      };
      mockRunTransaction.mockImplementationOnce(async (cb) => cb(mockTx));

      await expect(
        adapter.reserveAndCreateTicket({
          event: closedEvent,
          userName: 'Late Runner',
          userEmail: 'late@example.com',
          paymentLinkGenerator: () => 'link',
          now: new Date('2026-11-20T00:00:00.000Z'),
        })
      ).rejects.toThrow('Ticket sales for this event have closed.');
    });

    it('throws database error and does not obscure failure when transaction fails', async () => {
      mockRunTransaction.mockRejectedValueOnce(new Error('Network error'));

      await expect(
        adapter.reserveAndCreateTicket({
          event: { ...sampleEvent, id: 'evt_fallback', maxTickets: 10 },
          userName: 'Fallback User',
          userEmail: 'fallback@example.com',
          paymentLinkGenerator: (ref) => `https://monzo.me/${ref}`,
        })
      ).rejects.toThrow('Failed to reserve ticket in database: Network error');
    });

    it('handles distinct ticket IDs in transactions when previous tickets exist in firestore', async () => {
      const eventB = { ...sampleEvent, id: 'evt_2', nextTicketSequence: 1 };
      const mockTx = {
        get: vi
          .fn()
          // 1. Read event
          .mockResolvedValueOnce({
            exists: true,
            data: () => eventB,
          })
          // 2. Read counterRef
          .mockResolvedValueOnce({
            exists: false,
          })
          // 3. Check ticketRef PRRC-EVT-2026-0001 -> ALREADY EXISTS (created by another event)!
          .mockResolvedValueOnce({
            exists: true,
            data: () => ({ id: 'PRRC-EVT-2026-0001', eventId: 'evt_1' }),
          })
          // 4. Check ticketRef PRRC-EVT-2026-0002 -> does not exist
          .mockResolvedValueOnce({
            exists: false,
          }),
        create: vi.fn(),
        set: vi.fn(),
      };
      mockRunTransaction.mockImplementationOnce(async (cb) => cb(mockTx));

      const ticket = await adapter.reserveAndCreateTicket({
        event: eventB,
        userName: 'Bob Runner',
        userEmail: 'bob@example.com',
        paymentLinkGenerator: () => 'link',
        now: new Date('2026-11-10T12:00:00.000Z'),
      });

      expect(ticket.id).toBe('PRRC-EVT-2026-0002');
      expect(mockTx.create).toHaveBeenCalled();
    });
  });

  describe('cancelTicketAndReleaseCapacity', () => {
    it('reads ticket and event before any writes and decrements event ticketsSold in transaction', async () => {
      const pendingTicket = {
        ...sampleTicket,
        id: 'PRRC-EVT-2026-0099',
        status: 'pending_payment',
        eventId: 'evt_1',
      };
      let hasWritten = false;
      const mockTx = {
        get: vi.fn(async () => {
          if (hasWritten) {
            throw new Error(
              'Firestore transactions require all reads to be executed before all writes.'
            );
          }
          if (mockTx.get.mock.calls.length === 1) {
            return {
              exists: true,
              data: () => pendingTicket,
            };
          }
          return {
            exists: true,
            data: () => ({ id: 'evt_1', ticketsSold: 5 }),
          };
        }),
        set: vi.fn(() => {
          hasWritten = true;
        }),
      };
      mockRunTransaction.mockImplementationOnce(async (cb) => cb(mockTx));

      const cancelled = await adapter.cancelTicketAndReleaseCapacity(
        'PRRC-EVT-2026-0099',
        'Payment not received in good time'
      );

      expect(cancelled.status).toBe('cancelled');
      expect(cancelled.cancellationReason).toBe(
        'Payment not received in good time'
      );
      expect(mockTx.get).toHaveBeenCalledTimes(2);
      expect(mockTx.set).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ ticketsSold: 4 }),
        { merge: true }
      );
    });

    it('returns existing cancelled ticket without decrementing capacity again', async () => {
      const alreadyCancelled = {
        ...sampleTicket,
        id: 'PRRC-EVT-2026-0098',
        status: 'cancelled',
        cancelledAt: '2026-11-01T10:00:00.000Z',
        cancellationReason: 'Already cancelled',
      };
      const mockTx = {
        get: vi.fn().mockResolvedValueOnce({
          exists: true,
          data: () => alreadyCancelled,
        }),
        set: vi.fn(),
      };
      mockRunTransaction.mockImplementationOnce(async (cb) => cb(mockTx));

      const result = await adapter.cancelTicketAndReleaseCapacity(
        'PRRC-EVT-2026-0098'
      );

      expect(result.status).toBe('cancelled');
      expect(mockTx.set).not.toHaveBeenCalled();
    });

    it('throws not found error when ticket does not exist', async () => {
      const mockTx = {
        get: vi.fn().mockResolvedValueOnce({ exists: false }),
        set: vi.fn(),
      };
      mockRunTransaction.mockImplementationOnce(async (cb) => cb(mockTx));

      await expect(
        adapter.cancelTicketAndReleaseCapacity('PRRC-EVT-2026-9999')
      ).rejects.toThrow('Event ticket PRRC-EVT-2026-9999 not found');
    });

    it('throws database error and does NOT silently mutate memory store when firestore transaction fails', async () => {
      const cachedTicket: EventTicket = {
        ...sampleTicket,
        id: 'PRRC-EVT-2026-0026',
        status: 'pending_payment',
      };
      // Populate localMemoryTickets via listAllTickets just like loading /admin/orders does
      mockGet.mockResolvedValueOnce({
        docs: [{ data: () => cachedTicket }],
      });
      await adapter.listAllTickets();

      mockRunTransaction.mockRejectedValueOnce(new Error('Firestore transaction aborted'));

      await expect(
        adapter.cancelTicketAndReleaseCapacity(
          'PRRC-EVT-2026-0026',
          'Payment not received in good time'
        )
      ).rejects.toThrow(
        'Failed to cancel event ticket in database: Firestore transaction aborted'
      );

      // Verify the cached in-memory ticket was NOT silently mutated to cancelled
      mockGet.mockRejectedValueOnce(new Error('Offline'));
      const stillPending = await adapter.getTicketById('PRRC-EVT-2026-0026');
      expect(stillPending?.status).toBe('pending_payment');
    });
  });
});
