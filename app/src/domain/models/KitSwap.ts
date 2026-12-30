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

export interface CreateSwapPayload {
  memberName: string;
  productId: string;
  genderFit: SwapGenderFit;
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

export function formatGenderFitLabel(fit: SwapGenderFit): string {
  if (fit === 'men') return "Men's Fit";
  if (fit === 'women') return "Women's Fit";
  return 'Unisex Fit';
}

export function formatMatchForWhatsApp(match: SwapMatch): string {
  const header = `PRRC Kit Swap Match (${match.cycleLength}-Way) — ${match.productName} (${formatGenderFitLabel(match.genderFit)})`;
  const steps = match.transfers.map(
    (step, idx) => `${idx + 1}. ${step.fromMemberName} gives ${step.size} → ${step.toMemberName}`
  );
  const notesLines =
    match.participantNotes && match.participantNotes.length > 0
      ? [
          '',
          'Notes:',
          ...match.participantNotes.map((n) => `- ${n.memberName}: ${n.notes}`),
        ]
      : [];

  return [header, ...steps, ...notesLines].join('\n');
}
