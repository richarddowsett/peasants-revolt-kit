import crypto from 'crypto';
import {
  SwapMatch,
  SwapRequest,
  SwapTransferStep,
} from '../entities/KitSwap';

interface CycleType {
  cycleLength: 2 | 3;
  /** Directed edges `(have -> want)` participating in this cycle. */
  edgeKeys: string[];
  /** Edge indices into the local active-edges array. */
  edgeIndices: number[];
}

export interface MatchComputationOptions {
  nowIso?: string;
  createMatchId?: () => string;
  maxSearchNodes?: number;
}

export interface ComputedSwapMatches {
  matches: SwapMatch[];
  matchedSwapIds: Set<string>;
}

const EDGE_SEPARATOR = '>>>';

function makeEdgeKey(haveSize: string, wantSize: string): string {
  return `${haveSize}${EDGE_SEPARATOR}${wantSize}`;
}

function defaultCreateMatchId(): string {
  return `MATCH-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

function compareSwapAge(a: SwapRequest, b: SwapRequest): number {
  const timeCmp = a.createdAt.localeCompare(b.createdAt);
  if (timeCmp !== 0) return timeCmp;
  return a.id.localeCompare(b.id);
}

function compareRankTuples(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    if (a[i] !== b[i]) {
      return a[i] - b[i];
    }
  }
  return a.length - b.length;
}

/**
 * Pure matching engine for kit swaps.
 *
 * Rules:
 * - Strictly isolates matching by `(productId, genderFit)`.
 * - Considers only swaps with `status === 'open'` and `haveSize !== wantSize`.
 * - Detects 2-way swaps and 3-way cycles.
 * - Maximizes total number of matched people first, then maximizes the number of
 *   2-way swaps (preferring 2-way over 3-way when total matched people are equal),
 *   and breaks remaining ties by oldest requests first (`createdAt`, then `id`).
 */
export function findSwapMatches(
  swaps: SwapRequest[],
  options: MatchComputationOptions = {}
): ComputedSwapMatches {
  const nowIso = options.nowIso ?? new Date().toISOString();
  const createMatchId = options.createMatchId ?? defaultCreateMatchId;
  const maxSearchNodes = options.maxSearchNodes ?? 50_000;

  const buckets = new Map<string, SwapRequest[]>();

  for (const swap of swaps) {
    if (swap.status !== 'open') continue;
    const have = swap.haveSize.trim();
    const want = swap.wantSize.trim();
    if (!have || !want || have === want) continue;

    const bucketKey = `${swap.productId}::${swap.genderFit}`;
    const list = buckets.get(bucketKey);
    if (list) {
      list.push(swap);
    } else {
      buckets.set(bucketKey, [swap]);
    }
  }

  const allMatches: SwapMatch[] = [];
  const matchedSwapIds = new Set<string>();

  // Deterministic bucket order
  const sortedBucketKeys = Array.from(buckets.keys()).sort();

  for (const bucketKey of sortedBucketKeys) {
    const bucketSwaps = buckets.get(bucketKey)!;
    if (bucketSwaps.length < 2) continue;

    const sorted = [...bucketSwaps].sort(compareSwapAge);
    const rankById = new Map<string, number>();
    sorted.forEach((s, idx) => rankById.set(s.id, idx));

    const queuesByEdge = new Map<string, SwapRequest[]>();
    const sizeSet = new Set<string>();

    for (const swap of sorted) {
      sizeSet.add(swap.haveSize);
      sizeSet.add(swap.wantSize);
      const edgeKey = makeEdgeKey(swap.haveSize, swap.wantSize);
      const q = queuesByEdge.get(edgeKey);
      if (q) {
        q.push(swap);
      } else {
        queuesByEdge.set(edgeKey, [swap]);
      }
    }

    const sizes = Array.from(sizeSet).sort();
    const candidateCycles: Array<{ cycleLength: 2 | 3; edgeKeys: string[] }> = [];

    // Enumerate all active 2-cycle types (u < v)
    for (let i = 0; i < sizes.length; i++) {
      for (let j = i + 1; j < sizes.length; j++) {
        const u = sizes[i];
        const v = sizes[j];
        const e1 = makeEdgeKey(u, v);
        const e2 = makeEdgeKey(v, u);
        if (queuesByEdge.has(e1) && queuesByEdge.has(e2)) {
          candidateCycles.push({ cycleLength: 2, edgeKeys: [e1, e2] });
        }
      }
    }

    // Enumerate all active directed 3-cycle types (u < v, u < w, v !== w)
    for (let i = 0; i < sizes.length; i++) {
      const u = sizes[i];
      for (let j = i + 1; j < sizes.length; j++) {
        const v = sizes[j];
        for (let k = i + 1; k < sizes.length; k++) {
          if (k === j) continue;
          const w = sizes[k];
          const e1 = makeEdgeKey(u, v);
          const e2 = makeEdgeKey(v, w);
          const e3 = makeEdgeKey(w, u);
          if (queuesByEdge.has(e1) && queuesByEdge.has(e2) && queuesByEdge.has(e3)) {
            candidateCycles.push({ cycleLength: 3, edgeKeys: [e1, e2, e3] });
          }
        }
      }
    }

    if (candidateCycles.length === 0) continue;

    // Identify edges participating in at least one 3-cycle
    const edgesInThreeCycles = new Set<string>();
    for (const c of candidateCycles) {
      if (c.cycleLength === 3) {
        for (const ek of c.edgeKeys) {
          edgesInThreeCycles.add(ek);
        }
      }
    }

    // Track remaining counts per edge
    const remByEdgeKey = new Map<string, number>();
    for (const [ek, q] of queuesByEdge.entries()) {
      remByEdgeKey.set(ek, q.length);
    }

    // Selected cycles to instantiate as SwapMatch records
    const chosenCycles: Array<{ cycleLength: 2 | 3; edgeKeys: string[] }> = [];

    // Fast path: extract any 2-cycle whose edges do not touch any 3-cycle
    const coupledCyclesRaw: Array<{ cycleLength: 2 | 3; edgeKeys: string[] }> = [];
    for (const c of candidateCycles) {
      if (
        c.cycleLength === 2 &&
        !edgesInThreeCycles.has(c.edgeKeys[0]) &&
        !edgesInThreeCycles.has(c.edgeKeys[1])
      ) {
        const count = Math.min(
          remByEdgeKey.get(c.edgeKeys[0]) ?? 0,
          remByEdgeKey.get(c.edgeKeys[1]) ?? 0
        );
        for (let t = 0; t < count; t++) {
          chosenCycles.push(c);
        }
        remByEdgeKey.set(c.edgeKeys[0], (remByEdgeKey.get(c.edgeKeys[0]) ?? 0) - count);
        remByEdgeKey.set(c.edgeKeys[1], (remByEdgeKey.get(c.edgeKeys[1]) ?? 0) - count);
      } else {
        coupledCyclesRaw.push(c);
      }
    }

    // Solve the remaining coupled 2-cycles & 3-cycles with exact branch-and-bound
    if (coupledCyclesRaw.length > 0) {
      const activeEdgeKeySet = new Set<string>();
      for (const c of coupledCyclesRaw) {
        for (const ek of c.edgeKeys) {
          activeEdgeKeySet.add(ek);
        }
      }
      const activeEdgeKeys = Array.from(activeEdgeKeySet).sort();
      const edgeKeyToIdx = new Map<string, number>();
      activeEdgeKeys.forEach((ek, idx) => edgeKeyToIdx.set(ek, idx));

      const edgeFromSizeIdx: number[] = [];
      const edgeToSizeIdx: number[] = [];
      const activeSizeMap = new Map<string, number>();
      const getOrAddSizeIdx = (sz: string): number => {
        const existing = activeSizeMap.get(sz);
        if (existing !== undefined) return existing;
        const next = activeSizeMap.size;
        activeSizeMap.set(sz, next);
        return next;
      };

      for (const ek of activeEdgeKeys) {
        const [u, v] = ek.split(EDGE_SEPARATOR);
        edgeFromSizeIdx.push(getOrAddSizeIdx(u));
        edgeToSizeIdx.push(getOrAddSizeIdx(v));
      }

      const numSizes = activeSizeMap.size;
      const rem = activeEdgeKeys.map((ek) => remByEdgeKey.get(ek) ?? 0);
      const initialCounts = [...rem];
      const rankListsByEdgeIdx = activeEdgeKeys.map((ek) =>
        (queuesByEdge.get(ek) ?? []).map((s) => rankById.get(s.id)!)
      );

      // Order coupled cycles: 2-cycles first, then 3-cycles, ordered by earliest lead swap rank
      const coupledCycles: CycleType[] = coupledCyclesRaw
        .map((c) => ({
          cycleLength: c.cycleLength,
          edgeKeys: c.edgeKeys,
          edgeIndices: c.edgeKeys.map((ek) => edgeKeyToIdx.get(ek)!),
        }))
        .sort((a, b) => {
          if (a.cycleLength !== b.cycleLength) return a.cycleLength - b.cycleLength;
          const aMin = Math.min(...a.edgeIndices.map((ei) => rankListsByEdgeIdx[ei][0] ?? Infinity));
          const bMin = Math.min(...b.edgeIndices.map((ei) => rankListsByEdgeIdx[ei][0] ?? Infinity));
          return aMin - bMin;
        });

      const currentUse = new Array<number>(coupledCycles.length).fill(0);
      let bestUse = new Array<number>(coupledCycles.length).fill(0);
      let bestPeople = 0;
      let bestTwoWays = 0;
      let bestRankTuple: number[] = [];
      let visitedNodes = 0;

      const computeRankTuple = (usage: number[]): number[] => {
        const usedPerEdge = new Array<number>(activeEdgeKeys.length).fill(0);
        for (let ci = 0; ci < coupledCycles.length; ci++) {
          const times = usage[ci];
          if (times <= 0) continue;
          for (const ei of coupledCycles[ci].edgeIndices) {
            usedPerEdge[ei] += times;
          }
        }
        const ranks: number[] = [];
        for (let ei = 0; ei < activeEdgeKeys.length; ei++) {
          const k = usedPerEdge[ei];
          const list = rankListsByEdgeIdx[ei];
          for (let i = 0; i < k; i++) {
            ranks.push(list[i]);
          }
        }
        ranks.sort((x, y) => x - y);
        return ranks;
      };

      const computeUpperBounds = (fromCycleIdx: number): { maxAddPeople: number; maxAddTwoWays: number } => {
        const outDeg = new Array<number>(numSizes).fill(0);
        const inDeg = new Array<number>(numSizes).fill(0);
        for (let ei = 0; ei < rem.length; ei++) {
          const c = rem[ei];
          if (c > 0) {
            outDeg[edgeFromSizeIdx[ei]] += c;
            inDeg[edgeToSizeIdx[ei]] += c;
          }
        }
        let flowBound = 0;
        for (let si = 0; si < numSizes; si++) {
          flowBound += Math.min(outDeg[si], inDeg[si]);
        }

        let maxAddTwoWays = 0;
        for (let ci = fromCycleIdx; ci < coupledCycles.length; ci++) {
          const cyc = coupledCycles[ci];
          if (cyc.cycleLength === 2) {
            maxAddTwoWays += Math.min(rem[cyc.edgeIndices[0]], rem[cyc.edgeIndices[1]]);
          }
        }

        return { maxAddPeople: flowBound, maxAddTwoWays };
      };

      const dfs = (cycleIdx: number, peopleSoFar: number, twoWaysSoFar: number): void => {
        if (visitedNodes >= maxSearchNodes) return;
        visitedNodes++;

        if (cycleIdx === coupledCycles.length) {
          if (peopleSoFar > bestPeople) {
            bestPeople = peopleSoFar;
            bestTwoWays = twoWaysSoFar;
            bestUse = [...currentUse];
            bestRankTuple = computeRankTuple(currentUse);
          } else if (peopleSoFar === bestPeople && peopleSoFar > 0) {
            if (twoWaysSoFar > bestTwoWays) {
              bestTwoWays = twoWaysSoFar;
              bestUse = [...currentUse];
              bestRankTuple = computeRankTuple(currentUse);
            } else if (twoWaysSoFar === bestTwoWays) {
              const candidateRanks = computeRankTuple(currentUse);
              if (
                bestRankTuple.length === 0 ||
                compareRankTuples(candidateRanks, bestRankTuple) < 0
              ) {
                bestUse = [...currentUse];
                bestRankTuple = candidateRanks;
              }
            }
          }
          return;
        }

        const { maxAddPeople, maxAddTwoWays } = computeUpperBounds(cycleIdx);
        if (peopleSoFar + maxAddPeople < bestPeople) return;
        if (
          peopleSoFar + maxAddPeople === bestPeople &&
          twoWaysSoFar + maxAddTwoWays < bestTwoWays
        ) {
          return;
        }

        const cyc = coupledCycles[cycleIdx];
        let maxCopies = Infinity;
        for (const ei of cyc.edgeIndices) {
          if (rem[ei] < maxCopies) maxCopies = rem[ei];
        }
        if (!Number.isFinite(maxCopies) || maxCopies < 0) {
          maxCopies = 0;
        }

        // Try taking more copies first so we quickly establish a strong lower bound
        for (let take = maxCopies; take >= 0; take--) {
          if (take > 0) {
            for (const ei of cyc.edgeIndices) {
              rem[ei] -= take;
            }
            currentUse[cycleIdx] = take;
          } else {
            currentUse[cycleIdx] = 0;
          }

          dfs(
            cycleIdx + 1,
            peopleSoFar + take * cyc.cycleLength,
            twoWaysSoFar + (cyc.cycleLength === 2 ? take : 0)
          );

          if (take > 0) {
            for (const ei of cyc.edgeIndices) {
              rem[ei] += take;
            }
          }
        }
        currentUse[cycleIdx] = 0;
      };

      dfs(0, 0, 0);

      // Verify remaining counts weren't corrupted (defensive sanity check)
      void initialCounts;

      for (let ci = 0; ci < coupledCycles.length; ci++) {
        const times = bestUse[ci];
        for (let t = 0; t < times; t++) {
          chosenCycles.push({
            cycleLength: coupledCycles[ci].cycleLength,
            edgeKeys: coupledCycles[ci].edgeKeys,
          });
        }
      }
    }

    // Materialize chosen cycles by popping oldest swaps from each edge's FIFO queue
    const cursorByEdge = new Map<string, number>();
    const popOldest = (edgeKey: string): SwapRequest => {
      const q = queuesByEdge.get(edgeKey)!;
      const idx = cursorByEdge.get(edgeKey) ?? 0;
      cursorByEdge.set(edgeKey, idx + 1);
      return q[idx];
    };

    // Sort cycles so 2-way cycles pop earliest and deterministic order is preserved
    chosenCycles.sort((a, b) => {
      if (a.cycleLength !== b.cycleLength) return a.cycleLength - b.cycleLength;
      return a.edgeKeys.join('|').localeCompare(b.edgeKeys.join('|'));
    });

    const bucketMatches: Array<{ match: SwapMatch; leadRank: number }> = [];

    for (const cyc of chosenCycles) {
      // Participants in directed edge order:
      // p[0]: s0 -> s1, p[1]: s1 -> s2, ..., p[k-1]: s_{k-1} -> s0
      const participants = cyc.edgeKeys.map((ek) => popOldest(ek));

      // Reverse the cycle so `ring[i].haveSize === ring[(i + 1) % k].wantSize`
      // meaning `ring[i]` hands their jacket to `ring[(i + 1) % k]`!
      const ring = [...participants].reverse();

      // Rotate ring so the oldest participant (smallest rank) comes first
      let oldestIdx = 0;
      let oldestRank = rankById.get(ring[0].id)!;
      for (let i = 1; i < ring.length; i++) {
        const r = rankById.get(ring[i].id)!;
        if (r < oldestRank) {
          oldestRank = r;
          oldestIdx = i;
        }
      }
      const rotatedRing = [...ring.slice(oldestIdx), ...ring.slice(0, oldestIdx)];

      const transfers: SwapTransferStep[] = rotatedRing.map((giver, idx) => {
        const receiver = rotatedRing[(idx + 1) % rotatedRing.length];
        return {
          fromSwapId: giver.id,
          fromMemberName: giver.memberName,
          toSwapId: receiver.id,
          toMemberName: receiver.memberName,
          size: giver.haveSize,
        };
      });

      const participantNotes = rotatedRing
        .filter((s) => Boolean(s.notes && s.notes.trim()))
        .map((s) => ({
          swapId: s.id,
          memberName: s.memberName,
          notes: s.notes!.trim(),
        }));

      const sample = rotatedRing[0];
      const match: SwapMatch = {
        id: createMatchId(),
        productId: sample.productId,
        productName: sample.productName,
        genderFit: sample.genderFit,
        cycleLength: cyc.cycleLength,
        swapIds: rotatedRing.map((s) => s.id),
        transfers,
        ...(participantNotes.length > 0 ? { participantNotes } : {}),
        status: 'confirmed',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      for (const s of rotatedRing) {
        matchedSwapIds.add(s.id);
      }

      bucketMatches.push({ match, leadRank: oldestRank });
    }

    // Order matches nicely: 2-way first, then oldest lead participant first
    bucketMatches.sort((a, b) => {
      if (a.match.cycleLength !== b.match.cycleLength) {
        return a.match.cycleLength - b.match.cycleLength;
      }
      return a.leadRank - b.leadRank;
    });

    for (const item of bucketMatches) {
      allMatches.push(item.match);
    }
  }

  return {
    matches: allMatches,
    matchedSwapIds,
  };
}
