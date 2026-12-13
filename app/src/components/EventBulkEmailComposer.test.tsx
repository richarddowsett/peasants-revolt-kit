import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import EventBulkEmailComposer from './EventBulkEmailComposer';
import * as api from '@/lib/api';

vi.mock('@/lib/api', () => ({
  fetchEvents: vi.fn(),
  fetchEventBroadcastRecipients: vi.fn(),
  fetchEventBroadcastEmails: vi.fn(),
  previewEventBroadcastEmail: vi.fn(),
  sendEventBroadcastEmail: vi.fn(),
}));

describe('EventBulkEmailComposer', () => {
  const sampleEventWithStats = {
    event: {
      id: 'evt_1',
      title: 'PRRC Christmas Party 2026',
      description: 'Festive celebration',
      startDate: '2026-12-19T19:30:00.000Z',
      saleStartAt: '2026-11-01T09:00:00.000Z',
      maxTickets: 50,
      ticketPrice: 25,
      address: 'The Brentwood Tap, CM14',
      logoUrl: '',
      fromEmail: 'Peasants Running Club <events@peasants-running-kit.store>',
      createdAt: '2026-10-01T00:00:00.000Z',
      updatedAt: '2026-10-01T00:00:00.000Z',
    },
    isSaleOpen: true,
    isSaleClosed: false,
    ticketsSold: 3,
    ticketsRemaining: 47,
    ticketsCheckedIn: 1,
  };

  const sampleRecipients = [
    {
      email: 'alice@example.com',
      attendeeNames: ['Alice Runner', 'Bob Partner'],
      ticketCount: 2,
    },
    {
      email: 'charlie@example.com',
      attendeeNames: ['Charlie Sprinter'],
      ticketCount: 1,
    },
  ];

  const sampleHistory = [
    {
      id: 'evmail_prev_1',
      eventId: 'evt_1',
      eventTitle: 'PRRC Christmas Party 2026',
      subject: 'Save the Date Reminder',
      markdownBody: 'Looking forward to seeing everyone!',
      includeEventDetails: true,
      fromEmail: 'Peasants Running Club <events@peasants-running-kit.store>',
      recipientCount: 12,
      batchCount: 1,
      status: 'sent' as const,
      messageIds: ['msg_prev_1'],
      sentAt: '2026-12-01T18:00:00.000Z',
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.fetchEvents).mockResolvedValue([sampleEventWithStats]);
    vi.mocked(api.fetchEventBroadcastRecipients).mockResolvedValue(sampleRecipients);
    vi.mocked(api.fetchEventBroadcastEmails).mockResolvedValue(sampleHistory);
  });

  it('walks through Compose (with Markdown toolbar) -> Branded HTML Preview -> Recipient deselection -> Native Dialog Confirmation -> BCC Send & History update', async () => {
    vi.mocked(api.previewEventBroadcastEmail).mockResolvedValue({
      eventId: 'evt_1',
      eventTitle: 'PRRC Christmas Party 2026',
      fromAddress: 'Peasants Running Club <events@peasants-running-kit.store>',
      toAddress: 'Peasants Running Club <events@peasants-running-kit.store>',
      replyTo: 'social@peasants.store',
      subject: 'Final Party Details',
      includeEventDetails: true,
      html: '<!DOCTYPE html><html><body><h1>PRRC Christmas Party 2026</h1><p>Arrive early</p></body></html>',
    });

    const newHistoryRecord = {
      id: 'evmail_new_2',
      eventId: 'evt_1',
      eventTitle: 'PRRC Christmas Party 2026',
      subject: 'Final Party Details',
      markdownBody: '## Arrival\n**Please arrive at 7:15pm**',
      includeEventDetails: true,
      fromEmail: 'Peasants Running Club <events@peasants-running-kit.store>',
      replyTo: 'social@peasants.store',
      recipientCount: 1,
      batchCount: 1,
      status: 'sent' as const,
      messageIds: ['msg_new_2'],
      sentAt: '2026-12-13T16:30:00.000Z',
    };

    vi.mocked(api.sendEventBroadcastEmail).mockResolvedValue({
      record: newHistoryRecord,
      delivery: {
        sentCount: 1,
        batchCount: 1,
        totalBatches: 1,
        messageIds: ['msg_new_2'],
        status: 'sent',
      },
    });

    render(<EventBulkEmailComposer initialEventId="evt_1" />);

    await waitFor(() => {
      expect(screen.getByTestId('bulk-email-compose-step')).toBeInTheDocument();
      expect(
        screen.getAllByText('2 confirmed ticket holders').length
      ).toBeGreaterThan(0);
    });

    // Sent history section displays existing read-only history item
    expect(
      screen.getByTestId('sent-email-history-item-evmail_prev_1')
    ).toHaveTextContent('Save the Date Reminder');

    // Fill Step 1: Subject, Reply-To, and Markdown toolbar buttons
    fireEvent.change(screen.getByTestId('bulk-email-subject-input'), {
      target: { value: 'Final Party Details' },
    });
    fireEvent.change(screen.getByTestId('bulk-email-reply-to-input'), {
      target: { value: 'social@peasants.store' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Insert Heading' }));
    fireEvent.click(screen.getByRole('button', { name: 'Insert Bold' }));
    fireEvent.click(screen.getByRole('button', { name: 'Insert Italic' }));
    fireEvent.click(screen.getByRole('button', { name: 'Insert Bullet List' }));
    fireEvent.click(screen.getByRole('button', { name: 'Insert Link' }));

    fireEvent.change(screen.getByTestId('bulk-email-body-textarea'), {
      target: { value: '## Arrival\n**Please arrive at 7:15pm**' },
    });

    // Submit Step 1 -> Step 2 (Preview)
    fireEvent.submit(screen.getByTestId('bulk-email-compose-step'));

    await waitFor(() => {
      expect(api.previewEventBroadcastEmail).toHaveBeenCalledWith('evt_1', {
        subject: 'Final Party Details',
        markdownBody: '## Arrival\n**Please arrive at 7:15pm**',
        includeEventDetails: true,
        replyTo: 'social@peasants.store',
      });
      expect(screen.getByTestId('bulk-email-preview-step')).toBeInTheDocument();
    });

    // Verify sandboxed iframe preview & BCC header badge
    const iframe = screen.getByTestId('bulk-email-preview-iframe');
    expect(iframe).toHaveAttribute('sandbox', '');
    expect(iframe).toHaveAttribute(
      'srcdoc',
      expect.stringContaining('PRRC Christmas Party 2026')
    );
    expect(screen.getByText('All Ticket Holders Hidden in BCC')).toBeInTheDocument();

    // Test Back to Edit preserves draft state
    fireEvent.click(screen.getByTestId('bulk-email-back-to-compose-btn'));
    expect(screen.getByTestId('bulk-email-subject-input')).toHaveValue(
      'Final Party Details'
    );
    fireEvent.submit(screen.getByTestId('bulk-email-compose-step'));
    await waitFor(() => {
      expect(screen.getByTestId('bulk-email-preview-step')).toBeInTheDocument();
    });

    // Advance Step 2 -> Step 3 (Recipients)
    fireEvent.click(screen.getByTestId('bulk-email-confirm-format-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('bulk-email-recipients-step')).toBeInTheDocument();
    });

    // Both confirmed deduplicated recipients are checked by default
    expect(screen.getByTestId('bulk-email-selected-count')).toHaveTextContent(
      '2 of 2 selected'
    );
    expect(screen.getByText('2 tickets')).toBeInTheDocument();

    // Test Deselect All & Select All
    fireEvent.click(screen.getByRole('button', { name: 'Deselect All' }));
    expect(screen.getByTestId('bulk-email-selected-count')).toHaveTextContent(
      '0 of 2 selected'
    );
    expect(screen.getByTestId('bulk-email-open-confirm-btn')).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Select All' }));
    expect(screen.getByTestId('bulk-email-selected-count')).toHaveTextContent(
      '2 of 2 selected'
    );

    // Filter via search box and deselect charlie@example.com
    fireEvent.change(screen.getByTestId('bulk-email-recipient-search'), {
      target: { value: 'charlie' },
    });
    expect(
      screen.queryByTestId('recipient-row-alice@example.com')
    ).not.toBeInTheDocument();

    const charlieCheckbox = screen
      .getByTestId('recipient-row-charlie@example.com')
      .querySelector('input[type="checkbox"]') as HTMLInputElement;
    expect(charlieCheckbox.checked).toBe(true);
    fireEvent.click(charlieCheckbox);

    expect(screen.getByTestId('bulk-email-selected-count')).toHaveTextContent(
      '1 of 2 selected'
    );

    // Clear search and click Send Email via BCC (1 Recipient)
    fireEvent.change(screen.getByTestId('bulk-email-recipient-search'), {
      target: { value: '' },
    });

    vi.mocked(api.fetchEventBroadcastEmails).mockResolvedValueOnce([
      newHistoryRecord,
      ...sampleHistory,
    ]);

    fireEvent.click(screen.getByTestId('bulk-email-open-confirm-btn'));
    fireEvent.click(screen.getByTestId('bulk-email-confirm-send-btn'));

    await waitFor(() => {
      expect(api.sendEventBroadcastEmail).toHaveBeenCalledWith('evt_1', {
        subject: 'Final Party Details',
        markdownBody: '## Arrival\n**Please arrive at 7:15pm**',
        includeEventDetails: true,
        replyTo: 'social@peasants.store',
        recipientEmails: ['alice@example.com'],
      });
      expect(screen.getByTestId('bulk-email-sent-step')).toBeInTheDocument();
    });

    expect(screen.getByText('Bulk Email Sent via BCC!')).toBeInTheDocument();
    expect(
      screen.getByTestId('sent-email-history-item-evmail_new_2')
    ).toBeInTheDocument();

    // Compose Another Email resets form back to Step 1
    fireEvent.click(screen.getByRole('button', { name: 'Compose Another Email' }));
    expect(screen.getByTestId('bulk-email-compose-step')).toBeInTheDocument();
    expect(screen.getByTestId('bulk-email-subject-input')).toHaveValue('');
  });

  it('displays API error banner when preview generation fails', async () => {
    vi.mocked(api.previewEventBroadcastEmail).mockRejectedValueOnce(
      new Error('Please enter a valid Reply-To email address.')
    );

    render(<EventBulkEmailComposer initialEventId="evt_1" />);

    await waitFor(() => {
      expect(screen.getByTestId('bulk-email-compose-step')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByTestId('bulk-email-subject-input'), {
      target: { value: 'Hello' },
    });
    fireEvent.change(screen.getByTestId('bulk-email-body-textarea'), {
      target: { value: 'Body text' },
    });

    fireEvent.submit(screen.getByTestId('bulk-email-compose-step'));

    await waitFor(() => {
      expect(screen.getByTestId('bulk-email-error')).toHaveTextContent(
        'Please enter a valid Reply-To email address.'
      );
    });
  });

  it('handles zero-recipient warning, event switching, and empty events state', async () => {
    const secondEvent = {
      ...sampleEventWithStats,
      event: {
        ...sampleEventWithStats.event,
        id: 'evt_2',
        title: 'PRRC New Year 5k',
      },
    };
    vi.mocked(api.fetchEvents).mockResolvedValueOnce([
      sampleEventWithStats,
      secondEvent,
    ]);
    vi.mocked(api.fetchEventBroadcastRecipients)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce(sampleRecipients);
    vi.mocked(api.fetchEventBroadcastEmails)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce(sampleHistory);

    render(<EventBulkEmailComposer initialEventId="evt_1" />);

    await waitFor(() => {
      expect(
        screen.getAllByText(/0 confirmed ticket holders/i).length
      ).toBeGreaterThan(0);
      expect(
        screen.getByText('No bulk emails have been sent for this event yet.')
      ).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Target Event/i), {
      target: { value: 'evt_2' },
    });

    await waitFor(() => {
      expect(api.fetchEventBroadcastRecipients).toHaveBeenCalledWith('evt_2');
      expect(
        screen.getAllByText('2 confirmed ticket holders').length
      ).toBeGreaterThan(0);
    });
  });

  it('renders empty state link when no club events exist', async () => {
    vi.mocked(api.fetchEvents).mockResolvedValueOnce([]);

    render(<EventBulkEmailComposer />);

    await waitFor(() => {
      expect(
        screen.getByText('No club events have been created yet.')
      ).toBeInTheDocument();
    });
  });
});
