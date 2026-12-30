import { describe, it, expect, beforeEach } from 'vitest';
import {
  CompleteSwapMatchUseCase,
  CreateSwapUseCase,
  DeleteSwapUseCase,
  DissolveSwapMatchUseCase,
  ListAdminSwapsUseCase,
  ListPublicSwapsUseCase,
  RecalculateSwapMatchesUseCase,
  SwapValidationError,
} from './SwapsUseCases';
import { SwapMatch, SwapRequest } from '../entities/KitSwap';
import { Product } from '../entities/Product';
import { SwapRepositoryOutboundPort } from '../ports/outbound/SwapRepositoryOutboundPort';
import { ProductRepositoryOutboundPort } from '../ports/outbound/ProductRepositoryOutboundPort';

class InMemorySwapRepo implements SwapRepositoryOutboundPort {
  swaps = new Map<string, SwapRequest>();
  matches = new Map<string, SwapMatch>();

  async listSwaps(): Promise<SwapRequest[]> {
    return Array.from(this.swaps.values()).map((s) => ({ ...s }));
  }

  async getSwapById(id: string): Promise<SwapRequest | null> {
    const found = this.swaps.get(id);
    return found ? { ...found } : null;
  }

  async createSwap(swap: SwapRequest): Promise<SwapRequest> {
    this.swaps.set(swap.id, { ...swap });
    return { ...swap };
  }

  async deleteSwap(id: string): Promise<void> {
    this.swaps.delete(id);
  }

  async listMatches(): Promise<SwapMatch[]> {
    return Array.from(this.matches.values()).map((m) => ({ ...m }));
  }

  async getMatchById(id: string): Promise<SwapMatch | null> {
    const found = this.matches.get(id);
    return found ? { ...found } : null;
  }

  async applyNewMatches(matches: SwapMatch[], updatedSwaps: SwapRequest[]): Promise<void> {
    for (const m of matches) {
      this.matches.set(m.id, { ...m });
    }
    for (const s of updatedSwaps) {
      this.swaps.set(s.id, { ...s });
    }
  }

  async completeMatch(match: SwapMatch, updatedSwaps: SwapRequest[]): Promise<void> {
    this.matches.set(match.id, { ...match });
    for (const s of updatedSwaps) {
      this.swaps.set(s.id, { ...s });
    }
  }

  async dissolveMatch(matchId: string, reopenedSwaps: SwapRequest[]): Promise<void> {
    this.matches.delete(matchId);
    for (const s of reopenedSwaps) {
      this.swaps.set(s.id, { ...s });
    }
  }

  async deleteSwapAndDissolveMatch(
    swapId: string,
    dissolvedMatchId: string | undefined,
    reopenedSwaps: SwapRequest[]
  ): Promise<void> {
    this.swaps.delete(swapId);
    if (dissolvedMatchId) {
      this.matches.delete(dissolvedMatchId);
    }
    for (const s of reopenedSwaps) {
      this.swaps.set(s.id, { ...s });
    }
  }

  async replaceConfirmedMatches(
    oldConfirmedMatchIds: string[],
    newMatches: SwapMatch[],
    updatedSwaps: SwapRequest[]
  ): Promise<void> {
    for (const id of oldConfirmedMatchIds) {
      this.matches.delete(id);
    }
    for (const m of newMatches) {
      this.matches.set(m.id, { ...m });
    }
    for (const s of updatedSwaps) {
      this.swaps.set(s.id, { ...s });
    }
  }
}

class InMemoryProductRepo implements ProductRepositoryOutboundPort {
  products = new Map<string, Product>();

  async getAllProducts(): Promise<Product[]> {
    return Array.from(this.products.values());
  }

  async getPublishedProducts(): Promise<Product[]> {
    return Array.from(this.products.values()).filter((p) => p.isPublished);
  }

  async getProductById(id: string): Promise<Product | null> {
    return this.products.get(id) ?? null;
  }

  async saveProduct(
    product: Omit<Product, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ): Promise<Product> {
    const now = new Date().toISOString();
    const saved: Product = {
      ...product,
      id: product.id || 'prod-new',
      createdAt: now,
      updatedAt: now,
    };
    this.products.set(saved.id, saved);
    return saved;
  }

  async deleteProduct(id: string): Promise<boolean> {
    return this.products.delete(id);
  }
}

