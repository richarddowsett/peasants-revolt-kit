import crypto from 'crypto';
import {
  AdminSwapsBoard,
  CompleteSwapMatchResult,
  CreateSwapCommand,
  CreateSwapResult,
  DeleteSwapResult,
  DissolveSwapMatchResult,
  formatCanonicalSwapSize,
  parseGenderFromSwapSize,
  PublicSwapsBoard,
  RecalculateSwapsResult,
  SwapGenderFit,
  SwapMatch,
  SwapRequest,
} from '../entities/KitSwap';
import { Product } from '../entities/Product';
import {
  CompleteSwapMatchInboundPort,
  CreateSwapInboundPort,
  DeleteSwapInboundPort,
  DissolveSwapMatchInboundPort,
  ListAdminSwapsInboundPort,
  ListPublicSwapsInboundPort,
  RecalculateSwapMatchesInboundPort,
} from '../ports/inbound/SwapInboundPorts';
import { ProductRepositoryOutboundPort } from '../ports/outbound/ProductRepositoryOutboundPort';
import { SwapRepositoryOutboundPort } from '../ports/outbound/SwapRepositoryOutboundPort';
import { findSwapMatches } from '../utils/swapMatcher';

export class SwapValidationError extends Error {
  constructor(
    message: string,
    public readonly statusCode: 400 | 404 | 409 = 400
  ) {
    super(message);
    this.name = 'SwapValidationError';
  }
}

export function isSwapValidationError(err: unknown): err is SwapValidationError {
  return err instanceof SwapValidationError;
}

const VALID_GENDERS: SwapGenderFit[] = ['men', 'women', 'unisex'];
const MAX_MEMBER_NAME_LENGTH = 80;
const MAX_NOTES_LENGTH = 240;

