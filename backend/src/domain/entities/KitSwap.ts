import { GenderFit } from './Product';

export type SwapGenderFit = GenderFit;

export type SwapRequestStatus = 'open' | 'matched' | 'completed';

export type SwapMatchStatus = 'confirmed' | 'completed';

export interface SwapRequest {
  id: string;
  memberName: string;
  productId: string;
  productName: string;
  genderFit: SwapGenderFit;
  haveSize: string;
  wantSize: string;
  notes?: string;
  status: SwapRequestStatus;
  matchId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SwapTransferStep {
  fromSwapId: string;
  fromMemberName: string;
  toSwapId: string;
  toMemberName: string;
  size: string;
}

export interface SwapMatch {
  id: string;
  productId: string;
  productName: string;
  genderFit: SwapGenderFit;
  cycleLength: 2 | 3;
  swapIds: string[];
  transfers: SwapTransferStep[];
  participantNotes?: Array<{
    swapId: string;
    memberName: string;
    notes: string;
  }>;
  status: SwapMatchStatus;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

export interface PublicSwapsBoard {
  openSwaps: SwapRequest[];
  confirmedMatches: SwapMatch[];
}

export interface AdminSwapsBoard extends PublicSwapsBoard {
  completedMatches: SwapMatch[];
  completedSwaps: SwapRequest[];
}

export interface CreateSwapCommand {
  memberName: string;
  productId: string;
  genderFit?: SwapGenderFit;
  haveSize: string;
  wantSize: string;
  notes?: string;
}

export interface CreateSwapResult {
  swap: SwapRequest;
  createdMatches: SwapMatch[];
}

export interface CompleteSwapMatchResult {
  match: SwapMatch;
  swaps: SwapRequest[];
}

export interface DissolveSwapMatchResult {
  dissolvedMatchId: string;
  reopenedSwaps: SwapRequest[];
}

export interface DeleteSwapResult {
  deletedSwapId: string;
  dissolvedMatchId?: string;
  reopenedSwaps: SwapRequest[];
}

export interface RecalculateSwapsResult {
  openSwaps: SwapRequest[];
  confirmedMatches: SwapMatch[];
  totalMatchedSwaps: number;
  matchCount: number;
}

export function parseGenderFromSwapSize(sizeString: string): {
  gender: SwapGenderFit;
  rawSize: string;
} {
  const trimmed = sizeString.trim();
  const lower = trimmed.toLowerCase();
  if (lower.startsWith("men's ") || lower.startsWith('mens ')) {
    return {
      gender: 'men',
      rawSize: trimmed.replace(/^(men's|mens)\s+/i, '').trim().toUpperCase(),
    };
  }
  if (lower.startsWith("women's ") || lower.startsWith('womens ')) {
    return {
      gender: 'women',
      rawSize: trimmed.replace(/^(women's|womens)\s+/i, '').trim().toUpperCase(),
    };
  }
  return { gender: 'unisex', rawSize: trimmed.toUpperCase() };
}

export function formatCanonicalSwapSize(size: string, genderFit: SwapGenderFit): string {
  const parsed = parseGenderFromSwapSize(size);
  if (genderFit === 'men') {
    return `Men's ${parsed.rawSize}`;
  }
  if (genderFit === 'women') {
    return `Women's ${parsed.rawSize}`;
  }
  return parsed.rawSize;
}