describe('SwapsUseCases', () => {
  let swapRepo: InMemorySwapRepo;
  let productRepo: InMemoryProductRepo;
  let createSwap: CreateSwapUseCase;
  let listPublicSwaps: ListPublicSwapsUseCase;
  let listAdminSwaps: ListAdminSwapsUseCase;
  let completeMatch: CompleteSwapMatchUseCase;
  let dissolveMatch: DissolveSwapMatchUseCase;
  let deleteSwap: DeleteSwapUseCase;
  let recalculateMatches: RecalculateSwapMatchesUseCase;

  beforeEach(() => {
    swapRepo = new InMemorySwapRepo();
    productRepo = new InMemoryProductRepo();
    productRepo.products.set('jacket-1', {
      id: 'jacket-1',
      name: 'PRRC Club Running Jacket',
      description: 'Lightweight custom running jacket',
      price: 45,
      imageUrl: '/jacket.png',
      sizes: [
        "Men's S",
        "Men's M",
        "Men's L",
        "Men's XL",
        "Women's XS",
        "Women's S",
        "Women's M",
        "Women's L",
      ],
      isPublished: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    productRepo.products.set('draft-item', {
      id: 'draft-item',
      name: 'Draft Unpublished Vest',
      description: 'Not published yet',
      price: 20,
      imageUrl: '/vest.png',
      sizes: ['S', 'M', 'L'],
      isPublished: false,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });

    createSwap = new CreateSwapUseCase(swapRepo, productRepo);
    listPublicSwaps = new ListPublicSwapsUseCase(swapRepo);
    listAdminSwaps = new ListAdminSwapsUseCase(swapRepo);
    completeMatch = new CompleteSwapMatchUseCase(swapRepo);
    dissolveMatch = new DissolveSwapMatchUseCase(swapRepo);
    deleteSwap = new DeleteSwapUseCase(swapRepo);
    recalculateMatches = new RecalculateSwapMatchesUseCase(swapRepo);
  });

  describe('CreateSwapUseCase validation', () => {
    it('rejects empty member name', async () => {
      await expect(
        createSwap.execute({
          memberName: '   ',
          productId: 'jacket-1',
          genderFit: 'men',
          haveSize: "Men's XL",
          wantSize: "Men's L",
        })
      ).rejects.toThrow(SwapValidationError);
    });

    it('rejects unpublished or unknown products with 404', async () => {
      await expect(
        createSwap.execute({
          memberName: 'Joe',
          productId: 'draft-item',
          genderFit: 'unisex',
          haveSize: 'L',
          wantSize: 'M',
        })
      ).rejects.toMatchObject({ statusCode: 404 });
    });

    it('rejects identical haveSize and wantSize', async () => {
      await expect(
        createSwap.execute({
          memberName: 'Joe',
          productId: 'jacket-1',
          genderFit: 'men',
          haveSize: "Men's L",
          wantSize: "Men's L",
        })
      ).rejects.toThrow(/different/i);
    });

    it('rejects cross-gender size mismatch', async () => {
      await expect(
        createSwap.execute({
          memberName: 'Joe',
          productId: 'jacket-1',
          genderFit: 'men',
          haveSize: "Men's L",
          wantSize: "Women's M",
        })
      ).rejects.toThrow(/selected fit/i);
    });

    it('rejects sizes that do not exist on the product', async () => {
      await expect(
        createSwap.execute({
          memberName: 'Joe',
          productId: 'jacket-1',
          genderFit: 'men',
          haveSize: "Men's XXL",
          wantSize: "Men's L",
        })
      ).rejects.toThrow(/not a valid size/i);
    });
  });

  describe('Auto-matching and stability invariants', () => {
    it('auto-confirms a 3-way swap immediately and never reshuffles it when new swaps arrive', async () => {
      const joeRes = await createSwap.execute({
        memberName: 'Joe',
        productId: 'jacket-1',
        genderFit: 'men',
        haveSize: "Men's XL",
        wantSize: "Men's L",
        notes: 'Tuesday runs',
      });
      expect(joeRes.createdMatches).toHaveLength(0);
      expect(joeRes.swap.status).toBe('open');

      const peteRes = await createSwap.execute({
        memberName: 'Pete',
        productId: 'jacket-1',
        genderFit: 'men',
        haveSize: "Men's L",
        wantSize: "Men's M",
      });
      expect(peteRes.createdMatches).toHaveLength(0);

      const samRes = await createSwap.execute({
        memberName: 'Sam',
        productId: 'jacket-1',
        genderFit: 'men',
        haveSize: "Men's M",
        wantSize: "Men's XL",
      });
      expect(samRes.createdMatches).toHaveLength(1);
      expect(samRes.swap.status).toBe('matched');
      const confirmedMatchId = samRes.createdMatches[0].id;
      expect(samRes.createdMatches[0].cycleLength).toBe(3);

      // Now Alex adds L -> XL (which WOULD pair with Joe if existing matches were reshuffled!)
      const alexRes = await createSwap.execute({
        memberName: 'Alex',
        productId: 'jacket-1',
        genderFit: 'men',
        haveSize: "Men's L",
        wantSize: "Men's XL",
      });
      expect(alexRes.createdMatches).toHaveLength(0);
      expect(alexRes.swap.status).toBe('open');

      // Existing confirmed 3-way match MUST remain intact!
      const board = await listPublicSwaps.execute();
      expect(board.confirmedMatches).toHaveLength(1);
      expect(board.confirmedMatches[0].id).toBe(confirmedMatchId);
      expect(board.openSwaps.map((s) => s.memberName)).toEqual(['Alex']);
    });

    it('keeps Men and Women swaps completely isolated', async () => {
      await createSwap.execute({
        memberName: 'Joe',
        productId: 'jacket-1',
        genderFit: 'men',
        haveSize: "Men's L",
        wantSize: "Men's M",
      });
      const mayaRes = await createSwap.execute({
        memberName: 'Maya',
        productId: 'jacket-1',
        genderFit: 'women',
        haveSize: "Women's M",
        wantSize: "Women's L",
      });
      expect(mayaRes.createdMatches).toHaveLength(0);

      const board = await listPublicSwaps.execute();
      expect(board.openSwaps).toHaveLength(2);
      expect(board.confirmedMatches).toHaveLength(0);
    });
  });

  describe('Admin lifecycle: complete, dissolve, delete, recalculate', () => {
    it('completes a confirmed match and hides it from public board while keeping it in admin history', async () => {
      await createSwap.execute({
        memberName: 'Joe',
        productId: 'jacket-1',
        genderFit: 'men',
        haveSize: "Men's XL",
        wantSize: "Men's L",
      });
      const peteRes = await createSwap.execute({
        memberName: 'Pete',
        productId: 'jacket-1',
        genderFit: 'men',
        haveSize: "Men's L",
        wantSize: "Men's XL",
      });
      const matchId = peteRes.createdMatches[0].id;

      const completed = await completeMatch.execute(matchId);
      expect(completed.match.status).toBe('completed');
      expect(completed.match.completedAt).toBeDefined();
      expect(completed.swaps.every((s) => s.status === 'completed')).toBe(true);

      const publicBoard = await listPublicSwaps.execute();
      expect(publicBoard.confirmedMatches).toHaveLength(0);
      expect(publicBoard.openSwaps).toHaveLength(0);

      const adminBoard = await listAdminSwaps.execute();
      expect(adminBoard.completedMatches).toHaveLength(1);
      expect(adminBoard.completedSwaps).toHaveLength(2);

      // Completing again or dissolving a completed match fails with 409
      await expect(completeMatch.execute(matchId)).rejects.toMatchObject({ statusCode: 409 });
      await expect(dissolveMatch.execute(matchId)).rejects.toMatchObject({ statusCode: 409 });
    });

    it('dissolves a confirmed match without auto-recalculating, and recalculates on admin command', async () => {
      await createSwap.execute({
        memberName: 'Joe',
        productId: 'jacket-1',
        genderFit: 'men',
        haveSize: "Men's XL",
        wantSize: "Men's L",
      });
      const peteRes = await createSwap.execute({
        memberName: 'Pete',
        productId: 'jacket-1',
        genderFit: 'men',
        haveSize: "Men's L",
        wantSize: "Men's XL",
      });
      const matchId = peteRes.createdMatches[0].id;

      const dissolved = await dissolveMatch.execute(matchId);
      expect(dissolved.dissolvedMatchId).toBe(matchId);
      expect(dissolved.reopenedSwaps).toHaveLength(2);
      expect(dissolved.reopenedSwaps.every((s) => s.status === 'open' && !s.matchId)).toBe(true);

      // Public board shows both as open and 0 confirmed matches
      const afterDissolve = await listPublicSwaps.execute();
      expect(afterDissolve.confirmedMatches).toHaveLength(0);
      expect(afterDissolve.openSwaps).toHaveLength(2);

      // Admin clicks Recalculate Matches -> re-pairs them!
      const recalc = await recalculateMatches.execute();
      expect(recalc.matchCount).toBe(1);
      expect(recalc.totalMatchedSwaps).toBe(2);
      expect(recalc.openSwaps).toHaveLength(0);
    });

    it('deleting a swap inside a confirmed match dissolves the match and reopens siblings', async () => {
      const joeRes = await createSwap.execute({
        memberName: 'Joe',
        productId: 'jacket-1',
        genderFit: 'men',
        haveSize: "Men's XL",
        wantSize: "Men's L",
      });
      const peteRes = await createSwap.execute({
        memberName: 'Pete',
        productId: 'jacket-1',
        genderFit: 'men',
        haveSize: "Men's L",
        wantSize: "Men's XL",
      });
      const matchId = peteRes.createdMatches[0].id;

      const delRes = await deleteSwap.execute(joeRes.swap.id);
      expect(delRes.deletedSwapId).toBe(joeRes.swap.id);
      expect(delRes.dissolvedMatchId).toBe(matchId);
      expect(delRes.reopenedSwaps.map((s) => s.memberName)).toEqual(['Pete']);
      expect(delRes.reopenedSwaps[0].status).toBe('open');
      expect(delRes.reopenedSwaps[0].matchId).toBeUndefined();

      const board = await listPublicSwaps.execute();
      expect(board.confirmedMatches).toHaveLength(0);
      expect(board.openSwaps.map((s) => s.memberName)).toEqual(['Pete']);
    });

    it('recalculate re-optimises active swaps while leaving completed swaps untouched', async () => {
      // 1. Create and complete a 2-way match (should NEVER be touched by recalculate)
      await createSwap.execute({
        memberName: 'Done1',
        productId: 'jacket-1',
        genderFit: 'women',
        haveSize: "Women's S",
        wantSize: "Women's M",
      });
      const done2 = await createSwap.execute({
        memberName: 'Done2',
        productId: 'jacket-1',
        genderFit: 'women',
        haveSize: "Women's M",
        wantSize: "Women's S",
      });
      await completeMatch.execute(done2.createdMatches[0].id);

      // 2. Create an active 2-way match (A: XL->L, D: L->XL), then add B(L->M) and C(M->XL)
      // Initially A+D locked as 2-way (2 people matched), B & C are open.
      await createSwap.execute({
        memberName: 'A',
        productId: 'jacket-1',
        genderFit: 'men',
        haveSize: "Men's XL",
        wantSize: "Men's L",
      });
      await createSwap.execute({
        memberName: 'D',
        productId: 'jacket-1',
        genderFit: 'men',
        haveSize: "Men's L",
        wantSize: "Men's XL",
      });
      await createSwap.execute({
        memberName: 'B',
        productId: 'jacket-1',
        genderFit: 'men',
        haveSize: "Men's L",
        wantSize: "Men's M",
      });
      await createSwap.execute({
        memberName: 'C',
        productId: 'jacket-1',
        genderFit: 'men',
        haveSize: "Men's M",
        wantSize: "Men's XL",
      });

      const beforeRecalc = await listPublicSwaps.execute();
      expect(beforeRecalc.confirmedMatches).toHaveLength(1);
      expect(beforeRecalc.confirmedMatches[0].cycleLength).toBe(2);
      expect(beforeRecalc.openSwaps).toHaveLength(2);

      // 3. Admin triggers Recalculate -> re-pools A, D, B, C and forms the 3-way (A, B, C) matching 3 people instead of 2!
      const recalc = await recalculateMatches.execute();
      expect(recalc.matchCount).toBe(1);
      expect(recalc.totalMatchedSwaps).toBe(3);
      expect(recalc.confirmedMatches[0].cycleLength).toBe(3);
      expect(recalc.openSwaps.map((s) => s.memberName)).toEqual(['D']);

      // 4. Completed match is completely untouched!
      const adminBoard = await listAdminSwaps.execute();
      expect(adminBoard.completedMatches).toHaveLength(1);
      expect(adminBoard.completedSwaps).toHaveLength(2);
    });
  });
});