function generateSwapId(): string {
  return `SWP-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

function sortByCreatedDesc<T extends { createdAt: string; id: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const cmp = b.createdAt.localeCompare(a.createdAt);
    return cmp !== 0 ? cmp : b.id.localeCompare(a.id);
  });
}

function sortByCreatedAsc<T extends { createdAt: string; id: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const cmp = a.createdAt.localeCompare(b.createdAt);
    return cmp !== 0 ? cmp : a.id.localeCompare(b.id);
  });
}

export function getAllowedSizesByGender(product: Product): Record<SwapGenderFit, Set<string>> {
  const byFit: Record<SwapGenderFit, Set<string>> = {
    men: new Set<string>(),
    women: new Set<string>(),
    unisex: new Set<string>(),
  };

  if (Array.isArray(product.sizeGuideRows) && product.sizeGuideRows.length > 0) {
    for (const row of product.sizeGuideRows) {
      if (!row.size || !row.size.trim()) continue;
      const fit: SwapGenderFit = row.gender || 'unisex';
      byFit[fit].add(formatCanonicalSwapSize(row.size, fit));
    }
  }

  if (Array.isArray(product.sizes)) {
    for (const raw of product.sizes) {
      if (!raw || !raw.trim()) continue;
      const { gender } = parseGenderFromSwapSize(raw);
      byFit[gender].add(formatCanonicalSwapSize(raw, gender));
    }
  }

  return byFit;
}

export class ListPublicSwapsUseCase implements ListPublicSwapsInboundPort {
  constructor(private swapRepo: SwapRepositoryOutboundPort) {}

  async execute(): Promise<PublicSwapsBoard> {
    const [allSwaps, allMatches] = await Promise.all([
      this.swapRepo.listSwaps(),
      this.swapRepo.listMatches(),
    ]);

    const openSwaps = sortByCreatedAsc(allSwaps.filter((s) => s.status === 'open'));
    const confirmedMatches = sortByCreatedDesc(
      allMatches.filter((m) => m.status === 'confirmed')
    );

    return { openSwaps, confirmedMatches };
  }
}

export class ListAdminSwapsUseCase implements ListAdminSwapsInboundPort {
  constructor(private swapRepo: SwapRepositoryOutboundPort) {}

  async execute(): Promise<AdminSwapsBoard> {
    const [allSwaps, allMatches] = await Promise.all([
      this.swapRepo.listSwaps(),
      this.swapRepo.listMatches(),
    ]);

    const openSwaps = sortByCreatedAsc(allSwaps.filter((s) => s.status === 'open'));
    const confirmedMatches = sortByCreatedDesc(
      allMatches.filter((m) => m.status === 'confirmed')
    );
    const completedMatches = sortByCreatedDesc(
      allMatches.filter((m) => m.status === 'completed')
    );
    const completedSwaps = sortByCreatedDesc(
      allSwaps.filter((s) => s.status === 'completed')
    );

    return {
      openSwaps,
      confirmedMatches,
      completedMatches,
      completedSwaps,
    };
  }
}

export class CreateSwapUseCase implements CreateSwapInboundPort {
  constructor(
    private swapRepo: SwapRepositoryOutboundPort,
    private productRepo: ProductRepositoryOutboundPort
  ) {}

  async execute(command: CreateSwapCommand): Promise<CreateSwapResult> {
    const memberName = (command.memberName || '').trim();
    if (!memberName) {
      throw new SwapValidationError('Please enter your name.', 400);
    }
    if (memberName.length > MAX_MEMBER_NAME_LENGTH) {
      throw new SwapValidationError(
        `Name must be ${MAX_MEMBER_NAME_LENGTH} characters or fewer.`,
        400
      );
    }

    const productId = (command.productId || '').trim();
    if (!productId) {
      throw new SwapValidationError('Please select a kit item.', 400);
    }

    const rawHave = (command.haveSize || '').trim();
    const rawWant = (command.wantSize || '').trim();
    if (!rawHave) {
      throw new SwapValidationError('Please select the size you currently have.', 400);
    }
    if (!rawWant) {
      throw new SwapValidationError('Please select the size you want.', 400);
    }

    const notes = command.notes ? command.notes.trim() : '';
    if (notes.length > MAX_NOTES_LENGTH) {
      throw new SwapValidationError(
        `Notes must be ${MAX_NOTES_LENGTH} characters or fewer.`,
        400
      );
    }

    const product = await this.productRepo.getProductById(productId);
    if (!product || !product.isPublished) {
      throw new SwapValidationError(
        'Selected kit item could not be found in the published catalogue.',
        404
      );
    }

    const parsedHave = parseGenderFromSwapSize(rawHave);
    const parsedWant = parseGenderFromSwapSize(rawWant);

    let genderFit: SwapGenderFit;
    if (command.genderFit) {
      if (!VALID_GENDERS.includes(command.genderFit)) {
        throw new SwapValidationError('Invalid fit selection.', 400);
      }
      genderFit = command.genderFit;
      if (parsedHave.gender !== 'unisex' && parsedHave.gender !== genderFit) {
        throw new SwapValidationError(
          'The size you have does not match the selected fit.',
          400
        );
      }
      if (parsedWant.gender !== 'unisex' && parsedWant.gender !== genderFit) {
        throw new SwapValidationError(
          'The size you want does not match the selected fit.',
          400
        );
      }
    } else {
      if (parsedHave.gender !== parsedWant.gender) {
        throw new SwapValidationError(
          'Both sizes must belong to the same fit (e.g. both Men\'s or both Women\'s).',
          400
        );
      }
      genderFit = parsedHave.gender;
    }

    const haveSize = formatCanonicalSwapSize(rawHave, genderFit);
    const wantSize = formatCanonicalSwapSize(rawWant, genderFit);

    if (haveSize === wantSize) {
      throw new SwapValidationError(
        'The size you want must be different from the size you have.',
        400
      );
    }

    const allowedByFit = getAllowedSizesByGender(product);
    const allowedForFit = allowedByFit[genderFit];
    const totalProductSizes =
      allowedByFit.men.size + allowedByFit.women.size + allowedByFit.unisex.size;

    if (totalProductSizes > 0) {
      if (allowedForFit.size === 0) {
        throw new SwapValidationError(
          `${product.name} is not available in the selected fit.`,
          400
        );
      }
      if (!allowedForFit.has(haveSize)) {
        throw new SwapValidationError(
          `"${haveSize}" is not a valid size for ${product.name}.`,
          400
        );
      }
      if (!allowedForFit.has(wantSize)) {
        throw new SwapValidationError(
          `"${wantSize}" is not a valid size for ${product.name}.`,
          400
        );
      }
    }

    const nowIso = new Date().toISOString();
    const newSwap: SwapRequest = {
      id: generateSwapId(),
      memberName,
      productId: product.id,
      productName: product.name,
      genderFit,
      haveSize,
      wantSize,
      ...(notes ? { notes } : {}),
      status: 'open',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const persistedSwap = await this.swapRepo.createSwap(newSwap);

    // Run matching ONLY across currently `open` swaps in the same `(productId, genderFit)` bucket.
    // Existing confirmed matches are NEVER modified or reshuffled when new swaps arrive.
    const allSwaps = await this.swapRepo.listSwaps();
    const candidateOpenSwaps = allSwaps.filter(
      (s) =>
        s.status === 'open' &&
        s.productId === persistedSwap.productId &&
        s.genderFit === persistedSwap.genderFit
    );

    if (!candidateOpenSwaps.some((s) => s.id === persistedSwap.id)) {
      candidateOpenSwaps.push(persistedSwap);
    }

    const { matches: newMatches } = findSwapMatches(candidateOpenSwaps, {
      nowIso: new Date().toISOString(),
    });

    if (newMatches.length === 0) {
      return {
        swap: persistedSwap,
        createdMatches: [],
      };
    }

    const matchBySwapId = new Map<string, SwapMatch>();
    for (const match of newMatches) {
      for (const swapId of match.swapIds) {
        matchBySwapId.set(swapId, match);
      }
    }

    const updatedSwaps: SwapRequest[] = [];
    for (const candidate of candidateOpenSwaps) {
      const assignedMatch = matchBySwapId.get(candidate.id);
      if (assignedMatch) {
        updatedSwaps.push({
          ...candidate,
          status: 'matched',
          matchId: assignedMatch.id,
          updatedAt: assignedMatch.updatedAt,
        });
      }
    }

    await this.swapRepo.applyNewMatches(newMatches, updatedSwaps);

    const updatedSelf =
      updatedSwaps.find((s) => s.id === persistedSwap.id) ?? persistedSwap;

    return {
      swap: updatedSelf,
      createdMatches: newMatches,
    };
  }
}

export class CompleteSwapMatchUseCase implements CompleteSwapMatchInboundPort {
  constructor(private swapRepo: SwapRepositoryOutboundPort) {}

  async execute(matchId: string): Promise<CompleteSwapMatchResult> {
    const trimmedId = (matchId || '').trim();
    if (!trimmedId) {
      throw new SwapValidationError('Match ID is required.', 400);
    }

    const existingMatch = await this.swapRepo.getMatchById(trimmedId);
    if (!existingMatch) {
      throw new SwapValidationError(`Swap match "${trimmedId}" not found.`, 404);
    }

    if (existingMatch.status === 'completed') {
      throw new SwapValidationError('This swap match is already completed.', 409);
    }

    const nowIso = new Date().toISOString();
    const completedMatch: SwapMatch = {
      ...existingMatch,
      status: 'completed',
      completedAt: nowIso,
      updatedAt: nowIso,
    };

    const allSwaps = await this.swapRepo.listSwaps();
    const memberIds = new Set(existingMatch.swapIds);
    const updatedSwaps: SwapRequest[] = allSwaps
      .filter((s) => memberIds.has(s.id))
      .map((s) => ({
        ...s,
        status: 'completed',
        matchId: completedMatch.id,
        updatedAt: nowIso,
      }));

    await this.swapRepo.completeMatch(completedMatch, updatedSwaps);

    return {
      match: completedMatch,
      swaps: updatedSwaps,
    };
  }
}

export class DissolveSwapMatchUseCase implements DissolveSwapMatchInboundPort {
  constructor(private swapRepo: SwapRepositoryOutboundPort) {}

  async execute(matchId: string): Promise<DissolveSwapMatchResult> {
    const trimmedId = (matchId || '').trim();
    if (!trimmedId) {
      throw new SwapValidationError('Match ID is required.', 400);
    }

    const existingMatch = await this.swapRepo.getMatchById(trimmedId);
    if (!existingMatch) {
      throw new SwapValidationError(`Swap match "${trimmedId}" not found.`, 404);
    }

    if (existingMatch.status === 'completed') {
      throw new SwapValidationError(
        'Completed swap matches cannot be dissolved.',
        409
      );
    }

    const nowIso = new Date().toISOString();
    const allSwaps = await this.swapRepo.listSwaps();
    const memberIds = new Set(existingMatch.swapIds);
    const reopenedSwaps: SwapRequest[] = allSwaps
      .filter((s) => memberIds.has(s.id) && s.status !== 'completed')
      .map((s) => {
        const reopened: SwapRequest = {
          ...s,
          status: 'open',
          updatedAt: nowIso,
        };
        delete reopened.matchId;
        return reopened;
      });

    await this.swapRepo.dissolveMatch(trimmedId, reopenedSwaps);

    return {
      dissolvedMatchId: trimmedId,
      reopenedSwaps,
    };
  }
}

export class DeleteSwapUseCase implements DeleteSwapInboundPort {
  constructor(private swapRepo: SwapRepositoryOutboundPort) {}

  async execute(swapId: string): Promise<DeleteSwapResult> {
    const trimmedId = (swapId || '').trim();
    if (!trimmedId) {
      throw new SwapValidationError('Swap ID is required.', 400);
    }

    const existingSwap = await this.swapRepo.getSwapById(trimmedId);
    if (!existingSwap) {
      throw new SwapValidationError(`Swap listing "${trimmedId}" not found.`, 404);
    }

    let dissolvedMatchId: string | undefined;
    let reopenedSwaps: SwapRequest[] = [];

    if (existingSwap.matchId) {
      const existingMatch = await this.swapRepo.getMatchById(existingSwap.matchId);
      if (existingMatch && existingMatch.status === 'confirmed') {
        dissolvedMatchId = existingMatch.id;
        const nowIso = new Date().toISOString();
        const allSwaps = await this.swapRepo.listSwaps();
        const siblingIds = new Set(
          existingMatch.swapIds.filter((id) => id !== trimmedId)
        );
        reopenedSwaps = allSwaps
          .filter((s) => siblingIds.has(s.id) && s.status !== 'completed')
          .map((s) => {
            const reopened: SwapRequest = {
              ...s,
              status: 'open',
              updatedAt: nowIso,
            };
            delete reopened.matchId;
            return reopened;
          });
      }
    }

    await this.swapRepo.deleteSwapAndDissolveMatch(
      trimmedId,
      dissolvedMatchId,
      reopenedSwaps
    );

    return {
      deletedSwapId: trimmedId,
      ...(dissolvedMatchId ? { dissolvedMatchId } : {}),
      reopenedSwaps,
    };
  }
}

export class RecalculateSwapMatchesUseCase implements RecalculateSwapMatchesInboundPort {
  constructor(private swapRepo: SwapRepositoryOutboundPort) {}

  async execute(): Promise<RecalculateSwapsResult> {
    const [allSwaps, allMatches] = await Promise.all([
      this.swapRepo.listSwaps(),
      this.swapRepo.listMatches(),
    ]);

    const oldConfirmedMatchIds = allMatches
      .filter((m) => m.status === 'confirmed')
      .map((m) => m.id);

    const nowIso = new Date().toISOString();

    // Re-pool all active (`open` + `matched`) swaps; never touch `completed` swaps
    const activePool: SwapRequest[] = allSwaps
      .filter((s) => s.status !== 'completed')
      .map((s) => {
        const reset: SwapRequest = {
          ...s,
          status: 'open',
          updatedAt: nowIso,
        };
        delete reset.matchId;
        return reset;
      });

    const { matches: newMatches } = findSwapMatches(activePool, { nowIso });

    const matchBySwapId = new Map<string, SwapMatch>();
    for (const m of newMatches) {
      for (const sid of m.swapIds) {
        matchBySwapId.set(sid, m);
      }
    }

    const updatedActiveSwaps: SwapRequest[] = activePool.map((s) => {
      const assigned = matchBySwapId.get(s.id);
      if (assigned) {
        return {
          ...s,
          status: 'matched',
          matchId: assigned.id,
          updatedAt: nowIso,
        };
      }
      return s;
    });

    await this.swapRepo.replaceConfirmedMatches(
      oldConfirmedMatchIds,
      newMatches,
      updatedActiveSwaps
    );

    const openSwaps = sortByCreatedAsc(
      updatedActiveSwaps.filter((s) => s.status === 'open')
    );

    return {
      openSwaps,
      confirmedMatches: newMatches,
      totalMatchedSwaps: matchBySwapId.size,
      matchCount: newMatches.length,
    };
  }
}
