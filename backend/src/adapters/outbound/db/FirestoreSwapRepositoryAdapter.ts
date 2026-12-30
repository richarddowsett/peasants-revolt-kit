import { SwapMatch, SwapRequest } from '../../../domain/entities/KitSwap';
import { SwapRepositoryOutboundPort } from '../../../domain/ports/outbound/SwapRepositoryOutboundPort';
import { adminDb } from './FirebaseAdminConfig';

function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      cleaned[key] = value;
    }
  }
  return cleaned as T;
}

export class FirestoreSwapRepositoryAdapter implements SwapRepositoryOutboundPort {
  private readonly swapsCollection = 'kit_swaps';
  private readonly matchesCollection = 'kit_swap_matches';

  async listSwaps(): Promise<SwapRequest[]> {
    try {
      const snapshot = await adminDb.collection(this.swapsCollection).get();
      return snapshot.docs.map((doc) => doc.data() as SwapRequest);
    } catch (err) {
      console.error('[Firestore DB error] Failed to list kit swaps:', err);
      throw new Error(`Failed to list kit swaps from Firestore: ${(err as Error).message}`);
    }
  }

  async getSwapById(id: string): Promise<SwapRequest | null> {
    try {
      const docSnap = await adminDb.collection(this.swapsCollection).doc(id).get();
      return docSnap.exists ? (docSnap.data() as SwapRequest) : null;
    } catch (err) {
      console.error(`[Firestore DB error] Failed to get kit swap ${id}:`, err);
      throw new Error(`Failed to get kit swap from Firestore: ${(err as Error).message}`);
    }
  }

  async createSwap(swap: SwapRequest): Promise<SwapRequest> {
    try {
      const payload = stripUndefined(swap as unknown as Record<string, unknown>);
      await adminDb.collection(this.swapsCollection).doc(swap.id).set(payload);
      console.log(
        `[Firestore DB] Created kit swap ${swap.id} (${swap.memberName}: ${swap.haveSize} -> ${swap.wantSize})`
      );
      return swap;
    } catch (err) {
      console.error(`[Firestore DB error] Failed to create kit swap ${swap.id}:`, err);
      throw new Error(`Failed to create kit swap in Firestore: ${(err as Error).message}`);
    }
  }

  async deleteSwap(id: string): Promise<void> {
    try {
      await adminDb.collection(this.swapsCollection).doc(id).delete();
      console.log(`[Firestore DB] Deleted kit swap ${id}`);
    } catch (err) {
      console.error(`[Firestore DB error] Failed to delete kit swap ${id}:`, err);
      throw new Error(`Failed to delete kit swap in Firestore: ${(err as Error).message}`);
    }
  }

  async listMatches(): Promise<SwapMatch[]> {
    try {
      const snapshot = await adminDb.collection(this.matchesCollection).get();
      return snapshot.docs.map((doc) => doc.data() as SwapMatch);
    } catch (err) {
      console.error('[Firestore DB error] Failed to list swap matches:', err);
      throw new Error(`Failed to list swap matches from Firestore: ${(err as Error).message}`);
    }
  }

  async getMatchById(id: string): Promise<SwapMatch | null> {
    try {
      const docSnap = await adminDb.collection(this.matchesCollection).doc(id).get();
      return docSnap.exists ? (docSnap.data() as SwapMatch) : null;
    } catch (err) {
      console.error(`[Firestore DB error] Failed to get swap match ${id}:`, err);
      throw new Error(`Failed to get swap match from Firestore: ${(err as Error).message}`);
    }
  }

  async applyNewMatches(matches: SwapMatch[], updatedSwaps: SwapRequest[]): Promise<void> {
    if (matches.length === 0 && updatedSwaps.length === 0) return;

    try {
      const batch = adminDb.batch();
      for (const match of matches) {
        const ref = adminDb.collection(this.matchesCollection).doc(match.id);
        batch.set(ref, stripUndefined(match as unknown as Record<string, unknown>));
      }
      for (const swap of updatedSwaps) {
        const ref = adminDb.collection(this.swapsCollection).doc(swap.id);
        batch.set(ref, stripUndefined(swap as unknown as Record<string, unknown>));
      }
      await batch.commit();
      console.log(
        `[Firestore DB] Confirmed ${matches.length} swap match(es) covering ${updatedSwaps.length} swap(s)`
      );
    } catch (err) {
      console.error('[Firestore DB error] Failed to apply swap matches:', err);
      throw new Error(`Failed to save swap matches in Firestore: ${(err as Error).message}`);
    }
  }

