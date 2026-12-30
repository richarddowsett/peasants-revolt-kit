import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import SwapsAdminPanel from './SwapsAdminPanel';
import { AdminSwapsBoard } from '@/domain/models/KitSwap';

const mockFetchAdminSwaps = vi.fn();
const mockCompleteSwapMatch = vi.fn();
const mockDissolveSwapMatch = vi.fn();
const mockDeleteKitSwap = vi.fn();
const mockRecalculateSwapMatches = vi.fn();

vi.mock('@/lib/api', () => ({
  fetchAdminSwaps: (...args: unknown[]) => mockFetchAdminSwaps(...args),
  completeSwapMatch: (...args: unknown[]) => mockCompleteSwapMatch(...args),
  dissolveSwapMatch: (...args: unknown[]) => mockDissolveSwapMatch(...args),
  deleteKitSwap: (...args: unknown[]) => mockDeleteKitSwap(...args),
  recalculateSwapMatches: (...args: unknown[]) => mockRecalculateSwapMatches(...args),
}));

vi.mock('next/link', () => ({
  default: ({
    children,
    href,
    ...props
  }: { children: React.ReactNode; href: string } & Record<string, unknown>) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

const SAMPLE_BOARD: AdminSwapsBoard = {
  confirmedMatches: [
    {
      id: 'MATCH-1',
      productId: 'jacket-1',
      productName: 'PRRC Running Jacket',
      genderFit: 'men',
      cycleLength: 2,
      swapIds: ['SWP-A', 'SWP-B'],
      transfers: [
        { fromSwapId: 'SWP-A', fromMemberName: 'Joe', toSwapId: 'SWP-B', toMemberName: 'Pete', size: "Men's XL" },
        { fromSwapId: 'SWP-B', fromMemberName: 'Pete', toSwapId: 'SWP-A', toMemberName: 'Joe', size: "Men's L" },
      ],
      status: 'confirmed',
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
  ],
  openSwaps: [
    {
      id: 'SWP-OPEN',
      memberName: 'Sam',
      productId: 'jacket-1',
      productName: 'PRRC Running Jacket',
      genderFit: 'men',
      haveSize: "Men's M",
      wantSize: "Men's S",
      status: 'open',
      createdAt: '2026-12-01T11:00:00.000Z',
      updatedAt: '2026-12-01T11:00:00.000Z',
    },
  ],
  completedMatches: [
    {
      id: 'MATCH-DONE',
      productId: 'jacket-1',
      productName: 'PRRC Running Jacket',
      genderFit: 'women',
      cycleLength: 2,
      swapIds: ['SWP-D1', 'SWP-D2'],
      transfers: [
        { fromSwapId: 'SWP-D1', fromMemberName: 'Maya', toSwapId: 'SWP-D2', toMemberName: 'Zoe', size: "Women's S" },
        { fromSwapId: 'SWP-D2', fromMemberName: 'Zoe', toSwapId: 'SWP-D1', toMemberName: 'Maya', size: "Women's M" },
      ],
      status: 'completed',
      createdAt: '2026-11-28T10:00:00.000Z',
      updatedAt: '2026-11-29T10:00:00.000Z',
      completedAt: '2026-11-29T10:00:00.000Z',
    },
  ],
  completedSwaps: [],
};

describe('SwapsAdminPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetchAdminSwaps.mockResolvedValue(SAMPLE_BOARD);
    window.confirm = vi.fn().mockReturnValue(true);
  });

  it('renders counts, confirmed matches, open swaps, and completed history', async () => {
    render(<SwapsAdminPanel />);

    expect(await screen.findByTestId('admin-match-card-MATCH-1')).toBeInTheDocument();
    expect(screen.getByTestId('admin-confirmed-matches-count')).toHaveTextContent('1');
    expect(screen.getByTestId('admin-open-swaps-count')).toHaveTextContent('1');
    expect(screen.getByTestId('admin-completed-matches-count')).toHaveTextContent('1');
    expect(screen.getByTestId('admin-open-swap-SWP-OPEN')).toBeInTheDocument();
    expect(screen.getByTestId('admin-completed-match-MATCH-DONE')).toBeInTheDocument();
  });

  it('completes a confirmed match when Mark Completed is clicked', async () => {
    mockCompleteSwapMatch.mockResolvedValue({ match: { id: 'MATCH-1', status: 'completed' }, swaps: [] });

    render(<SwapsAdminPanel />);
    const completeBtn = await screen.findByTestId('admin-complete-match-MATCH-1');
    fireEvent.click(completeBtn);

    await waitFor(() => {
      expect(mockCompleteSwapMatch).toHaveBeenCalledWith('MATCH-1');
    });
    expect(await screen.findByTestId('admin-swaps-feedback')).toHaveTextContent(/marked swap match MATCH-1 as completed/i);
  });

  it('dissolves a confirmed match when Dissolve Match is confirmed', async () => {
    mockDissolveSwapMatch.mockResolvedValue({
      dissolvedMatchId: 'MATCH-1',
      reopenedSwaps: [{ id: 'SWP-A' }, { id: 'SWP-B' }],
    });

    render(<SwapsAdminPanel />);
    const dissolveBtn = await screen.findByTestId('admin-dissolve-match-MATCH-1');
    fireEvent.click(dissolveBtn);

    await waitFor(() => {
      expect(mockDissolveSwapMatch).toHaveBeenCalledWith('MATCH-1');
    });
    expect(await screen.findByTestId('admin-swaps-feedback')).toHaveTextContent(/dissolved match MATCH-1/i);
  });

  it('deletes an open swap listing when Delete is confirmed', async () => {
    mockDeleteKitSwap.mockResolvedValue({ deletedSwapId: 'SWP-OPEN', reopenedSwaps: [] });

    render(<SwapsAdminPanel />);
    const deleteBtn = await screen.findByTestId('admin-delete-swap-SWP-OPEN');
    fireEvent.click(deleteBtn);

    await waitFor(() => {
      expect(mockDeleteKitSwap).toHaveBeenCalledWith('SWP-OPEN');
    });
    expect(await screen.findByTestId('admin-swaps-feedback')).toHaveTextContent(/deleted Sam's swap request/i);
  });

  it('recalculates matches when Recalculate Matches button is confirmed', async () => {
    mockRecalculateSwapMatches.mockResolvedValue({
      openSwaps: [],
      confirmedMatches: [],
      totalMatchedSwaps: 3,
      matchCount: 1,
    });

    render(<SwapsAdminPanel />);
    const recalcBtn = await screen.findByTestId('admin-recalculate-swaps-button');
    fireEvent.click(recalcBtn);

    await waitFor(() => {
      expect(mockRecalculateSwapMatches).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByTestId('admin-swaps-feedback')).toHaveTextContent(
      /recalculated matches: 1 confirmed match/i
    );
  });
});
