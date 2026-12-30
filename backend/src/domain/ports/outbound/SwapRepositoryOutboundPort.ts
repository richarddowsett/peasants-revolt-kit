import { SwapMatch, SwapRequest } from '../../entities/KitSwap';

export interface SwapRepositoryOutboundPort {
  listSwaps(): Promise<SwapRequest[]>;
  getSwapById(id: string): Promise<SwapRequest | null>;
  createSwap(swap: SwapRequest): Promise<SwapRequest>;
  deleteSwap(id: string): Promise<void>;

  listMatches(): Promise<SwapMatch[]>;
  getMatchById(id: string): Promise<SwapMatch | null>;

  /**
   * Atomically saves newly confirmed matches and marks all participating swaps as `matched`.
   */
  applyNewMatches(matches: SwapMatch[], updatedSwaps: SwapRequest[]): Promise<void>;

  /**
   * Atomically marks a match and its participating swaps as `completed`.
   */
  completeMatch(match: SwapMatch, updatedSwaps: SwapRequest[]): Promise<void>;

  /**
   * Atomically deletes a confirmed match and reopens its participating swaps to `open`.
   */
  dissolveMatch(matchId: string, reopenedSwaps: SwapRequest[]): Promise<void>;

  /**
   * Atomically deletes a swap, and optionally dissolves a confirmed match and reopens remaining members.
   */
  deleteSwapAndDissolveMatch(
    swapId: string,
    dissolvedMatchId: string | undefined,
    reopenedSwaps: SwapRequest[]
  ): Promise<void>;

  /**
   * Atomically replaces all `confirmed` matches with a newly computed set and updates active swaps.
   * Never touches `completed` matches or `completed` swaps.
   */
  replaceConfirmedMatches(
    oldConfirmedMatchIds: string[],
    newMatches: SwapMatch[],
    updatedSwaps: SwapRequest[]
  ): Promise<void>;
}