  async completeMatch(match: SwapMatch, updatedSwaps: SwapRequest[]): Promise<void> {
    try {
      const batch = adminDb.batch();
      const matchRef = adminDb.collection(this.matchesCollection).doc(match.id);
      batch.set(matchRef, stripUndefined(match as unknown as Record<string, unknown>));
      for (const swap of updatedSwaps) {
        const swapRef = adminDb.collection(this.swapsCollection).doc(swap.id);
        batch.set(swapRef, stripUndefined(swap as unknown as Record<string, unknown>));
      }
      await batch.commit();
      console.log(`[Firestore DB] Completed swap match ${match.id}`);
    } catch (err) {
      console.error(`[Firestore DB error] Failed to complete swap match ${match.id}:`, err);
      throw new Error(`Failed to complete swap match in Firestore: ${(err as Error).message}`);
    }
  }

  async dissolveMatch(matchId: string, reopenedSwaps: SwapRequest[]): Promise<void> {
    try {
      const batch = adminDb.batch();
      const matchRef = adminDb.collection(this.matchesCollection).doc(matchId);
      batch.delete(matchRef);
      for (const swap of reopenedSwaps) {
        const swapRef = adminDb.collection(this.swapsCollection).doc(swap.id);
        batch.set(swapRef, stripUndefined(swap as unknown as Record<string, unknown>));
      }
      await batch.commit();
      console.log(
        `[Firestore DB] Dissolved swap match ${matchId} and reopened ${reopenedSwaps.length} swap(s)`
      );
    } catch (err) {
      console.error(`[Firestore DB error] Failed to dissolve swap match ${matchId}:`, err);
      throw new Error(`Failed to dissolve swap match in Firestore: ${(err as Error).message}`);
    }
  }

  async deleteSwapAndDissolveMatch(
    swapId: string,
    dissolvedMatchId: string | undefined,
    reopenedSwaps: SwapRequest[]
  ): Promise<void> {
    try {
      const batch = adminDb.batch();
      batch.delete(adminDb.collection(this.swapsCollection).doc(swapId));
      if (dissolvedMatchId) {
        batch.delete(adminDb.collection(this.matchesCollection).doc(dissolvedMatchId));
      }
      for (const swap of reopenedSwaps) {
        const swapRef = adminDb.collection(this.swapsCollection).doc(swap.id);
        batch.set(swapRef, stripUndefined(swap as unknown as Record<string, unknown>));
      }
      await batch.commit();
      console.log(
        `[Firestore DB] Deleted kit swap ${swapId}${
          dissolvedMatchId ? ` and dissolved match ${dissolvedMatchId}` : ''
        }`
      );
    } catch (err) {
      console.error(`[Firestore DB error] Failed to delete kit swap ${swapId}:`, err);
      throw new Error(`Failed to delete kit swap in Firestore: ${(err as Error).message}`);
    }
  }

  async replaceConfirmedMatches(
    oldConfirmedMatchIds: string[],
    newMatches: SwapMatch[],
    updatedSwaps: SwapRequest[]
  ): Promise<void> {
    try {
      // Chunk into Firestore batch limits (500 operations per batch)
      const ops: Array<(batch: FirebaseFirestore.WriteBatch) => void> = [];

      for (const oldId of oldConfirmedMatchIds) {
        ops.push((batch) => {
          batch.delete(adminDb.collection(this.matchesCollection).doc(oldId));
        });
      }
      for (const match of newMatches) {
        ops.push((batch) => {
          batch.set(
            adminDb.collection(this.matchesCollection).doc(match.id),
            stripUndefined(match as unknown as Record<string, unknown>)
          );
        });
      }
      for (const swap of updatedSwaps) {
        ops.push((batch) => {
          batch.set(
            adminDb.collection(this.swapsCollection).doc(swap.id),
            stripUndefined(swap as unknown as Record<string, unknown>)
          );
        });
      }

      const BATCH_LIMIT = 450;
      for (let i = 0; i < ops.length; i += BATCH_LIMIT) {
        const batch = adminDb.batch();
        const slice = ops.slice(i, i + BATCH_LIMIT);
        for (const op of slice) {
          op(batch);
        }
        await batch.commit();
      }

      console.log(
        `[Firestore DB] Recalculated swap matches: replaced ${oldConfirmedMatchIds.length} match(es) with ${newMatches.length} match(es)`
      );
    } catch (err) {
      console.error('[Firestore DB error] Failed to recalculate swap matches:', err);
      throw new Error(
        `Failed to recalculate swap matches in Firestore: ${(err as Error).message}`
      );
    }
  }
}
