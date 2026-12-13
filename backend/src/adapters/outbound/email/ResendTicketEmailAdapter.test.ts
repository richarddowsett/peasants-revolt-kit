import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { SecretManagerServiceClient } from '@google-cloud/secret-manager';
import { ResendTicketEmailAdapter } from './ResendTicketEmailAdapter';
import { ClubEvent, EventTicket } from '../../../domain/entities/ClubEvent';

describe('ResendTicketEmailAdapter', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    delete process.env.EVENTS_EMAIL_FROM;
    delete process.env.ENVIRONMENT;
    delete process.env.PROJECT_ID;
    delete process.env.GCP_PROJECT;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  const sampleTicket: EventTicket = {
    id: 'PRRC-EVT-2026-0001',
    eventId: 'evt_xmas_2026',
    eventTitle: 'PRRC Christmas Party 2026',
    eventStartDate: '2026-12-19T19:30:00.000Z',
    eventAddress: 'The Brentwood Tap, CM14',
    userEmail: 'runner@example.com',
    userName: 'Jane Runner',
    unitPrice: 25,
    status: 'payment_successful',
    paymentLinkUrl: 'https://monzo.me/test/25.00?d=PRRC-EVT-2026-0001',
    monzoReference: 'PRRC-EVT-2026-0001',
    ticketUuid: '123e4567-e89b-12d3-a456-426614174000',
    checkedIn: false,
    createdAt: '2026-11-01T10:00:00.000Z',
    updatedAt: '2026-11-01T10:05:00.000Z',
  };

  const sampleEvent: ClubEvent = {
    id: 'evt_xmas_2026',
    title: 'PRRC Christmas Party 2026',
    description: 'Annual festive celebration!',
    startDate: '2026-12-19T19:30:00.000Z',
    saleStartAt: '2026-11-01T09:00:00.000Z',
    maxTickets: 50,
    ticketPrice: 25,
    address: 'The Brentwood Tap, CM14',
    logoUrl: '',
    fromEmail: 'Peasants Running Club <events@peasants-running-kit.store>',
    createdAt: '2026-10-15T00:00:00.000Z',
    updatedAt: '2026-10-15T00:00:00.000Z',
  };

  it('fetches the Resend API key from Google Cloud Secret Manager and sends a branded QR email from events@peasants-running-kit.store', async () => {
    process.env.FORCE_GCP_SECRET_MANAGER = 'true';
    const mockAccessSecretVersion = vi.fn().mockResolvedValue([
      {
        payload: {
          data: Buffer.from('re_secret_manager_key_123'),
        },
      },
    ]);

    const mockSend = vi.fn().mockResolvedValue({
      data: { id: 'resend_email_999' },
      error: null,
    });

    const adapter = new ResendTicketEmailAdapter(
      { accessSecretVersion: mockAccessSecretVersion } as unknown as SecretManagerServiceClient,
      (apiKey: string) => {
        expect(apiKey).toBe('re_secret_manager_key_123');
        return {
          emails: { send: mockSend },
        };
      }
    );

    const result = await adapter.sendEventTicketEmail(sampleTicket, sampleEvent);

    expect(result.sent).toBe(true);
    expect(result.messageId).toBe('resend_email_999');
    expect(mockAccessSecretVersion).toHaveBeenCalledWith({
      name: expect.stringMatching(/projects\/.*\/secrets\/resend-api-key\/versions\/latest/),
    });
    expect(mockSend).toHaveBeenCalledTimes(1);

    const sentPayload = mockSend.mock.calls[0][0];
    expect(sentPayload.from).toBe('Peasants Running Club <events@peasants-running-kit.store>');
    expect(sentPayload.to).toEqual(['runner@example.com']);
    expect(sentPayload.subject).toContain('PRRC-EVT-2026-0001');
    expect(sentPayload.html).toContain('123e4567-e89b-12d3-a456-426614174000');
    expect(sentPayload.html).toContain('The Brentwood Tap, CM14');
    expect(sentPayload.attachments).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          filename: 'ticket-PRRC-EVT-2026-0001.png',
          contentId: 'ticket-qr',
        }),
      ])
    );

    delete process.env.FORCE_GCP_SECRET_MANAGER;
  });

  it('uses eventsqa@peasants-running-kit.store as the sender when running in QA and embeds custom logoUrl when provided', async () => {
    process.env.ENVIRONMENT = 'qa';
    process.env.FORCE_GCP_SECRET_MANAGER = 'true';

    const mockAccessSecretVersion = vi.fn().mockResolvedValue([
      {
        payload: {
          data: Buffer.from('re_qa_key_456'),
        },
      },
    ]);

    const mockSend = vi.fn().mockResolvedValue({
      data: { id: 'resend_qa_email_1' },
      error: null,
    });

    const adapter = new ResendTicketEmailAdapter(
      { accessSecretVersion: mockAccessSecretVersion } as unknown as SecretManagerServiceClient,
      () => ({
        emails: { send: mockSend },
      })
    );

    const customLogoEvent: ClubEvent = {
      ...sampleEvent,
      logoUrl: 'https://storage.googleapis.com/peasants-running-kit/custom-event-logo.png',
    };

    const result = await adapter.sendEventTicketEmail(sampleTicket, customLogoEvent);

    expect(result.sent).toBe(true);
    const sentPayload = mockSend.mock.calls[0][0];
    expect(sentPayload.from).toBe(
      'Peasants Running Club <eventsqa@peasants-running-kit.store>'
    );
    expect(sentPayload.html).toContain(
      'https://storage.googleapis.com/peasants-running-kit/custom-event-logo.png'
    );

    delete process.env.ENVIRONMENT;
    delete process.env.FORCE_GCP_SECRET_MANAGER;
  });

  it('reports EMAIL_DELIVERY_FAILURE via ErrorAlertOutboundPort and rethrows when Resend fails to send ticket email', async () => {
    process.env.RESEND_API_KEY = 're_test_key_123';
    process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8085';

    const mockSend = vi.fn().mockResolvedValue({
      data: null,
      error: { message: 'Domain not verified' },
    });

    const mockErrorAlertPort = {
      reportError: vi.fn().mockResolvedValue({ logged: true, emailSent: true }),
    };

    const adapter = new ResendTicketEmailAdapter(
      undefined,
      () => ({
        emails: { send: mockSend },
      }),
      mockErrorAlertPort
    );

    await expect(adapter.sendEventTicketEmail(sampleTicket, sampleEvent)).rejects.toThrow(
      'Resend failed to send ticket email: Domain not verified'
    );

    expect(mockErrorAlertPort.reportError).toHaveBeenCalledTimes(1);
    expect(mockErrorAlertPort.reportError).toHaveBeenCalledWith(
      expect.objectContaining({
        category: 'EMAIL_DELIVERY_FAILURE',
        operation: 'ResendTicketEmailAdapter.sendEventTicketEmail',
        errorMessage: 'Resend failed to send ticket email: Domain not verified',
        metadata: expect.objectContaining({
          ticketId: 'PRRC-EVT-2026-0001',
          eventId: 'evt_xmas_2026',
        }),
      })
    );
  });

  const makeRecipients = (count: number) =>
    Array.from({ length: count }, (_, idx) => ({
      email: `runner${idx + 1}@example.com`,
      attendeeNames: [`Runner ${idx + 1}`],
      ticketCount: 1,
    }));

  it('sends individual 1-to-1 emails via resend.batch.send in chunks of 100 with no BCC and personalised {{name}}', async () => {
    process.env.RESEND_API_KEY = 're_test_batch_key';
    process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8085';

    const mockEmailsSend = vi.fn();
    const mockBatchSend = vi.fn().mockImplementation(async (payloads: unknown[]) => ({
      data: {
        data: payloads.map((_p, idx) => ({ id: `msg_${mockBatchSend.mock.calls.length}_${idx}` })),
        errors: [],
      },
      error: null,
    }));

    const adapter = new ResendTicketEmailAdapter(undefined, () => ({
      emails: { send: mockEmailsSend },
      batch: { send: mockBatchSend },
    }));

    const recipients = makeRecipients(105);
    recipients[0] = {
      email: 'alice@example.com',
      attendeeNames: ['Alice Runner', 'Bob Guest'],
      ticketCount: 2,
    };

    const result = await adapter.sendEventBroadcastEmail({
      event: sampleEvent,
      fromAddress: sampleEvent.fromEmail,
      replyTo: 'organiser@peasants.store',
      subject: 'Christmas Party Update for {{name}}',
      markdownBody: 'Hi {{name}}, doors open at **7:30pm**!',
      includeEventDetails: true,
      recipients,
    });

    expect(result.status).toBe('sent');
    expect(result.sentCount).toBe(105);
    expect(result.failedCount).toBe(0);
    expect(result.batchCount).toBe(2);
    expect(result.totalBatches).toBe(2);
    expect(result.messageIds).toHaveLength(105);

    expect(mockEmailsSend).not.toHaveBeenCalled();
    expect(mockBatchSend).toHaveBeenCalledTimes(2);
    expect(mockBatchSend.mock.calls[0][0]).toHaveLength(100);
    expect(mockBatchSend.mock.calls[0][1]).toEqual({ batchValidation: 'permissive' });
    expect(mockBatchSend.mock.calls[1][0]).toHaveLength(5);

    const firstPayload = mockBatchSend.mock.calls[0][0][0];
    expect(firstPayload.from).toBe(sampleEvent.fromEmail);
    expect(firstPayload.to).toEqual(['alice@example.com']);
    expect(firstPayload.bcc).toBeUndefined();
    expect(firstPayload.cc).toBeUndefined();
    expect(firstPayload.attachments).toBeUndefined();
    expect(firstPayload.replyTo).toBe('organiser@peasants.store');
    expect(firstPayload.subject).toBe('Christmas Party Update for Alice Runner & Bob Guest');
    expect(firstPayload.html).toContain('Hi Alice Runner &amp; Bob Guest, doors open at');
    expect(firstPayload.html).toContain('https://peasants-running-kit.store/logo.png');
    expect(firstPayload.html).not.toContain('cid:club-logo');

    const secondPayload = mockBatchSend.mock.calls[0][0][1];
    expect(secondPayload.to).toEqual(['runner2@example.com']);
    expect(secondPayload.subject).toBe('Christmas Party Update for Runner 2');
  });

  it('reuses a single static HTML body when no {{name}} placeholder is present', async () => {
    process.env.RESEND_API_KEY = 're_test_batch_key';
    process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8085';

    const mockBatchSend = vi.fn().mockResolvedValue({
      data: { data: [{ id: 'a' }, { id: 'b' }], errors: [] },
      error: null,
    });

    const adapter = new ResendTicketEmailAdapter(undefined, () => ({
      emails: { send: vi.fn() },
      batch: { send: mockBatchSend },
    }));

    await adapter.sendEventBroadcastEmail({
      event: sampleEvent,
      fromAddress: sampleEvent.fromEmail,
      subject: 'Static Update',
      markdownBody: 'Same message for all',
      includeEventDetails: false,
      recipients: makeRecipients(2),
    });

    const [p1, p2] = mockBatchSend.mock.calls[0][0];
    expect(p1.to).toEqual(['runner1@example.com']);
    expect(p2.to).toEqual(['runner2@example.com']);
    expect(p1.html).toBe(p2.html);
    expect(p1.replyTo).toBeUndefined();
  });

  it('returns partially_sent with failedRecipients when Resend rejects individual emails, reporting alerts without PII', async () => {
    process.env.RESEND_API_KEY = 're_test_batch_key';
    process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8085';

    const mockBatchSend = vi.fn().mockResolvedValue({
      data: {
        data: [{ id: 'ok_1' }, { id: 'ok_3' }],
        errors: [{ index: 1, message: 'Invalid `to` field' }],
      },
      error: null,
    });

    const mockErrorAlertPort = {
      reportError: vi.fn().mockResolvedValue({ logged: true, emailSent: false }),
    };

    const adapter = new ResendTicketEmailAdapter(
      undefined,
      () => ({ emails: { send: vi.fn() }, batch: { send: mockBatchSend } }),
      mockErrorAlertPort
    );

    const result = await adapter.sendEventBroadcastEmail({
      event: sampleEvent,
      fromAddress: sampleEvent.fromEmail,
      subject: 'Partial Test',
      markdownBody: 'Hello runners',
      includeEventDetails: false,
      recipients: makeRecipients(3),
    });

    expect(result.status).toBe('partially_sent');
    expect(result.sentCount).toBe(2);
    expect(result.failedCount).toBe(1);
    expect(result.messageIds).toEqual(['ok_1', 'ok_3']);
    expect(result.failedRecipients).toEqual([
      { email: 'runner2@example.com', reason: 'Invalid `to` field' },
    ]);
    expect(result.failureReason).toContain('1 of 3 individual email(s) failed');

    expect(mockErrorAlertPort.reportError).toHaveBeenCalledTimes(1);
    const reportedArg = mockErrorAlertPort.reportError.mock.calls[0][0];
    expect(reportedArg.category).toBe('EMAIL_DELIVERY_FAILURE');
    expect(JSON.stringify(reportedArg)).not.toContain('@example.com');
  });

  it('marks a whole batch as failed when Resend returns a batch-level error but still reports earlier successes', async () => {
    process.env.RESEND_API_KEY = 're_test_batch_key';
    process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8085';

    const mockBatchSend = vi
      .fn()
      .mockResolvedValueOnce({
        data: { data: Array.from({ length: 100 }, (_, i) => ({ id: `ok_${i}` })), errors: [] },
        error: null,
      })
      .mockResolvedValueOnce({ data: null, error: { message: 'Rate limit exceeded' } });

    const adapter = new ResendTicketEmailAdapter(undefined, () => ({
      emails: { send: vi.fn() },
      batch: { send: mockBatchSend },
    }));

    const result = await adapter.sendEventBroadcastEmail({
      event: sampleEvent,
      fromAddress: sampleEvent.fromEmail,
      subject: 'Two Batches',
      markdownBody: 'Hello',
      includeEventDetails: false,
      recipients: makeRecipients(103),
    });

    expect(result.status).toBe('partially_sent');
    expect(result.sentCount).toBe(100);
    expect(result.failedCount).toBe(3);
    expect(result.batchCount).toBe(1);
    expect(result.failedRecipients?.map((r) => r.email)).toEqual([
      'runner101@example.com',
      'runner102@example.com',
      'runner103@example.com',
    ]);
    expect(result.failedRecipients?.[0].reason).toContain('Rate limit exceeded');
  });

  it('throws and alerts when every individual email fails', async () => {
    process.env.RESEND_API_KEY = 're_test_batch_key';
    process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8085';

    const mockErrorAlertPort = {
      reportError: vi.fn().mockResolvedValue({ logged: true, emailSent: false }),
    };

    const allRejectedAdapter = new ResendTicketEmailAdapter(
      undefined,
      () => ({
        emails: { send: vi.fn() },
        batch: {
          send: vi.fn().mockResolvedValue({
            data: { data: [], errors: [{ index: 0, message: 'Domain not verified' }] },
            error: null,
          }),
        },
      }),
      mockErrorAlertPort
    );

    await expect(
      allRejectedAdapter.sendEventBroadcastEmail({
        event: sampleEvent,
        fromAddress: sampleEvent.fromEmail,
        subject: 'All Fail',
        markdownBody: 'Hello',
        includeEventDetails: false,
        recipients: makeRecipients(1),
      })
    ).rejects.toThrow('Resend failed to send event emails: Domain not verified');
    expect(mockErrorAlertPort.reportError).toHaveBeenCalledTimes(1);

    const batchErrorAdapter = new ResendTicketEmailAdapter(
      undefined,
      () => ({
        emails: { send: vi.fn() },
        batch: {
          send: vi.fn().mockResolvedValue({ data: null, error: { message: 'Invalid API key' } }),
        },
      }),
      mockErrorAlertPort
    );

    await expect(
      batchErrorAdapter.sendEventBroadcastEmail({
        event: sampleEvent,
        fromAddress: sampleEvent.fromEmail,
        subject: 'Batch Error',
        markdownBody: 'Hello',
        includeEventDetails: false,
        recipients: makeRecipients(2),
      })
    ).rejects.toThrow('Resend failed to send event email batch: Invalid API key');
    expect(mockErrorAlertPort.reportError).toHaveBeenCalledTimes(2);
  });

  it('throws when the Resend client lacks batch.send support', async () => {
    process.env.RESEND_API_KEY = 're_test_batch_key';
    process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8085';

    const adapter = new ResendTicketEmailAdapter(undefined, () => ({
      emails: { send: vi.fn() },
    }));

    await expect(
      adapter.sendEventBroadcastEmail({
        event: sampleEvent,
        fromAddress: sampleEvent.fromEmail,
        subject: 'No Batch',
        markdownBody: 'Hello',
        includeEventDetails: false,
        recipients: makeRecipients(1),
      })
    ).rejects.toThrow('Resend client does not support batch.send.');
  });

  it('simulates individual email sending when no Resend API key is configured', async () => {
    delete process.env.RESEND_API_KEY;
    process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8085';

    const adapter = new ResendTicketEmailAdapter();
    const result = await adapter.sendEventBroadcastEmail({
      event: sampleEvent,
      fromAddress: sampleEvent.fromEmail,
      subject: 'Local Dev Preview',
      markdownBody: 'Simulated send',
      includeEventDetails: true,
      recipients: makeRecipients(2),
    });

    expect(result.status).toBe('sent');
    expect(result.sentCount).toBe(2);
    expect(result.failedCount).toBe(0);
    expect(result.messageIds).toEqual([
      'simulated_individual_evt_xmas_2026_1',
      'simulated_individual_evt_xmas_2026_2',
    ]);
  });
});
