import {
  AdminSwapsBoard,
  CompleteSwapMatchResult,
  CreateSwapCommand,
  CreateSwapResult,
  DeleteSwapResult,
  DissolveSwapMatchResult,
  PublicSwapsBoard,
  RecalculateSwapsResult,
} from '../../entities/KitSwap';

export interface ListPublicSwapsInboundPort {
  execute(): Promise<PublicSwapsBoard>;
}

export interface ListAdminSwapsInboundPort {
  execute(): Promise<AdminSwapsBoard>;
}

export interface CreateSwapInboundPort {
  execute(command: CreateSwapCommand): Promise<CreateSwapResult>;
}

export interface CompleteSwapMatchInboundPort {
  execute(matchId: string): Promise<CompleteSwapMatchResult>;
}

export interface DissolveSwapMatchInboundPort {
  execute(matchId: string): Promise<DissolveSwapMatchResult>;
}

export interface DeleteSwapInboundPort {
  execute(swapId: string): Promise<DeleteSwapResult>;
}

export interface RecalculateSwapMatchesInboundPort {
  execute(): Promise<RecalculateSwapsResult>;
}
