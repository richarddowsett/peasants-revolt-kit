import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  applyRecipientPersonalization,
  chunkRecipientsForBatch,
  extractConfirmedEventRecipients,
  formatRecipientGreetingName,
} from '../entities/EventBroadcastEmail';
import {
  ListEventBroadcastEmailsUseCase,
  ListEventBroadcastRecipientsUseCase,
  PreviewEventBroadcastEmailUseCase,
  SendEventBroadcastEmailUseCase,
} from './EventBroadcastEmailUseCases';
import { ClubEvent, EventTicket } from '../entities/ClubEvent';
import { EventRepositoryOutboundPort } from '../ports/outbound/EventRepositoryOutboundPort';
import { EventTicketRepositoryOutboundPort } from '../ports/outbound/EventTicketRepositoryOutboundPort';
import { EventBroadcastEmailRepositoryOutboundPort } from '../ports/outbound/EventBroadcastEmailRepositoryOutboundPort';
import { EmailOutboundPort } from '../ports/outbound/EmailOutboundPort';

describe('EventBroadcastEmail domain & use cases', () => {
  const sampleEvent: ClubEvent = {
    id: 'evt_1',
    title: 'PRRC Winter 10k Social',
    description: 'Winter run and brunch',
    startDate: '2026-12-20T09:00:00.000Z',
    saleStartAt: '2026-11-01T09:00:00.000Z',
    maxTickets: 100,
    ticketPrice: 15,
    address: 'Brentwood High Street',
    logoUrl: '',
    fromEmail: 'Peasants Running Club <events@peasants-running-kit.store>',
    createdAt: '2026-10-01T00:00:00.000Z',
    updatedAt: '2026-10-01T00:00:00.000Z',
  };

  const makeTicket = (
    overrides: Partial<EventTicket> & Pick<EventTicket, 'id' | 'userName' | 'userEmail' | 'status'>
  ): EventTicket => ({
    eventId: 'evt_1',
    eventTitle: sampleEvent.title,
    eventStartDate: sampleEvent.startDate,
    eventAddress: sampleEvent.address,
    unitPrice: 15,
    paymentLinkUrl: 'https://monzo.me/test',
    monzoReference: overrides.id,
    ticketUuid: `uuid-${overrides.id}`,
    checkedIn: overrides.status === 'completed',
    createdAt: '2026-11-10T10:00:00.000Z',
    updatedAt: '2026-11-10T10:00:00.000Z',
    ...overrides,
  });

  const sampleTickets: EventTicket[] = [
    makeTicket({
      id: 'T1',
      userName: 'Alice Runner',
      userEmail: 'Alice@Example.com',
      status: 'payment_successful',
    }),
    makeTicket({
      id: 'T2',
      userName: 'Bob Guest',
      userEmail: 'alice@example.com ',
      status: 'completed',
    }),
    makeTicket({
      id: 'T3',
      userName: 'Charlie CheckedIn',
      userEmail: 'charlie@example.com',
      status: 'completed',
    }),
    makeTicket({
      id: 'T4',
      userName: 'Unpaid Dan',
      userEmail: 'dan@example.com',
      status: 'pending_payment',
    }),
    makeTicket({
      id: 'T5',
      userName: 'Cancelled Eve',
      userEmail: 'eve@example.com',
      status: 'cancelled',
    }),
  ];

  let mockEventRepo: EventRepositoryOutboundPort;
  let mockTicketRepo: EventTicketRepositoryOutboundPort;
  let mockBroadcastRepo: EventBroadcastEmailRepositoryOutboundPort;
  let mockEmailPort: EmailOutboundPort;

  beforeEach(() => {
    mockEventRepo = {
      listEvents: vi.fn(),
      getEventById: vi.fn().mockResolvedValue(sampleEvent),
      createEvent: vi.fn(),
      updateEvent: vi.fn(),
      deleteEvent: vi.fn(),
    };
    mockTicketRepo = {
      createTicket: vi.fn(),
      getTicketById: vi.fn(),
      getTicketByUuid: vi.fn(),
      listTicketsByEvent: vi.fn().mockResolvedValue(sampleTickets),
      listTicketsByEmail: vi.fn(),
      listAllTickets: vi.fn(),
      updateTicket: vi.fn(),
      reserveAndCreateTicket: vi.fn(),
      cancelTicketAndReleaseCapacity: vi.fn(),
    };
    mockBroadcastRepo = {
      saveBroadcastRecord: vi.fn().mockImplementation(async (rec) => rec),
      listBroadcastRecordsByEvent: vi.fn().mockResolvedValue([]),
    };
    mockEmailPort = {
      sendEventTicketEmail: vi.fn(),
      sendEventBroadcastEmail: vi.fn().mockResolvedValue({
        sentCount: 2,
        failedCount: 0,
        batchCount: 1,
        totalBatches: 1,
        messageIds: ['msg_ind_1', 'msg_ind_2'],
        status: 'sent',
      }),
    };
  });

  it('extracts confirmed tickets only and deduplicates case-insensitively by email', () => {
    const recipients = extractConfirmedEventRecipients(sampleTickets);

    expect(recipients).toEqual([
      {
        email: 'alice@example.com',
        attendeeNames: ['Alice Runner', 'Bob Guest'],
        ticketCount: 2,
      },
      {
        email: 'charlie@example.com',
        attendeeNames: ['Charlie CheckedIn'],
        ticketCount: 1,
      },
    ]);
  });

  it('chunks individual recipients into Resend batches of 100', () => {
    const twoHundredFive = Array.from({ length: 205 }, (_, idx) => `u${idx}@example.com`);
    const chunks = chunkRecipientsForBatch(twoHundredFive);
    expect(chunks).toHaveLength(3);
    expect(chunks[0]).toHaveLength(100);
    expect(chunks[1]).toHaveLength(100);
    expect(chunks[2]).toHaveLength(5);
    expect(() => chunkRecipientsForBatch(['a@b.com'], 0)).toThrow(
      'Batch size must be at least 1.'
    );
  });

  it('formats greeting names and replaces {{name}} placeholders case-insensitively', () => {
    expect(formatRecipientGreetingName([])).toBe('Runner');
    expect(formatRecipientGreetingName(['Richard Dowsett'])).toBe('Richard Dowsett');
    expect(formatRecipientGreetingName(['Alice Runner', 'Bob Guest'])).toBe(
      'Alice Runner & Bob Guest'
    );
    expect(formatRecipientGreetingName(['Alice', 'Bob', 'Charlie'])).toBe(
      'Alice, Bob & Charlie'
    );

    expect(
      applyRecipientPersonalization('Hi {{name}}, see you {{ NAME }}!', ['Alice Runner'])
    ).toBe('Hi Alice Runner, see you Alice Runner!');
    expect(applyRecipientPersonalization('No placeholder here', ['Alice'])).toBe(
      'No placeholder here'
    );
    expect(applyRecipientPersonalization('', ['Alice'])).toBe('');
  });

  it('lists confirmed recipients and broadcast history, throwing when event is missing', async () => {
    const listRecipientsUC = new ListEventBroadcastRecipientsUseCase(
      mockEventRepo,
      mockTicketRepo
    );
    const listHistoryUC = new ListEventBroadcastEmailsUseCase(
      mockEventRepo,
      mockBroadcastRepo
    );

    const recipients = await listRecipientsUC.execute('evt_1');
    expect(recipients).toHaveLength(2);

    const history = await listHistoryUC.execute('evt_1');
    expect(history).toEqual([]);

    vi.mocked(mockEventRepo.getEventById).mockResolvedValueOnce(null);
    await expect(listRecipientsUC.execute('missing')).rejects.toThrow('Event not found.');

    vi.mocked(mockEventRepo.getEventById).mockResolvedValueOnce(null);
    await expect(listHistoryUC.execute('missing')).rejects.toThrow('Event not found.');
  });

  it('generates branded HTML preview and validates subject, body, and replyTo', async () => {
    const previewUC = new PreviewEventBroadcastEmailUseCase(mockEventRepo);

    await expect(
      previewUC.execute({ eventId: 'evt_1', subject: '   ', markdownBody: 'Hello' })
    ).rejects.toThrow('Please enter an email subject.');

    await expect(
      previewUC.execute({
        eventId: 'evt_1',
        subject: 'x'.repeat(201),
        markdownBody: 'Hello',
      })
    ).rejects.toThrow('Email subject must be 200 characters or fewer.');

    await expect(
      previewUC.execute({ eventId: 'evt_1', subject: 'Briefing', markdownBody: '  ' })
    ).rejects.toThrow('Please enter an email message body.');

    await expect(
      previewUC.execute({
        eventId: 'evt_1',
        subject: 'Briefing',
        markdownBody: 'Hello',
        replyTo: 'not-an-email',
      })
    ).rejects.toThrow('Please enter a valid Reply-To email address.');

    const preview = await previewUC.execute({
      eventId: 'evt_1',
      subject: 'Race Briefing for {{name}}',
      markdownBody: 'Hi {{name}}, meet at **08:45**!',
      includeEventDetails: true,
      replyTo: 'committee@peasants.store',
    });

    expect(preview.eventTitle).toBe('PRRC Winter 10k Social');
    expect(preview.fromAddress).toBe(sampleEvent.fromEmail);
    expect(preview.toAddress).toBe('Each selected ticket holder (sent individually)');
    expect(preview.replyTo).toBe('committee@peasants.store');
    expect(preview.subject).toBe('Race Briefing for Jane Runner');
    expect(preview.html).toContain('PRRC Winter 10k Social');
    expect(preview.html).toContain('Hi Jane Runner, meet at');
    expect(preview.html).toContain('08:45');
    expect(preview.html).not.toContain('{{name}}');

    const customSamplePreview = await previewUC.execute({
      eventId: 'evt_1',
      subject: 'Hello {{name}}',
      markdownBody: 'Body',
      sampleRecipientName: 'Richard Dowsett',
    });
    expect(customSamplePreview.subject).toBe('Hello Richard Dowsett');
  });

  it('sends individual emails to selected confirmed ticket holders and stores a PII-free audit record', async () => {
    const sendUC = new SendEventBroadcastEmailUseCase(
      mockEventRepo,
      mockTicketRepo,
      mockBroadcastRepo,
      mockEmailPort
    );

    const fixedNow = new Date('2026-12-13T16:30:00.000Z');
    const output = await sendUC.execute(
      {
        eventId: 'evt_1',
        subject: 'Important Event Update',
        markdownBody: 'Bring **trail shoes**!',
        includeEventDetails: true,
        replyTo: 'organiser@peasants.store',
        recipientEmails: ['ALICE@example.com', 'charlie@example.com', 'alice@example.com'],
      },
      fixedNow
    );

    expect(mockEmailPort.sendEventBroadcastEmail).toHaveBeenCalledWith({
      event: sampleEvent,
      fromAddress: sampleEvent.fromEmail,
      replyTo: 'organiser@peasants.store',
      subject: 'Important Event Update',
      markdownBody: 'Bring **trail shoes**!',
      includeEventDetails: true,
      recipients: [
        {
          email: 'alice@example.com',
          attendeeNames: ['Alice Runner', 'Bob Guest'],
          ticketCount: 2,
        },
        {
          email: 'charlie@example.com',
          attendeeNames: ['Charlie CheckedIn'],
          ticketCount: 1,
        },
      ],
    });

    expect(mockBroadcastRepo.saveBroadcastRecord).toHaveBeenCalledTimes(1);
    const savedRecord = vi.mocked(mockBroadcastRepo.saveBroadcastRecord).mock.calls[0][0];
    expect(savedRecord.recipientCount).toBe(2);
    expect(savedRecord.failedCount).toBeUndefined();
    expect(savedRecord.status).toBe('sent');
    expect(savedRecord.sentAt).toBe('2026-12-13T16:30:00.000Z');
    // Strict PII check: no attendee email addresses stored anywhere in the Firestore record
    expect(JSON.stringify(savedRecord)).not.toContain('alice@example.com');
    expect(JSON.stringify(savedRecord)).not.toContain('charlie@example.com');
    expect(output.record.id).toMatch(/^evmail_/);
  });

  it('stores failedCount without failed addresses in Firestore but returns failedRecipients to the admin on partial delivery', async () => {
    vi.mocked(mockEmailPort.sendEventBroadcastEmail).mockResolvedValueOnce({
      sentCount: 1,
      failedCount: 1,
      batchCount: 1,
      totalBatches: 1,
      messageIds: ['msg_ind_1'],
      status: 'partially_sent',
      failureReason: '1 of 2 individual email(s) failed: Invalid `to` field',
      failedRecipients: [{ email: 'charlie@example.com', reason: 'Invalid `to` field' }],
    });

    const sendUC = new SendEventBroadcastEmailUseCase(
      mockEventRepo,
      mockTicketRepo,
      mockBroadcastRepo,
      mockEmailPort
    );

    const output = await sendUC.execute({
      eventId: 'evt_1',
      subject: 'Update',
      markdownBody: 'Body',
      recipientEmails: ['alice@example.com', 'charlie@example.com'],
    });

    const savedRecord = vi.mocked(mockBroadcastRepo.saveBroadcastRecord).mock.calls[0][0];
    expect(savedRecord.status).toBe('partially_sent');
    expect(savedRecord.recipientCount).toBe(1);
    expect(savedRecord.failedCount).toBe(1);
    expect(JSON.stringify(savedRecord)).not.toContain('charlie@example.com');

    expect(output.delivery.failedRecipients).toEqual([
      { email: 'charlie@example.com', reason: 'Invalid `to` field' },
    ]);
  });

  it('rejects unconfirmed, cancelled, or unknown recipient emails on send', async () => {
    const sendUC = new SendEventBroadcastEmailUseCase(
      mockEventRepo,
      mockTicketRepo,
      mockBroadcastRepo,
      mockEmailPort
    );

    await expect(
      sendUC.execute({
        eventId: 'evt_1',
        subject: 'Update',
        markdownBody: 'Body',
        recipientEmails: [],
      })
    ).rejects.toThrow('Please select at least one ticket holder recipient.');

    // Unpaid pending_payment ticket holder -> must be rejected
    await expect(
      sendUC.execute({
        eventId: 'evt_1',
        subject: 'Update',
        markdownBody: 'Body',
        recipientEmails: ['alice@example.com', 'dan@example.com'],
      })
    ).rejects.toThrow(
      'One or more selected recipients do not hold a confirmed ticket for this event.'
    );

    // Arbitrary external email -> must be rejected
    await expect(
      sendUC.execute({
        eventId: 'evt_1',
        subject: 'Update',
        markdownBody: 'Body',
        recipientEmails: ['outsider@example.com'],
      })
    ).rejects.toThrow(
      'One or more selected recipients do not hold a confirmed ticket for this event.'
    );

    expect(mockEmailPort.sendEventBroadcastEmail).not.toHaveBeenCalled();
  });
});
