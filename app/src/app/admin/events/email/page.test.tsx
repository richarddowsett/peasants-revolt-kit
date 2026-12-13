import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import AdminEventBulkEmailPage from './page';
import * as api from '@/lib/api';
import {
  ADMIN_AUTH_STORAGE_KEY,
  ADMIN_TOKEN_STORAGE_KEY,
  ApiError,
} from '@/lib/adminSession';

vi.mock('next/navigation', () => ({
  useSearchParams: () => ({
    get: vi.fn().mockReturnValue('evt_1'),
  }),
}));

vi.mock('@/lib/api', () => ({
  verifyAdminPassword: vi.fn(),
  fetchEvents: vi.fn().mockResolvedValue([
    {
      event: {
        id: 'evt_1',
        title: 'PRRC Christmas Party 2026',
        description: 'Party',
        startDate: '2026-12-19T19:30:00.000Z',
        saleStartAt: '2026-11-01T09:00:00.000Z',
        maxTickets: 50,
        ticketPrice: 25,
        address: 'Brentwood',
        logoUrl: '',
        fromEmail: 'Peasants Running Club <events@peasants-running-kit.store>',
        createdAt: '2026-10-01T00:00:00.000Z',
        updatedAt: '2026-10-01T00:00:00.000Z',
      },
      isSaleOpen: true,
      isSaleClosed: false,
      ticketsSold: 1,
      ticketsRemaining: 49,
      ticketsCheckedIn: 0,
    },
  ]),
  fetchEventBroadcastRecipients: vi.fn().mockResolvedValue([]),
  fetchEventBroadcastEmails: vi.fn().mockResolvedValue([]),
  previewEventBroadcastEmail: vi.fn(),
  sendEventBroadcastEmail: vi.fn(),
}));

describe('AdminEventBulkEmailPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
  });

  it('renders admin password prompt when not authenticated', () => {
    render(<AdminEventBulkEmailPage />);
    expect(screen.getByText('Event Bulk Email Login')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Enter admin password')).toBeInTheDocument();
  });

  it('shows error message on incorrect admin password and unlocks composer on valid password', async () => {
    vi.mocked(api.verifyAdminPassword)
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);

    render(<AdminEventBulkEmailPage />);

    fireEvent.change(screen.getByPlaceholderText('Enter admin password'), {
      target: { value: 'wrong' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: /unlock bulk email composer/i })
    );

    expect(await screen.findByText('Incorrect admin password.')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('Enter admin password'), {
      target: { value: 'correctpass' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: /unlock bulk email composer/i })
    );

    await waitFor(() => {
      expect(sessionStorage.getItem(ADMIN_AUTH_STORAGE_KEY)).toBe('true');
      expect(screen.getByTestId('bulk-email-compose-step')).toBeInTheDocument();
    });
  });

  it('logs out and returns to login screen when an admin API call returns 401', async () => {
    sessionStorage.setItem(ADMIN_AUTH_STORAGE_KEY, 'true');
    sessionStorage.setItem(ADMIN_TOKEN_STORAGE_KEY, 'expired.bearer.token');
    vi.mocked(api.fetchEventBroadcastRecipients).mockRejectedValueOnce(
      new ApiError('Unauthorized', 401)
    );

    render(<AdminEventBulkEmailPage />);

    await waitFor(() => {
      expect(screen.getByText('Event Bulk Email Login')).toBeInTheDocument();
      expect(
        screen.getByText('Your session has expired. Please log in again.')
      ).toBeInTheDocument();
    });
  });
});
