import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Request, Response } from 'express';
import { EventsController } from './EventsController';

describe('EventsController', () => {
  let controller: EventsController;
  let mockListEventsUseCase: { execute: ReturnType<typeof vi.fn> };
  let mockGetEventByIdUseCase: { execute: ReturnType<typeof vi.fn> };
  let mockCreateEventUseCase: { execute: ReturnType<typeof vi.fn> };
  let mockUpdateEventUseCase: { execute: ReturnType<typeof vi.fn> };
  let mockDeleteEventUseCase: { execute: ReturnType<typeof vi.fn> };
  let mockPurchaseTicketUseCase: { execute: ReturnType<typeof vi.fn> };
  let mockUpdateTicketStatusUseCase: { execute: ReturnType<typeof vi.fn>; resendTicketEmail: ReturnType<typeof vi.fn> };
  let mockVerifyQrUseCase: { execute: ReturnType<typeof vi.fn> };
  let mockTicketRepo: { listTicketsByEvent: ReturnType<typeof vi.fn> };
  let mockRes: Partial<Response>;

  beforeEach(() => {
    mockListEventsUseCase = { execute: vi.fn() };
    mockGetEventByIdUseCase = { execute: vi.fn() };
    mockCreateEventUseCase = { execute: vi.fn() };
    mockUpdateEventUseCase = { execute: vi.fn() };
    mockDeleteEventUseCase = { execute: vi.fn() };
    mockPurchaseTicketUseCase = { execute: vi.fn() };
    mockUpdateTicketStatusUseCase = { execute: vi.fn(), resendTicketEmail: vi.fn() };
    mockVerifyQrUseCase = { execute: vi.fn() };
    mockTicketRepo = { listTicketsByEvent: vi.fn() };

    controller = new EventsController(
      mockListEventsUseCase as unknown as ConstructorParameters<typeof EventsController>[0],
      mockGetEventByIdUseCase as unknown as ConstructorParameters<typeof EventsController>[1],
      mockCreateEventUseCase as unknown as ConstructorParameters<typeof EventsController>[2],
      mockUpdateEventUseCase as unknown as ConstructorParameters<typeof EventsController>[3],
      mockDeleteEventUseCase as unknown as ConstructorParameters<typeof EventsController>[4],
      mockPurchaseTicketUseCase as unknown as ConstructorParameters<typeof EventsController>[5],
      mockUpdateTicketStatusUseCase as unknown as ConstructorParameters<typeof EventsController>[6],
      mockVerifyQrUseCase as unknown as ConstructorParameters<typeof EventsController>[7],
      mockTicketRepo as unknown as ConstructorParameters<typeof EventsController>[8]
    );

    mockRes = {
      json: vi.fn().mockReturnThis(),
      status: vi.fn().mockReturnThis(),
    };
  });

  it('listEvents returns event list', async () => {
    mockListEventsUseCase.execute.mockResolvedValueOnce([{ id: 'evt_1' }]);
    const req = { query: { includePast: 'true' } } as unknown as Request;

    await controller.listEvents(req, mockRes as Response);
    expect(mockListEventsUseCase.execute).toHaveBeenCalledWith({ includePast: true });
    expect(mockRes.json).toHaveBeenCalledWith([{ id: 'evt_1' }]);
  });

  it('listEvents handles errors with status 500', async () => {
    mockListEventsUseCase.execute.mockRejectedValueOnce(new Error('fail'));
    const req = { query: {} } as unknown as Request;

    await controller.listEvents(req, mockRes as Response);
    expect(mockRes.status).toHaveBeenCalledWith(500);
    expect(mockRes.json).toHaveBeenCalledWith({ error: 'fail' });
  });

  it('getEventById returns event or 404 if not found', async () => {
    mockGetEventByIdUseCase.execute.mockResolvedValueOnce({ id: 'evt_1' });
    const req = { params: { id: 'evt_1' } } as unknown as Request;

    await controller.getEventById(req, mockRes as Response);
    expect(mockRes.json).toHaveBeenCalledWith({ id: 'evt_1' });

    mockGetEventByIdUseCase.execute.mockResolvedValueOnce(null);
    await controller.getEventById(req, mockRes as Response);
    expect(mockRes.status).toHaveBeenCalledWith(404);
  });

  it('createEvent creates event with status 201', async () => {
    mockCreateEventUseCase.execute.mockResolvedValueOnce({ id: 'evt_new' });
    const req = { body: { title: 'Party' } } as unknown as Request;

    await controller.createEvent(req, mockRes as Response);
    expect(mockRes.status).toHaveBeenCalledWith(201);
    expect(mockRes.json).toHaveBeenCalledWith({ id: 'evt_new' });
  });

  it('purchaseTicket redacts ticketUuid when status is pending_payment and preserves it when payment_successful', async () => {
    mockPurchaseTicketUseCase.execute.mockResolvedValueOnce({
      id: 'PRRC-EVT-2026-0001',
      status: 'pending_payment',
      ticketUuid: 'secret-qr-uuid',
    });
    await controller.purchaseTicket(
      { params: { id: 'evt_1' }, body: { userName: 'Runner', userEmail: 'r@test.com' } } as unknown as Request,
      mockRes as Response
    );
    expect(mockRes.status).toHaveBeenCalledWith(201);
    expect(mockRes.json).toHaveBeenCalledWith({
      id: 'PRRC-EVT-2026-0001',
      status: 'pending_payment',
      ticketUuid: '',
    });

    mockPurchaseTicketUseCase.execute.mockResolvedValueOnce({
      id: 'PRRC-EVT-2026-0002',
      status: 'payment_successful',
      ticketUuid: 'free-event-qr-uuid',
    });
    await controller.purchaseTicket(
      { params: { id: 'evt_free' }, body: { userName: 'Runner', userEmail: 'r@test.com' } } as unknown as Request,
      mockRes as Response
    );
    expect(mockRes.json).toHaveBeenCalledWith({
      id: 'PRRC-EVT-2026-0002',
      status: 'payment_successful',
      ticketUuid: 'free-event-qr-uuid',
    });
  });

  it('updateEvent and deleteEvent handle requests and errors', async () => {
    mockUpdateEventUseCase.execute.mockResolvedValueOnce({ id: 'evt_1', title: 'Updated' });
    const updateReq = { params: { id: 'evt_1' }, body: { title: 'Updated' } } as unknown as Request;

    await controller.updateEvent(updateReq, mockRes as Response);
    expect(mockRes.json).toHaveBeenCalledWith({ id: 'evt_1', title: 'Updated' });

    mockDeleteEventUseCase.execute.mockResolvedValueOnce(undefined);
    const deleteReq = { params: { id: 'evt_1' } } as unknown as Request;
    await controller.deleteEvent(deleteReq, mockRes as Response);
    expect(mockRes.json).toHaveBeenCalledWith({ deleted: true });
  });

  it('createEvent, updateEvent, and deleteEvent handle error responses with 400', async () => {
    mockCreateEventUseCase.execute.mockRejectedValueOnce(new Error('Invalid title'));
    await controller.createEvent({ body: {} } as Request, mockRes as Response);
    expect(mockRes.status).toHaveBeenCalledWith(400);

    mockUpdateEventUseCase.execute.mockRejectedValueOnce(new Error('Not found'));
    await controller.updateEvent({ params: { id: 'evt_1' }, body: {} } as unknown as Request, mockRes as Response);
    expect(mockRes.status).toHaveBeenCalledWith(400);

    mockDeleteEventUseCase.execute.mockRejectedValueOnce(new Error('Cannot delete'));
    await controller.deleteEvent({ params: { id: 'evt_1' } } as unknown as Request, mockRes as Response);
    expect(mockRes.status).toHaveBeenCalledWith(400);
  });

  it('purchaseTicket, listTickets, updateStatus, resendEmail, and verifyQr handle error responses', async () => {
    mockPurchaseTicketUseCase.execute.mockRejectedValueOnce(new Error('Sold out'));
    await controller.purchaseTicket({ params: { id: 'evt_1' }, body: {} } as unknown as Request, mockRes as Response);
    expect(mockRes.status).toHaveBeenCalledWith(400);

    mockTicketRepo.listTicketsByEvent.mockRejectedValueOnce(new Error('DB error'));
    await controller.listEventTickets({ params: { id: 'evt_1' } } as unknown as Request, mockRes as Response);
    expect(mockRes.status).toHaveBeenCalledWith(500);

    mockUpdateTicketStatusUseCase.execute.mockRejectedValueOnce(new Error('Ticket missing'));
    await controller.updateTicketStatus({ params: { ticketId: 't_1' }, body: {} } as unknown as Request, mockRes as Response);
    expect(mockRes.status).toHaveBeenCalledWith(400);

    mockUpdateTicketStatusUseCase.resendTicketEmail.mockRejectedValueOnce(new Error('Email error'));
    await controller.resendTicketEmail({ params: { ticketId: 't_1' } } as unknown as Request, mockRes as Response);
    expect(mockRes.status).toHaveBeenCalledWith(400);

    mockVerifyQrUseCase.execute.mockRejectedValueOnce(new Error('QR Invalid'));
    await controller.verifyAndCheckInQr({ body: {} } as Request, mockRes as Response);
    expect(mockRes.status).toHaveBeenCalledWith(400);
  });

  it('alerts via ErrorAlertOutboundPort on unexpected ticket purchase, email, and admin failures, but skips business validation errors', async () => {
    const mockAlertPort = {
      reportError: vi.fn().mockResolvedValue({ logged: true, emailSent: true }),
    };

    const alertedController = new EventsController(
      mockListEventsUseCase as unknown as ConstructorParameters<typeof EventsController>[0],
      mockGetEventByIdUseCase as unknown as ConstructorParameters<typeof EventsController>[1],
      mockCreateEventUseCase as unknown as ConstructorParameters<typeof EventsController>[2],
      mockUpdateEventUseCase as unknown as ConstructorParameters<typeof EventsController>[3],
      mockDeleteEventUseCase as unknown as ConstructorParameters<typeof EventsController>[4],
      mockPurchaseTicketUseCase as unknown as ConstructorParameters<typeof EventsController>[5],
      mockUpdateTicketStatusUseCase as unknown as ConstructorParameters<typeof EventsController>[6],
      mockVerifyQrUseCase as unknown as ConstructorParameters<typeof EventsController>[7],
      mockTicketRepo as unknown as ConstructorParameters<typeof EventsController>[8],
      mockAlertPort
    );

    // 1. Sold out (business validation) -> should NOT alert
    mockPurchaseTicketUseCase.execute.mockRejectedValueOnce(
      new Error('Sorry, this event is sold out!')
    );
    await alertedController.purchaseTicket(
      { params: { id: 'evt_1' }, body: { userName: 'Jane', userEmail: 'jane@example.com' } } as unknown as Request,
      mockRes as Response
    );
    expect(mockAlertPort.reportError).not.toHaveBeenCalled();

    // 2. Database error during ticket purchase -> SHOULD alert with TICKET_FAILURE
    mockPurchaseTicketUseCase.execute.mockRejectedValueOnce(
      new Error('Failed to reserve ticket in database: Transaction aborted')
    );
    await alertedController.purchaseTicket(
      { params: { id: 'evt_1' }, body: { userName: 'Jane', userEmail: 'jane@example.com' } } as unknown as Request,
      mockRes as Response
    );
    expect(mockAlertPort.reportError).toHaveBeenCalledWith(
      expect.objectContaining({
        category: 'TICKET_FAILURE',
        operation: 'POST /api/events/:id/tickets',
        httpStatus: 500,
      })
    );

    // 3. Resend ticket email failure -> SHOULD alert with EMAIL_DELIVERY_FAILURE
    mockUpdateTicketStatusUseCase.resendTicketEmail.mockRejectedValueOnce(
      new Error('Resend failed to send ticket email')
    );
    await alertedController.resendTicketEmail(
      { params: { ticketId: 'PRRC-EVT-2026-0001' } } as unknown as Request,
      mockRes as Response
    );
    expect(mockAlertPort.reportError).toHaveBeenCalledWith(
      expect.objectContaining({
        category: 'EMAIL_DELIVERY_FAILURE',
        operation: 'POST /api/event-tickets/:ticketId/resend-email',
      })
    );

    // 4. Database failure during ticket cancellation -> SHOULD return 500 and alert with ADMIN_ACTION_FAILURE
    vi.clearAllMocks();
    mockUpdateTicketStatusUseCase.execute.mockRejectedValueOnce(
      new Error('Failed to cancel event ticket in database: Firestore unavailable')
    );
    await alertedController.updateTicketStatus(
      {
        params: { ticketId: 'PRRC-EVT-2026-0026' },
        body: { status: 'cancelled', reason: 'Payment not received in good time' },
      } as unknown as Request,
      mockRes as Response
    );
    expect(mockRes.status).toHaveBeenCalledWith(500);
    expect(mockRes.json).toHaveBeenCalledWith({
      error: 'Failed to cancel event ticket in database: Firestore unavailable',
    });
    expect(mockAlertPort.reportError).toHaveBeenCalledWith(
      expect.objectContaining({
        category: 'ADMIN_ACTION_FAILURE',
        operation: 'PATCH /api/event-tickets/:ticketId/status',
        httpStatus: 500,
      })
    );
  });

  it('handles broadcast email recipients, history, preview, and send endpoints including 400/404/500 error handling', async () => {
    const mockAlertPort = {
      reportError: vi.fn().mockResolvedValue({ logged: true, emailSent: true }),
    };
    const mockListBroadcastRecipients = { execute: vi.fn() };
    const mockListBroadcastEmails = { execute: vi.fn() };
    const mockPreviewBroadcast = { execute: vi.fn() };
    const mockSendBroadcast = { execute: vi.fn() };

    const broadcastController = new EventsController(
      mockListEventsUseCase as unknown as ConstructorParameters<typeof EventsController>[0],
      mockGetEventByIdUseCase as unknown as ConstructorParameters<typeof EventsController>[1],
      mockCreateEventUseCase as unknown as ConstructorParameters<typeof EventsController>[2],
      mockUpdateEventUseCase as unknown as ConstructorParameters<typeof EventsController>[3],
      mockDeleteEventUseCase as unknown as ConstructorParameters<typeof EventsController>[4],
      mockPurchaseTicketUseCase as unknown as ConstructorParameters<typeof EventsController>[5],
      mockUpdateTicketStatusUseCase as unknown as ConstructorParameters<typeof EventsController>[6],
      mockVerifyQrUseCase as unknown as ConstructorParameters<typeof EventsController>[7],
      mockTicketRepo as unknown as ConstructorParameters<typeof EventsController>[8],
      mockAlertPort,
      mockListBroadcastRecipients as unknown as ConstructorParameters<typeof EventsController>[10],
      mockListBroadcastEmails as unknown as ConstructorParameters<typeof EventsController>[11],
      mockPreviewBroadcast as unknown as ConstructorParameters<typeof EventsController>[12],
      mockSendBroadcast as unknown as ConstructorParameters<typeof EventsController>[13]
    );

    // 1. listEventBroadcastRecipients
    mockListBroadcastRecipients.execute.mockResolvedValueOnce([
      { email: 'alice@example.com', attendeeNames: ['Alice'], ticketCount: 1 },
    ]);
    await broadcastController.listEventBroadcastRecipients(
      { params: { id: 'evt_1' } } as unknown as Request,
      mockRes as Response
    );
    expect(mockRes.json).toHaveBeenCalledWith([
      { email: 'alice@example.com', attendeeNames: ['Alice'], ticketCount: 1 },
    ]);

    mockListBroadcastRecipients.execute.mockRejectedValueOnce(
      new Error('Event not found.')
    );
    await broadcastController.listEventBroadcastRecipients(
      { params: { id: 'missing' } } as unknown as Request,
      mockRes as Response
    );
    expect(mockRes.status).toHaveBeenCalledWith(404);

    // 2. listEventBroadcastEmails
    mockListBroadcastEmails.execute.mockResolvedValueOnce([{ id: 'evmail_1' }]);
    await broadcastController.listEventBroadcastEmails(
      { params: { id: 'evt_1' } } as unknown as Request,
      mockRes as Response
    );
    expect(mockRes.json).toHaveBeenCalledWith([{ id: 'evmail_1' }]);

    // 3. previewEventBroadcastEmail happy path & 400 validation without alert
    mockPreviewBroadcast.execute.mockResolvedValueOnce({
      eventId: 'evt_1',
      subject: 'Hello',
      html: '<html>preview</html>',
    });
    await broadcastController.previewEventBroadcastEmail(
      {
        params: { id: 'evt_1' },
        body: { subject: 'Hello', markdownBody: '**Hi**' },
      } as unknown as Request,
      mockRes as Response
    );
    expect(mockRes.json).toHaveBeenCalledWith(
      expect.objectContaining({ html: '<html>preview</html>' })
    );

    mockPreviewBroadcast.execute.mockRejectedValueOnce(
      new Error('Please enter an email subject.')
    );
    await broadcastController.previewEventBroadcastEmail(
      { params: { id: 'evt_1' }, body: {} } as unknown as Request,
      mockRes as Response
    );
    expect(mockRes.status).toHaveBeenCalledWith(400);
    expect(mockAlertPort.reportError).not.toHaveBeenCalled();

    // 4. sendEventBroadcastEmail happy path (201), validation error (400), and Resend error (500 + alert)
    mockSendBroadcast.execute.mockResolvedValueOnce({
      record: { id: 'evmail_1', recipientCount: 2 },
      delivery: { sentCount: 2, status: 'sent' },
    });
    await broadcastController.sendEventBroadcastEmail(
      {
        params: { id: 'evt_1' },
        body: {
          subject: 'Hello',
          markdownBody: '**Hi**',
          recipientEmails: ['a@example.com', 'b@example.com'],
        },
      } as unknown as Request,
      mockRes as Response
    );
    expect(mockRes.status).toHaveBeenCalledWith(201);

    mockSendBroadcast.execute.mockRejectedValueOnce(
      new Error(
        'One or more selected recipients do not hold a confirmed ticket for this event.'
      )
    );
    await broadcastController.sendEventBroadcastEmail(
      {
        params: { id: 'evt_1' },
        body: { recipientEmails: ['stranger@example.com'] },
      } as unknown as Request,
      mockRes as Response
    );
    expect(mockRes.status).toHaveBeenCalledWith(400);
    expect(mockAlertPort.reportError).not.toHaveBeenCalled();

    mockSendBroadcast.execute.mockRejectedValueOnce(
      new Error('Resend failed to send event broadcast email: Upstream timeout')
    );
    await broadcastController.sendEventBroadcastEmail(
      {
        params: { id: 'evt_1' },
        body: { recipientEmails: ['a@example.com'] },
      } as unknown as Request,
      mockRes as Response
    );
    expect(mockRes.status).toHaveBeenCalledWith(500);
    expect(mockAlertPort.reportError).toHaveBeenCalledWith(
      expect.objectContaining({
        category: 'EMAIL_DELIVERY_FAILURE',
        operation: 'POST /api/events/:id/emails/send',
      })
    );
  });
});
