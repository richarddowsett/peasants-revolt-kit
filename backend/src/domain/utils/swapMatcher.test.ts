import { describe, it, expect } from 'vitest';
import { findSwapMatches } from './swapMatcher';
import { SwapGenderFit, SwapRequest } from '../entities/KitSwap';

function makeSwap(
  overrides: Partial<SwapRequest> & {
    id: string;
    memberName: string;
    haveSize: string;
    wantSize: string;
  }
): SwapRequest {
  return {
    productId: 'prod-jacket',
    productName: 'Club Running Jacket',
    genderFit: 'men' as SwapGenderFit,
    status: 'open',
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    ...overrides,
  };
}

describe('swapMatcher (findSwapMatches)', () => {
  it('pairs a direct 2-way swap with accurate transfer directions', () => {
    const swaps: SwapRequest[] = [
      makeSwap({
        id: 'swp-1',
        memberName: 'Joe',
        haveSize: "Men's XL",
        wantSize: "Men's L",
        createdAt: '2026-12-01T10:00:00.000Z',
      }),
      makeSwap({
        id: 'swp-2',
        memberName: 'Pete',
        haveSize: "Men's L",
        wantSize: "Men's XL",
        createdAt: '2026-12-01T10:05:00.000Z',
      }),
    ];

    let seq = 1;
    const result = findSwapMatches(swaps, {
      nowIso: '2026-12-01T12:00:00.000Z',
      createMatchId: () => `MATCH-${seq++}`,
    });

    expect(result.matches).toHaveLength(1);
    const match = result.matches[0];
    expect(match.id).toBe('MATCH-1');
    expect(match.cycleLength).toBe(2);
    expect(match.status).toBe('confirmed');
    expect(match.swapIds).toEqual(['swp-1', 'swp-2']);
    expect(match.transfers).toEqual([
      {
        fromSwapId: 'swp-1',
        fromMemberName: 'Joe',
        toSwapId: 'swp-2',
        toMemberName: 'Pete',
        size: "Men's XL",
      },
      {
        fromSwapId: 'swp-2',
        fromMemberName: 'Pete',
        toSwapId: 'swp-1',
        toMemberName: 'Joe',
        size: "Men's L",
      },
    ]);
    expect(result.matchedSwapIds).toEqual(new Set(['swp-1', 'swp-2']));
  });

  it('pairs a 3-way swap cycle so every person gives what they have and receives what they want', () => {
    const swaps: SwapRequest[] = [
      makeSwap({
        id: 'swp-joe',
        memberName: 'Joe',
        haveSize: "Men's XL",
        wantSize: "Men's L",
        createdAt: '2026-12-01T10:00:00.000Z',
        notes: 'Unworn with tags',
      }),
      makeSwap({
        id: 'swp-pete',
        memberName: 'Pete',
        haveSize: "Men's L",
        wantSize: "Men's M",
        createdAt: '2026-12-01T10:05:00.000Z',
      }),
      makeSwap({
        id: 'swp-sam',
        memberName: 'Sam',
        haveSize: "Men's M",
        wantSize: "Men's XL",
        createdAt: '2026-12-01T10:10:00.000Z',
        notes: 'Tuesday runs',
      }),
    ];

    const result = findSwapMatches(swaps, {
      nowIso: '2026-12-01T12:00:00.000Z',
      createMatchId: () => 'MATCH-3WAY',
    });

    expect(result.matches).toHaveLength(1);
    const match = result.matches[0];
    expect(match.cycleLength).toBe(3);
    // Joe has XL & wants L; Sam has M & wants XL; Pete has L & wants M
    // Ring order starting from oldest (Joe): Joe -> Sam (XL), Sam -> Pete (M), Pete -> Joe (L)
    expect(match.transfers).toEqual([
      {
        fromSwapId: 'swp-joe',
        fromMemberName: 'Joe',
        toSwapId: 'swp-sam',
        toMemberName: 'Sam',
        size: "Men's XL",
      },
      {
        fromSwapId: 'swp-sam',
        fromMemberName: 'Sam',
        toSwapId: 'swp-pete',
        toMemberName: 'Pete',
        size: "Men's M",
      },
      {
        fromSwapId: 'swp-pete',
        fromMemberName: 'Pete',
        toSwapId: 'swp-joe',
        toMemberName: 'Joe',
        size: "Men's L",
      },
    ]);
    expect(match.participantNotes).toEqual([
      { swapId: 'swp-joe', memberName: 'Joe', notes: 'Unworn with tags' },
      { swapId: 'swp-sam', memberName: 'Sam', notes: 'Tuesday runs' },
    ]);

    // Verify invariant: every participant gives haveSize and receives wantSize
    const byId = new Map(swaps.map((s) => [s.id, s]));
    for (const step of match.transfers) {
      expect(byId.get(step.fromSwapId)!.haveSize).toBe(step.size);
      expect(byId.get(step.toSwapId)!.wantSize).toBe(step.size);
    }
  });

  it('prefers 2-way swaps over 3-way cycles when total matched people are equal', () => {
    // 6 swaps that can form either three 2-way swaps (XL<->L, L<->M, M<->XL)
    // OR two 3-way cycles (XL->L->M->XL and XL->M->L->XL). Both match 6 people!
    const swaps: SwapRequest[] = [
      makeSwap({ id: 's1', memberName: 'A', haveSize: 'XL', wantSize: 'L', genderFit: 'unisex', createdAt: '2026-12-01T09:00:00Z' }),
      makeSwap({ id: 's2', memberName: 'B', haveSize: 'L', wantSize: 'XL', genderFit: 'unisex', createdAt: '2026-12-01T09:01:00Z' }),
      makeSwap({ id: 's3', memberName: 'C', haveSize: 'L', wantSize: 'M', genderFit: 'unisex', createdAt: '2026-12-01T09:02:00Z' }),
      makeSwap({ id: 's4', memberName: 'D', haveSize: 'M', wantSize: 'L', genderFit: 'unisex', createdAt: '2026-12-01T09:03:00Z' }),
      makeSwap({ id: 's5', memberName: 'E', haveSize: 'M', wantSize: 'XL', genderFit: 'unisex', createdAt: '2026-12-01T09:04:00Z' }),
      makeSwap({ id: 's6', memberName: 'F', haveSize: 'XL', wantSize: 'M', genderFit: 'unisex', createdAt: '2026-12-01T09:05:00Z' }),
    ];

    const result = findSwapMatches(swaps);
    expect(result.matchedSwapIds.size).toBe(6);
    expect(result.matches).toHaveLength(3);
    expect(result.matches.every((m) => m.cycleLength === 2)).toBe(true);
  });

  it('maximizes total people matched when a 3-way cycle matches more people than a competing 2-way swap', () => {
    // A(XL->L), B(L->M), C(M->XL) form a 3-way (3 people).
    // D(L->XL) could form a 2-way with A (2 people), leaving B & C unmatched.
    // Maximizing total people matched chooses the 3-way (A, B, C) -> 3 people!
    const swaps: SwapRequest[] = [
      makeSwap({ id: 'a', memberName: 'A', haveSize: 'XL', wantSize: 'L', genderFit: 'unisex', createdAt: '2026-12-01T09:00:00Z' }),
      makeSwap({ id: 'b', memberName: 'B', haveSize: 'L', wantSize: 'M', genderFit: 'unisex', createdAt: '2026-12-01T09:01:00Z' }),
      makeSwap({ id: 'c', memberName: 'C', haveSize: 'M', wantSize: 'XL', genderFit: 'unisex', createdAt: '2026-12-01T09:02:00Z' }),
      makeSwap({ id: 'd', memberName: 'D', haveSize: 'L', wantSize: 'XL', genderFit: 'unisex', createdAt: '2026-12-01T09:03:00Z' }),
    ];

    const result = findSwapMatches(swaps);
    expect(result.matchedSwapIds.size).toBe(3);
    expect(result.matches).toHaveLength(1);
    expect(result.matches[0].cycleLength).toBe(3);
    expect(result.matchedSwapIds).toEqual(new Set(['a', 'b', 'c']));
  });

  it('breaks ties by matching oldest requests first (FIFO)', () => {
    const swaps: SwapRequest[] = [
      makeSwap({ id: 'newer', memberName: 'Newer Joe', haveSize: 'XL', wantSize: 'L', genderFit: 'unisex', createdAt: '2026-12-02T10:00:00Z' }),
      makeSwap({ id: 'oldest', memberName: 'Oldest Joe', haveSize: 'XL', wantSize: 'L', genderFit: 'unisex', createdAt: '2026-12-01T08:00:00Z' }),
      makeSwap({ id: 'partner', memberName: 'Pete', haveSize: 'L', wantSize: 'XL', genderFit: 'unisex', createdAt: '2026-12-03T09:00:00Z' }),
    ];

    const result = findSwapMatches(swaps);
    expect(result.matches).toHaveLength(1);
    expect(result.matchedSwapIds).toEqual(new Set(['oldest', 'partner']));
    expect(result.matchedSwapIds.has('newer')).toBe(false);
  });

  it('does NOT match 4-way cycles (only 2-way and 3-way are supported)', () => {
    const swaps: SwapRequest[] = [
      makeSwap({ id: 's1', memberName: 'A', haveSize: 'XL', wantSize: 'L', genderFit: 'unisex' }),
      makeSwap({ id: 's2', memberName: 'B', haveSize: 'L', wantSize: 'M', genderFit: 'unisex' }),
      makeSwap({ id: 's3', memberName: 'C', haveSize: 'M', wantSize: 'S', genderFit: 'unisex' }),
      makeSwap({ id: 's4', memberName: 'D', haveSize: 'S', wantSize: 'XL', genderFit: 'unisex' }),
    ];

    const result = findSwapMatches(swaps);
    expect(result.matches).toHaveLength(0);
    expect(result.matchedSwapIds.size).toBe(0);
  });

  it('strictly isolates different products and different gender fits', () => {
    const swaps: SwapRequest[] = [
      // Same product, different gender fits (men vs women) -> must NOT match
      makeSwap({ id: 'm1', memberName: 'Mark', productId: 'jacket-1', genderFit: 'men', haveSize: "Men's L", wantSize: "Men's M" }),
      makeSwap({ id: 'w1', memberName: 'Maya', productId: 'jacket-1', genderFit: 'women', haveSize: "Women's M", wantSize: "Women's L" }),
      // Same gender fit, different products -> must NOT match
      makeSwap({ id: 'p1', memberName: 'Paul', productId: 'jacket-1', genderFit: 'unisex', haveSize: 'L', wantSize: 'M' }),
      makeSwap({ id: 'p2', memberName: 'Paula', productId: 'jacket-2', genderFit: 'unisex', haveSize: 'M', wantSize: 'L' }),
    ];

    const result = findSwapMatches(swaps);
    expect(result.matches).toHaveLength(0);
  });

  it('ignores non-open swaps (matched or completed) and invalid self-swaps', () => {
    const swaps: SwapRequest[] = [
      makeSwap({ id: 's1', memberName: 'A', haveSize: 'XL', wantSize: 'L', genderFit: 'unisex', status: 'open' }),
      makeSwap({ id: 's2', memberName: 'B', haveSize: 'L', wantSize: 'XL', genderFit: 'unisex', status: 'matched', matchId: 'MATCH-OLD' }),
      makeSwap({ id: 's3', memberName: 'C', haveSize: 'L', wantSize: 'XL', genderFit: 'unisex', status: 'completed', matchId: 'MATCH-DONE' }),
      makeSwap({ id: 's4', memberName: 'D', haveSize: 'M', wantSize: 'M', genderFit: 'unisex', status: 'open' }),
    ];

    const result = findSwapMatches(swaps);
    expect(result.matches).toHaveLength(0);
  });

  it('handles larger batches across multiple products and sizes efficiently', () => {
    const swaps: SwapRequest[] = [];
    for (let i = 0; i < 20; i++) {
      swaps.push(
        makeSwap({
          id: `xl-l-${i}`,
          memberName: `RunnerXL-${i}`,
          haveSize: 'XL',
          wantSize: 'L',
          genderFit: 'unisex',
          createdAt: `2026-12-01T10:${String(i).padStart(2, '0')}:00.000Z`,
        }),
        makeSwap({
          id: `l-xl-${i}`,
          memberName: `RunnerL-${i}`,
          haveSize: 'L',
          wantSize: 'XL',
          genderFit: 'unisex',
          createdAt: `2026-12-01T11:${String(i).padStart(2, '0')}:00.000Z`,
        })
      );
    }

    const result = findSwapMatches(swaps);
    expect(result.matches).toHaveLength(20);
    expect(result.matchedSwapIds.size).toBe(40);
    expect(result.matches.every((m) => m.cycleLength === 2)).toBe(true);
  });
});
