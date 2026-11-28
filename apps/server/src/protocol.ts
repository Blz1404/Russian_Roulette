import { z } from 'zod';
import type { Action, GameEvent, GameView } from '@rr/engine';

export interface LobbyPlayer {
  id: string;
  name: string;
  ready: boolean;
  connected: boolean;
  isHost: boolean;
  isBot: boolean;
}

export interface RoomSnapshot {
  code: string;
  status: 'LOBBY' | 'ACTIVE' | 'FINISHED';
  hostId: string;
  players: LobbyPlayer[];
  turnDeadline: number | null;
  turnSeconds: number;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  ts: number;
}

export interface GameUpdatePayload {
  view: GameView;
  legal: Action[];
  events: GameEvent[];
  turnDeadline: number | null;
}

export const CreateRoomSchema = z.object({
  name: z.string().trim().min(1).max(24),
  turnSeconds: z.number().int().min(10).max(60).optional(),
});

export const JoinRoomSchema = z.object({
  code: z.string().trim().min(4).max(6),
  name: z.string().trim().min(1).max(24),
  playerToken: z.string().optional(),
});

export const SelectCharacterSchema = z.object({
  character: z.enum(['MEDIC', 'GUNSMITH', 'DAREDEVIL', 'GAMBLER']),
  version: z.number().int().nonnegative().optional(),
});

export const UsePowerUpSchema = z.object({
  powerUp: z.enum(['HEALTH_PACK', 'ADD_BULLET', 'DEATH_WISH', 'LUCKY_DRAW']),
  version: z.number().int().nonnegative(),
});

export const VersionOnlySchema = z.object({
  version: z.number().int().nonnegative(),
});

export const ChatSchema = z.object({
  text: z.string().trim().min(1).max(240),
});
