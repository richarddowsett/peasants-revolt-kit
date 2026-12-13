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

  it('sends bulk broadcast emails via BCC in chunks of 49 with event fromAddress in To', async () => {
    process.env.RESEND_API_KEY = 're_test_bulk_key';
    process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8085';

    let callCounter = 0;
    const mockSend = vi.fn().mockImplementation(async () => {
      callCounter += 1;
      return {
        data: { id: `resend_bulk_${callCounter}` },
        error: null,
      };
    });

    const adapter = new ResendTicketEmailAdapter(undefined, () => ({
      emails: { send: mockSend },
    }));

    const sixtyRecipients = Array.from(
      { length: 60 },
      (_, idx) => `runner${idx + 1}@example.com`
    );

    const result = await adapter.sendEventBroadcastEmail({
      event: sampleEvent,
      fromAddress: sampleEvent.fromEmail,
      replyTo: 'organiser@peasants.store',
      subject: 'Christmas Party Update',
      markdownBody: 'Doors open at **7:30pm**!',
      includeEventDetails: true,
      bccRecipients: sixtyRecipients,
    });

    expect(result).toEqual({
      sentCount: 60,
      batchCount: 2,
      totalBatches: 2,
      messageIds: ['resend_bulk_1', 'resend_bulk_2'],
      status: 'sent',
    });

    expect(mockSend).toHaveBeenCalledTimes(2);

    const firstCallPayload = mockSend.mock.calls[0][0];
    expect(firstCallPayload.from).toBe(sampleEvent.fromEmail);
    expect(firstCallPayload.to).toEqual([sampleEvent.fromEmail]);
    expect(firstCallPayload.replyTo).toBe('organiser@peasants.store');
    expect(firstCallPayload.bcc).toHaveLength(49);
    expect(firstCallPayload.html).toContain('Peasants Revolt Running Club');
    expect(firstCallPayload.html).toContain('7:30pm');

    const secondCallPayload = mockSend.mock.calls[1][0];
    expect(secondCallPayload.to).toEqual([sampleEvent.fromEmail]);
    expect(secondCallPayload.bcc).toHaveLength(11);
  });

  it('returns partially_sent and reports EMAIL_DELIVERY_FAILURE without PII if a second BCC batch fails', async () => {
    process.env.RESEND_API_KEY = 're_test_bulk_key';
    process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8085';

    const mockSend = vi
      .fn()
      .mockResolvedValueOnce({ data: { id: 'batch_1_ok' }, error: null })
      .mockResolvedValueOnce({
        data: null,
        error: { message: 'Rate limit exceeded' },
      });

    const mockErrorAlertPort = {
      reportError: vi.fn().mockResolvedValue({ logged: true, emailSent: false }),
    };

    const adapter = new ResendTicketEmailAdapter(
      undefined,
      () => ({ emails: { send: mockSend } }),
      mockErrorAlertPort
    );

    const fiftyTwoRecipients = Array.from(
      { length: 52 },
      (_, idx) => `runner${idx + 1}@example.com`
    );

    const result = await adapter.sendEventBroadcastEmail({
      event: sampleEvent,
      fromAddress: sampleEvent.fromEmail,
      subject: 'Batch Test',
      markdownBody: 'Hello runners',
      includeEventDetails: false,
      bccRecipients: fiftyTwoRecipients,
    });

    expect(result.status).toBe('partially_sent');
    expect(result.sentCount).toBe(49);
    expect(result.batchCount).toBe(1);
    expect(result.failureReason).toContain('Rate limit exceeded');

    expect(mockErrorAlertPort.reportError).toHaveBeenCalledTimes(1);
    const reportedArg = mockErrorAlertPort.reportError.mock.calls[0][0];
    expect(reportedArg.category).toBe('EMAIL_DELIVERY_FAILURE');
    expect(JSON.stringify(reportedArg.metadata)).not.toContain('@example.com');
  });

  it('simulates broadcast email sending when no Resend API key is configured', async () => {
    delete process.env.RESEND_API_KEY;
    process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8085';

    const adapter = new ResendTicketEmailAdapter();
    const result = await adapter.sendEventBroadcastEmail({
      event: sampleEvent,
      fromAddress: sampleEvent.fromEmail,
      subject: 'Local Dev Preview',
      markdownBody: 'Simulated send',
      includeEventDetails: true,
      bccRecipients: ['a@example.com', 'b@example.com'],
    });

    expect(result.status).toBe('sent');
    expect(result.sentCount).toBe(2);
    expect(result.messageIds).toEqual(['simulated_broadcast_evt_xmas_2026_1']);
  });
});
