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
