import { describe, it, expect, vi, beforeEach } from 'vitest';
import { FirestoreSwapRepositoryAdapter } from './FirestoreSwapRepositoryAdapter';
import { SwapMatch, SwapRequest } from '../../../domain/entities/KitSwap';

const mockBatchSet = vi.fn();
const mockBatchDelete = vi.fn();
const mockBatchCommit = vi.fn();

const mockDocGet = vi.fn();
const mockDocSet = vi.fn();
const mockDocDelete = vi.fn();
const mockCollectionGet = vi.fn();

vi.mock('./FirebaseAdminConfig', () => ({
  adminDb: {
    collection: vi.fn((collectionName: string) => ({
      get: () => mockCollectionGet(collectionName),
      doc: (docId: string) => ({
        __path: `${collectionName}/${docId}`,
        get: () => mockDocGet(collectionName, docId),
        set: (data: unknown) => mockDocSet(collectionName, docId, data),
        delete: () => mockDocDelete(collectionName, docId),
      }),
    })),
    batch: vi.fn(() => ({
      set: mockBatchSet,
      delete: mockBatchDelete,
      commit: mockBatchCommit,
    })),
  },
}));

describe('FirestoreSwapRepositoryAdapter', () => {
  let adapter: FirestoreSwapRepositoryAdapter;

  const sampleSwap: SwapRequest = {
    id: 'SWP-1',
    memberName: 'Joe',
    productId: 'jacket-1',
    productName: 'Club Jacket',
    genderFit: 'men',
    haveSize: "Men's XL",
    wantSize: "Men's L",
    status: 'open',
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
  };

  const sampleMatch: SwapMatch = {
    id: 'MATCH-1',
    productId: 'jacket-1',
    productName: 'Club Jacket',
    genderFit: 'men',
    cycleLength: 2,
    swapIds: ['SWP-1', 'SWP-2'],
    transfers: [
      { fromSwapId: 'SWP-1', fromMemberName: 'Joe', toSwapId: 'SWP-2', toMemberName: 'Pete', size: "Men's XL" },
      { fromSwapId: 'SWP-2', fromMemberName: 'Pete', toSwapId: 'SWP-1', toMemberName: 'Joe', size: "Men's L" },
    ],
    status: 'confirmed',
    createdAt: '2026-12-01T10:05:00.000Z',
    updatedAt: '2026-12-01T10:05:00.000Z',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockBatchCommit.mockResolvedValue(undefined);
    mockDocSet.mockResolvedValue(undefined);
    mockDocDelete.mockResolvedValue(undefined);
    adapter = new FirestoreSwapRepositoryAdapter();
  });

  it('lists swaps and matches from their respective collections', async () => {
    mockCollectionGet.mockImplementation((col: string) => {
      if (col === 'kit_swaps') {
        return Promise.resolve({ docs: [{ data: () => sampleSwap }] });
      }
      return Promise.resolve({ docs: [{ data: () => sampleMatch }] });
    });

    const swaps = await adapter.listSwaps();
    const matches = await adapter.listMatches();
    expect(swaps).toEqual([sampleSwap]);
    expect(matches).toEqual([sampleMatch]);
  });

  it('creates a swap document without undefined fields', async () => {
    await adapter.createSwap({ ...sampleSwap, notes: undefined });
    expect(mockDocSet).toHaveBeenCalledWith(
      'kit_swaps',
      'SWP-1',
      expect.not.objectContaining({ notes: undefined })
    );
  });

  it('applies new matches atomically in a single Firestore batch', async () => {
    await adapter.applyNewMatches([sampleMatch], [{ ...sampleSwap, status: 'matched', matchId: 'MATCH-1' }]);
    expect(mockBatchSet).toHaveBeenCalledTimes(2);
    expect(mockBatchCommit).toHaveBeenCalledTimes(1);
  });

  it('dissolves a match and reopens its swaps in a single Firestore batch', async () => {
    await adapter.dissolveMatch('MATCH-1', [sampleSwap]);
    expect(mockBatchDelete).toHaveBeenCalledTimes(1);
    expect(mockBatchSet).toHaveBeenCalledTimes(1);
    expect(mockBatchCommit).toHaveBeenCalledTimes(1);
  });

  it('replaces confirmed matches atomically during recalculation', async () => {
    await adapter.replaceConfirmedMatches(['MATCH-OLD'], [sampleMatch], [sampleSwap]);
    expect(mockBatchDelete).toHaveBeenCalledTimes(1);
    expect(mockBatchSet).toHaveBeenCalledTimes(2);
    expect(mockBatchCommit).toHaveBeenCalledTimes(1);
  });
});
