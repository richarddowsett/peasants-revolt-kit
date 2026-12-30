import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import KitSwapsPage from './page';
import { Product } from '@/domain/models/Product';
import { SwapMatch, SwapRequest } from '@/domain/models/KitSwap';

const mockFetchProducts = vi.fn();
const mockFetchPublicSwaps = vi.fn();
const mockCreateKitSwap = vi.fn();
const mockPush = vi.fn();

vi.mock('@/lib/api', () => ({
  fetchProducts: (...args: unknown[]) => mockFetchProducts(...args),
  fetchPublicSwaps: (...args: unknown[]) => mockFetchPublicSwaps(...args),
  createKitSwap: (...args: unknown[]) => mockCreateKitSwap(...args),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
  }),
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

vi.mock('firebase/auth', () => ({
  signOut: vi.fn(),
  onAuthStateChanged: () => () => {},
}));

vi.mock('@/lib/firebase', () => ({
  auth: null,
}));

const SAMPLE_PRODUCTS: Product[] = [
  {
    id: 'jacket-1',
    name: 'PRRC Running Jacket',
    description: 'Custom club jacket',
    price: 45,
    imageUrl: '/jacket.png',
    sizes: ["Men's M", "Men's L", "Men's XL", "Women's S", "Women's M"],
    isPublished: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'hoodie-1',
    name: 'PRRC Club Hoodie',
    description: 'Unisex club hoodie',
    price: 35,
    imageUrl: '/hoodie.png',
    sizes: ['S', 'M', 'L', 'XL'],
    isPublished: true,
    createdAt: '2026-01-02T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
  },
];

const SAMPLE_OPEN_SWAPS: SwapRequest[] = [
  {
    id: 'SWP-1',
    memberName: 'Joe',
    productId: 'jacket-1',
    productName: 'PRRC Running Jacket',
    genderFit: 'men',
    haveSize: "Men's XL",
    wantSize: "Men's L",
    notes: 'Tuesday runs',
    status: 'open',
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
  },
  {
    id: 'SWP-2',
    memberName: 'Hannah',
    productId: 'hoodie-1',
    productName: 'PRRC Club Hoodie',
    genderFit: 'unisex',
    haveSize: 'M',
    wantSize: 'L',
    status: 'open',
    createdAt: '2026-12-01T11:00:00.000Z',
    updatedAt: '2026-12-01T11:00:00.000Z',
  },
];

const SAMPLE_MATCHES: SwapMatch[] = [
  {
    id: 'MATCH-1',
    productId: 'jacket-1',
    productName: 'PRRC Running Jacket',
    genderFit: 'men',
    cycleLength: 3,
    swapIds: ['s1', 's2', 's3'],
    transfers: [
      { fromSwapId: 's1', fromMemberName: 'Alice', toSwapId: 's2', toMemberName: 'Charlie', size: "Men's XL" },
      { fromSwapId: 's2', fromMemberName: 'Charlie', toSwapId: 's3', toMemberName: 'Bob', size: "Men's M" },
      { fromSwapId: 's3', fromMemberName: 'Bob', toSwapId: 's1', toMemberName: 'Alice', size: "Men's L" },
    ],
    participantNotes: [{ swapId: 's1', memberName: 'Alice', notes: 'Unworn with tags' }],
    status: 'confirmed',
    createdAt: '2026-12-01T12:00:00.000Z',
    updatedAt: '2026-12-01T12:00:00.000Z',
  },
];

describe('KitSwapsPage (/swaps)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetchProducts.mockResolvedValue(SAMPLE_PRODUCTS);
    mockFetchPublicSwaps.mockResolvedValue({
      openSwaps: SAMPLE_OPEN_SWAPS,
      confirmedMatches: SAMPLE_MATCHES,
    });
  });

  it('renders confirmed matches and open swaps without requiring login', async () => {
    render(<KitSwapsPage />);

    expect(await screen.findByText('Kit & Jacket Swap Board')).toBeInTheDocument();
    expect(screen.getByTestId('confirmed-matches-count')).toHaveTextContent('1');
    expect(screen.getByTestId('open-swaps-count')).toHaveTextContent('2');
    expect(screen.getByTestId('confirmed-match-card-MATCH-1')).toBeInTheDocument();
    expect(screen.getByTestId('open-swap-card-SWP-1')).toBeInTheDocument();
    expect(screen.getByTestId('open-swap-card-SWP-2')).toBeInTheDocument();
  });

  it('shows inline validation error when required fields are missing', async () => {
    render(<KitSwapsPage />);
    await screen.findByTestId('swap-form');

    fireEvent.click(screen.getByTestId('swap-submit-button'));
    expect(await screen.findByTestId('swap-form-error')).toHaveTextContent(
      /please enter your name/i
    );
    expect(mockCreateKitSwap).not.toHaveBeenCalled();
  });

  it('submits a new swap and displays instant match banner when a match is created', async () => {
    const newMatch: SwapMatch = {
      id: 'MATCH-NEW',
      productId: 'jacket-1',
      productName: 'PRRC Running Jacket',
      genderFit: 'men',
      cycleLength: 2,
      swapIds: ['SWP-1', 'SWP-NEW'],
      transfers: [
        { fromSwapId: 'SWP-1', fromMemberName: 'Joe', toSwapId: 'SWP-NEW', toMemberName: 'Pete', size: "Men's XL" },
        { fromSwapId: 'SWP-NEW', fromMemberName: 'Pete', toSwapId: 'SWP-1', toMemberName: 'Joe', size: "Men's L" },
      ],
      status: 'confirmed',
      createdAt: '2026-12-02T10:00:00.000Z',
      updatedAt: '2026-12-02T10:00:00.000Z',
    };

    mockCreateKitSwap.mockResolvedValue({
      swap: {
        id: 'SWP-NEW',
        memberName: 'Pete',
        productId: 'jacket-1',
        productName: 'PRRC Running Jacket',
        genderFit: 'men',
        haveSize: "Men's L",
        wantSize: "Men's XL",
        status: 'matched',
        matchId: 'MATCH-NEW',
        createdAt: '2026-12-02T10:00:00.000Z',
        updatedAt: '2026-12-02T10:00:00.000Z',
      },
      createdMatches: [newMatch],
    });

    render(<KitSwapsPage />);
    await screen.findByTestId('swap-form');

    fireEvent.change(screen.getByTestId('swap-member-name'), { target: { value: 'Pete' } });
    fireEvent.change(screen.getByTestId('swap-have-size'), { target: { value: "Men's L" } });
    fireEvent.change(screen.getByTestId('swap-want-size'), { target: { value: "Men's XL" } });
    fireEvent.change(screen.getByTestId('swap-notes'), { target: { value: 'Brand new' } });

    fireEvent.click(screen.getByTestId('swap-submit-button'));

    await waitFor(() => {
      expect(mockCreateKitSwap).toHaveBeenCalledWith({
        memberName: 'Pete',
        productId: 'jacket-1',
        genderFit: 'men',
        haveSize: "Men's L",
        wantSize: "Men's XL",
        notes: 'Brand new',
      });
    });

    const banner = await screen.findByTestId('swap-feedback-banner');
    expect(banner).toHaveTextContent(/Instant Match Found/i);
    expect(banner).toHaveTextContent(/2-way swap/i);
  });

  it('filters confirmed matches and open swaps by product', async () => {
    render(<KitSwapsPage />);
    await screen.findByTestId('swaps-product-filter');

    fireEvent.change(screen.getByTestId('swaps-product-filter'), {
      target: { value: 'hoodie-1' },
    });

    expect(screen.queryByTestId('confirmed-match-card-MATCH-1')).not.toBeInTheDocument();
    expect(screen.queryByTestId('open-swap-card-SWP-1')).not.toBeInTheDocument();
    expect(screen.getByTestId('open-swap-card-SWP-2')).toBeInTheDocument();
  });

  it('switches fit options and updates available sizes accordingly', async () => {
    render(<KitSwapsPage />);
    await screen.findByTestId('swap-fit-women');

    fireEvent.click(screen.getByTestId('swap-fit-women'));
    const haveSelect = screen.getByTestId('swap-have-size') as HTMLSelectElement;
    const optionTexts = Array.from(haveSelect.options).map((o) => o.value);
    expect(optionTexts).toContain("Women's S");
    expect(optionTexts).toContain("Women's M");
    expect(optionTexts).not.toContain("Men's XL");
  });

  it('copies match handoff summary for WhatsApp', async () => {
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
    });

    render(<KitSwapsPage />);
    const copyBtn = await screen.findByTestId('copy-whatsapp-MATCH-1');
    fireEvent.click(copyBtn);

    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledTimes(1);
    });
    expect(writeTextMock.mock.calls[0][0]).toContain("1. Alice gives Men's XL → Charlie");
    expect(await screen.findByText('Copied!')).toBeInTheDocument();
  });
});
