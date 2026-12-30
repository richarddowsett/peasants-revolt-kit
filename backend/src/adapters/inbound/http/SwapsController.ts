import { Request, Response } from 'express';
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
import { isSwapValidationError } from '../../../domain/usecases/SwapsUseCases';
import { isErrorAlreadyAlerted } from '../../outbound/observability/ErrorObservabilityAdapter';

export class SwapsController {
  constructor(
    private listPublicSwapsUseCase: ListPublicSwapsInboundPort,
    private listAdminSwapsUseCase: ListAdminSwapsInboundPort,
    private createSwapUseCase: CreateSwapInboundPort,
    private completeSwapMatchUseCase: CompleteSwapMatchInboundPort,
    private dissolveSwapMatchUseCase: DissolveSwapMatchInboundPort,
    private deleteSwapUseCase: DeleteSwapInboundPort,
    private recalculateSwapMatchesUseCase: RecalculateSwapMatchesInboundPort,
    private errorAlertPort?: ErrorAlertOutboundPort
  ) {}

  async listPublicSwaps(_req: Request, res: Response): Promise<void> {
    try {
      const board = await this.listPublicSwapsUseCase.execute();
      res.json(board);
    } catch (err: unknown) {
      const message = (err as Error).message;
      console.error('[Swaps API ERROR] listPublicSwaps failed:', message);
      if (this.errorAlertPort && !isErrorAlreadyAlerted(err)) {
        await this.errorAlertPort.reportError({
          category: 'SYSTEM_ERROR',
          operation: 'GET /api/swaps',
          errorMessage: message,
          stack: (err as Error).stack,
          httpStatus: 500,
        });
      }
      res.status(500).json({ error: message });
    }
  }

  async listAdminSwaps(_req: Request, res: Response): Promise<void> {
    try {
      const board = await this.listAdminSwapsUseCase.execute();
      res.json(board);
    } catch (err: unknown) {
      const message = (err as Error).message;
      console.error('[Swaps API ERROR] listAdminSwaps failed:', message);
      if (this.errorAlertPort && !isErrorAlreadyAlerted(err)) {
        await this.errorAlertPort.reportError({
          category: 'ADMIN_ACTION_FAILURE',
          operation: 'GET /api/admin/swaps',
          errorMessage: message,
          stack: (err as Error).stack,
          httpStatus: 500,
        });
      }
      res.status(500).json({ error: message });
    }
  }

  async createSwap(req: Request, res: Response): Promise<void> {
    try {
      const result = await this.createSwapUseCase.execute(req.body || {});
      res.status(201).json(result);
    } catch (err: unknown) {
      const message = (err as Error).message;
      if (isSwapValidationError(err)) {
        res.status(err.statusCode).json({ error: message });
        return;
      }
      console.error('[Swaps API ERROR] createSwap failed:', message);
      if (this.errorAlertPort && !isErrorAlreadyAlerted(err)) {
        await this.errorAlertPort.reportError({
          category: 'SYSTEM_ERROR',
          operation: 'POST /api/swaps',
          errorMessage: message,
          stack: (err as Error).stack,
          httpStatus: 500,
          metadata: { productId: req.body?.productId },
        });
      }
      res.status(500).json({ error: message });
    }
  }

  async completeMatch(req: Request, res: Response): Promise<void> {
    try {
      const result = await this.completeSwapMatchUseCase.execute(req.params.matchId);
      res.json(result);
    } catch (err: unknown) {
      const message = (err as Error).message;
      if (isSwapValidationError(err)) {
        res.status(err.statusCode).json({ error: message });
        return;
      }
      console.error('[Swaps API ERROR] completeMatch failed:', message);
      if (this.errorAlertPort && !isErrorAlreadyAlerted(err)) {
        await this.errorAlertPort.reportError({
          category: 'ADMIN_ACTION_FAILURE',
          operation: 'PATCH /api/admin/swaps/matches/:matchId/complete',
          errorMessage: message,
          stack: (err as Error).stack,
          httpStatus: 500,
          metadata: { matchId: req.params?.matchId },
        });
      }
      res.status(500).json({ error: message });
    }
  }

  async dissolveMatch(req: Request, res: Response): Promise<void> {
    try {
      const result = await this.dissolveSwapMatchUseCase.execute(req.params.matchId);
      res.json(result);
    } catch (err: unknown) {
      const message = (err as Error).message;
      if (isSwapValidationError(err)) {
        res.status(err.statusCode).json({ error: message });
        return;
      }
      console.error('[Swaps API ERROR] dissolveMatch failed:', message);
      if (this.errorAlertPort && !isErrorAlreadyAlerted(err)) {
        await this.errorAlertPort.reportError({
          category: 'ADMIN_ACTION_FAILURE',
          operation: 'DELETE /api/admin/swaps/matches/:matchId',
          errorMessage: message,
          stack: (err as Error).stack,
          httpStatus: 500,
          metadata: { matchId: req.params?.matchId },
        });
      }
      res.status(500).json({ error: message });
    }
  }

  async deleteSwap(req: Request, res: Response): Promise<void> {
    try {
      const result = await this.deleteSwapUseCase.execute(req.params.swapId);
      res.json(result);
    } catch (err: unknown) {
      const message = (err as Error).message;
      if (isSwapValidationError(err)) {
        res.status(err.statusCode).json({ error: message });
        return;
      }
      console.error('[Swaps API ERROR] deleteSwap failed:', message);
      if (this.errorAlertPort && !isErrorAlreadyAlerted(err)) {
        await this.errorAlertPort.reportError({
          category: 'ADMIN_ACTION_FAILURE',
          operation: 'DELETE /api/admin/swaps/:swapId',
          errorMessage: message,
          stack: (err as Error).stack,
          httpStatus: 500,
          metadata: { swapId: req.params?.swapId },
        });
      }
      res.status(500).json({ error: message });
    }
  }

  async recalculateMatches(_req: Request, res: Response): Promise<void> {
    try {
      const result = await this.recalculateSwapMatchesUseCase.execute();
      res.json(result);
    } catch (err: unknown) {
      const message = (err as Error).message;
      console.error('[Swaps API ERROR] recalculateMatches failed:', message);
      if (this.errorAlertPort && !isErrorAlreadyAlerted(err)) {
        await this.errorAlertPort.reportError({
          category: 'ADMIN_ACTION_FAILURE',
          operation: 'POST /api/admin/swaps/recalculate',
          errorMessage: message,
          stack: (err as Error).stack,
          httpStatus: 500,
        });
      }
      res.status(500).json({ error: message });
    }
  }
}
