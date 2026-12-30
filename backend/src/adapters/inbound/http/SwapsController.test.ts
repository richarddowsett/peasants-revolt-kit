import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Request, Response } from 'express';
import { SwapsController } from './SwapsController';
import {
  CompleteSwapMatchInboundPort,
  CreateSwapInboundPort,
  DeleteSwapInboundPort,
  DissolveSwapMatchInboundPort,
  ListAdminSwapsInboundPort,
  ListPublicSwapsInboundPort,
  RecalculateSwapMatchesInboundPort,
} from '../../../domain/ports/inbound/SwapInboundPorts';
import { ErrorAlertOutboundPort } from '../../../domain/ports/outbound/ErrorAlertOutboundPort';
import { SwapValidationError } from '../../../domain/usecases/SwapsUseCases';

function createMockRes() {
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  };
  return res as unknown as Response & {
    status: ReturnType<typeof vi.fn>;
    json: ReturnType<typeof vi.fn>;
  };
}

describe('SwapsController', () => {
  let listPublic: ListPublicSwapsInboundPort;
  let listAdmin: ListAdminSwapsInboundPort;
  let createSwap: CreateSwapInboundPort;
  let completeMatch: CompleteSwapMatchInboundPort;
  let dissolveMatch: DissolveSwapMatchInboundPort;
  let deleteSwap: DeleteSwapInboundPort;
  let recalculate: RecalculateSwapMatchesInboundPort;
  let errorAlert: ErrorAlertOutboundPort;
  let controller: SwapsController;

  beforeEach(() => {
    listPublic = { execute: vi.fn().mockResolvedValue({ openSwaps: [], confirmedMatches: [] }) };
    listAdmin = {
      execute: vi.fn().mockResolvedValue({
        openSwaps: [],
        confirmedMatches: [],
        completedMatches: [],
        completedSwaps: [],
      }),
    };
    createSwap = { execute: vi.fn() };
    completeMatch = { execute: vi.fn() };
    dissolveMatch = { execute: vi.fn() };
    deleteSwap = { execute: vi.fn() };
    recalculate = { execute: vi.fn() };
    errorAlert = { reportError: vi.fn().mockResolvedValue({ logged: true, emailSent: false }) };

    controller = new SwapsController(
      listPublic,
      listAdmin,
      createSwap,
      completeMatch,
      dissolveMatch,
      deleteSwap,
      recalculate,
      errorAlert
    );
  });

  it('GET /api/swaps returns public board', async () => {
    const res = createMockRes();
    await controller.listPublicSwaps({} as Request, res);
    expect(res.json).toHaveBeenCalledWith({ openSwaps: [], confirmedMatches: [] });
  });

  it('POST /api/swaps returns 201 on valid creation', async () => {
    const payload = { swap: { id: 'SWP-1' }, createdMatches: [] };
    vi.mocked(createSwap.execute).mockResolvedValue(payload as never);
    const res = createMockRes();

    await controller.createSwap({ body: { memberName: 'Joe' } } as Request, res);
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith(payload);
  });

  it('POST /api/swaps returns validation status without alerting on SwapValidationError', async () => {
    vi.mocked(createSwap.execute).mockRejectedValue(
      new SwapValidationError('Sizes must differ', 400)
    );
    const res = createMockRes();

    await controller.createSwap({ body: {} } as Request, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ error: 'Sizes must differ' });
    expect(errorAlert.reportError).not.toHaveBeenCalled();
  });

  it('POST /api/swaps returns 500 and reports error on unexpected failure', async () => {
    vi.mocked(createSwap.execute).mockRejectedValue(new Error('Firestore unavailable'));
    const res = createMockRes();

    await controller.createSwap({ body: { productId: 'p1' } } as Request, res);
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({ error: 'Firestore unavailable' });
    expect(errorAlert.reportError).toHaveBeenCalledTimes(1);
  });

  it('PATCH /api/admin/swaps/matches/:matchId/complete handles 404 and 409', async () => {
    vi.mocked(completeMatch.execute).mockRejectedValue(
      new SwapValidationError('Match not found', 404)
    );
    const res = createMockRes();
    await controller.completeMatch({ params: { matchId: 'MISSING' } } as unknown as Request, res);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(errorAlert.reportError).not.toHaveBeenCalled();
  });

  it('DELETE /api/admin/swaps/matches/:matchId returns dissolved match payload', async () => {
    vi.mocked(dissolveMatch.execute).mockResolvedValue({
      dissolvedMatchId: 'M1',
      reopenedSwaps: [],
    });
    const res = createMockRes();
    await controller.dissolveMatch({ params: { matchId: 'M1' } } as unknown as Request, res);
    expect(res.json).toHaveBeenCalledWith({ dissolvedMatchId: 'M1', reopenedSwaps: [] });
  });

  it('DELETE /api/admin/swaps/:swapId returns deleted swap payload', async () => {
    vi.mocked(deleteSwap.execute).mockResolvedValue({
      deletedSwapId: 'S1',
      reopenedSwaps: [],
    });
    const res = createMockRes();
    await controller.deleteSwap({ params: { swapId: 'S1' } } as unknown as Request, res);
    expect(res.json).toHaveBeenCalledWith({ deletedSwapId: 'S1', reopenedSwaps: [] });
  });

  it('POST /api/admin/swaps/recalculate returns recalculated results', async () => {
    const result = {
      openSwaps: [],
      confirmedMatches: [],
      totalMatchedSwaps: 0,
      matchCount: 0,
    };
    vi.mocked(recalculate.execute).mockResolvedValue(result);
    const res = createMockRes();
    await controller.recalculateMatches({} as Request, res);
    expect(res.json).toHaveBeenCalledWith(result);
  });
});
