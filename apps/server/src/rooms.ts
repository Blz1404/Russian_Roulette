import crypto from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import {
  applyAction,
  createCryptoRng,
  createGame,
  filterEventsFor,
  getLegalActions,
  heuristicBot,
  randomBot,
  viewFor,
  type Action,
  type GameEvent,
  type GameState,
} from '@rr/engine';
import { persistFinishedMatch } from './db';
import type { ChatMessage, GameUpdatePayload, RoomSnapshot } from './protocol';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const RECONNECT_GRACE_MS = 60_000;
const CHAR_SELECT_SECONDS = 30;
const DEFAULT_TURN_SECONDS = 25;

interface Member {
  id: string;
  token: string;
  name: string;
  userId: string | null;
  socketId: string | null;
  ready: boolean;
  connected: boolean;
  isBot: boolean;
  disconnectTimer: ReturnType<typeof setTimeout> | null;
}

interface Room {
  code: string;
  status: 'LOBBY' | 'ACTIVE' | 'FINISHED';
  hostId: string;
  members: Member[];
  turnSeconds: number;
  turnDeadline: number | null;
  turnTimer: ReturnType<typeof setTimeout> | null;
  botTimer: ReturnType<typeof setTimeout> | null;
  state: GameState | null;
  startedAt: Date | null;
  eventLog: { seq: number; round: number; event: GameEvent }[];
  chat: ChatMessage[];
}

export class RoomManager {
  private rooms = new Map<string, Room>();
  /** Maps socket.id -> { roomCode, memberId } */
  private socketIndex = new Map<string, { code: string; memberId: string }>();
  private rng = createCryptoRng();

  constructor(private io: Server) {}

  roomCount(): number {
    return this.rooms.size;
  }

  getPlayerId(socketId: string): string | null {
    return this.socketIndex.get(socketId)?.memberId ?? null;
  }

  private generateCode(): string {
    for (let i = 0; i < 50; i++) {
      let code = '';
      for (let k = 0; k < 4; k++) code += CODE_CHARS[crypto.randomInt(CODE_CHARS.length)];
      if (!this.rooms.has(code)) return code;
    }
    return crypto.randomBytes(3).toString('hex').toUpperCase();
  }

  private snapshot(room: Room): RoomSnapshot {
    return {
      code: room.code,
      status: room.status,
      hostId: room.hostId,
      turnDeadline: room.turnDeadline,
      turnSeconds: room.turnSeconds,
      players: room.members.map((m) => ({
        id: m.id,
        name: m.name,
        ready: m.ready,
        connected: m.connected,
        isHost: m.id === room.hostId,
        isBot: m.isBot,
      })),
    };
  }

  private broadcastRoom(room: Room): void {
    this.io.to(room.code).emit('room:update', this.snapshot(room));
  }

  private sendGameUpdateToMember(room: Room, member: Member, events: GameEvent[]): void {
    if (!room.state || !member.socketId) return;
    const payload: GameUpdatePayload = {
      view: viewFor(room.state, member.id),
      legal: getLegalActions(room.state, member.id),
      events: filterEventsFor(events, member.id),
      turnDeadline: room.turnDeadline,
    };
    this.io.to(member.socketId).emit('game:update', payload);
  }

  private broadcastGame(room: Room, events: GameEvent[]): void {
    for (const m of room.members) {
      if (!m.isBot && m.connected && m.socketId) {
        this.sendGameUpdateToMember(room, m, events);
      }
    }
  }

  private clearTimers(room: Room): void {
    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = null;
    }
    if (room.botTimer) {
      clearTimeout(room.botTimer);
      room.botTimer = null;
    }
    room.turnDeadline = null;
  }

  createRoom(
    socket: Socket,
    name: string,
    userId: string | null,
    turnSeconds = DEFAULT_TURN_SECONDS,
  ): { code: string; playerId: string; playerToken: string; room: RoomSnapshot } {
    this.leaveCurrentRoom(socket);

    const code = this.generateCode();
    const member: Member = {
      id: `p_${crypto.randomBytes(4).toString('hex')}`,
      token: crypto.randomBytes(16).toString('hex'),
      name,
      userId,
      socketId: socket.id,
      ready: true,
      connected: true,
      isBot: false,
      disconnectTimer: null,
    };

    const room: Room = {
      code,
      status: 'LOBBY',
      hostId: member.id,
      members: [member],
      turnSeconds,
      turnDeadline: null,
      turnTimer: null,
      botTimer: null,
      state: null,
      startedAt: null,
      eventLog: [],
      chat: [],
    };

    this.rooms.set(code, room);
    this.socketIndex.set(socket.id, { code, memberId: member.id });
    socket.join(code);

    const snap = this.snapshot(room);
    this.broadcastRoom(room);
    return { code, playerId: member.id, playerToken: member.token, room: snap };
  }

  joinRoom(
    socket: Socket,
    rawCode: string,
    name: string,
    userId: string | null,
    playerToken?: string,
  ):
    | { ok: true; code: string; playerId: string; playerToken: string; room: RoomSnapshot; game: GameUpdatePayload | null; chat: ChatMessage[] }
    | { ok: false; error: string } {
    const code = rawCode.trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room) return { ok: false, error: `Room "${code}" not found` };

    // Reconnect by token
    if (playerToken) {
      const existing = room.members.find((m) => m.token === playerToken && !m.isBot);
      if (existing) {
        this.leaveCurrentRoom(socket);
        if (existing.disconnectTimer) {
          clearTimeout(existing.disconnectTimer);
          existing.disconnectTimer = null;
        }
        existing.socketId = socket.id;
        existing.connected = true;
        this.socketIndex.set(socket.id, { code, memberId: existing.id });
        socket.join(code);
        this.broadcastRoom(room);
        const game = room.state
          ? {
              view: viewFor(room.state, existing.id),
              legal: getLegalActions(room.state, existing.id),
              events: [],
              turnDeadline: room.turnDeadline,
            }
          : null;
        return {
          ok: true,
          code,
          playerId: existing.id,
          playerToken: existing.token,
          room: this.snapshot(room),
          game,
          chat: room.chat,
        };
      }
    }

    if (room.status !== 'LOBBY') return { ok: false, error: 'That match has already started' };
    if (room.members.length >= 4) return { ok: false, error: 'Room is full (4/4)' };

    this.leaveCurrentRoom(socket);

    const member: Member = {
      id: `p_${crypto.randomBytes(4).toString('hex')}`,
      token: crypto.randomBytes(16).toString('hex'),
      name,
      userId,
      socketId: socket.id,
      ready: false,
      connected: true,
      isBot: false,
      disconnectTimer: null,
    };

    room.members.push(member);
    this.socketIndex.set(socket.id, { code, memberId: member.id });
    socket.join(code);
    this.broadcastRoom(room);

    return {
      ok: true,
      code,
      playerId: member.id,
      playerToken: member.token,
      room: this.snapshot(room),
      game: null,
      chat: room.chat,
    };
  }

  toggleReady(socket: Socket): { ok: true } | { ok: false; error: string } {
    const ctx = this.getMember(socket);
    if (!ctx) return { ok: false, error: 'Not in a room' };
    if (ctx.room.status !== 'LOBBY') return { ok: false, error: 'Match already started' };
    ctx.member.ready = !ctx.member.ready;
    this.broadcastRoom(ctx.room);
    return { ok: true };
  }

  addBot(socket: Socket): { ok: true } | { ok: false; error: string } {
    const ctx = this.getMember(socket);
    if (!ctx) return { ok: false, error: 'Not in a room' };
    const { room, member } = ctx;
    if (room.hostId !== member.id) return { ok: false, error: 'Only the host can add bots' };
    if (room.status !== 'LOBBY') return { ok: false, error: 'Match already started' };
    if (room.members.length >= 4) return { ok: false, error: 'Room is full (4/4)' };

    const botNum = room.members.filter((m) => m.isBot).length + 1;
    room.members.push({
      id: `bot_${crypto.randomBytes(3).toString('hex')}`,
      token: '',
      name: `Bot ${botNum}`,
      userId: null,
      socketId: null,
      ready: true,
      connected: true,
      isBot: true,
      disconnectTimer: null,
    });
    this.broadcastRoom(room);
    return { ok: true };
  }

  removeBot(socket: Socket, botId: string): { ok: true } | { ok: false; error: string } {
    const ctx = this.getMember(socket);
    if (!ctx) return { ok: false, error: 'Not in a room' };
    const { room, member } = ctx;
    if (room.hostId !== member.id) return { ok: false, error: 'Only the host can remove bots' };
    if (room.status !== 'LOBBY') return { ok: false, error: 'Match already started' };
    room.members = room.members.filter((m) => !(m.id === botId && m.isBot));
    this.broadcastRoom(room);
    return { ok: true };
  }

  startMatch(socket: Socket): { ok: true } | { ok: false; error: string } {
    const ctx = this.getMember(socket);
    if (!ctx) return { ok: false, error: 'Not in a room' };
    const { room, member } = ctx;
    if (room.hostId !== member.id) return { ok: false, error: 'Only the host can start the match' };
    if (room.status !== 'LOBBY') return { ok: false, error: 'Match already started' };
    if (room.members.length < 2) return { ok: false, error: 'Need at least 2 players (or add a bot)' };

    room.status = 'ACTIVE';
    room.startedAt = new Date();
    room.eventLog = [];
    room.state = createGame({
      players: room.members.map((m) => ({ id: m.id, name: m.name })),
    });

    this.scheduleTimers(room);
    this.broadcastRoom(room);
    this.broadcastGame(room, []);
    return { ok: true };
  }

  rematch(socket: Socket): { ok: true } | { ok: false; error: string } {
    const ctx = this.getMember(socket);
    if (!ctx) return { ok: false, error: 'Not in a room' };
    const { room, member } = ctx;
    if (room.hostId !== member.id) return { ok: false, error: 'Only the host can start a rematch' };
    if (room.status !== 'FINISHED') return { ok: false, error: 'Match is not finished' };

    this.clearTimers(room);
    room.status = 'LOBBY';
    room.state = null;
    room.eventLog = [];
    // Keep connected humans & bots
    room.members = room.members.filter((m) => m.isBot || m.connected);
    for (const m of room.members) m.ready = m.isBot || m.id === room.hostId;
    this.broadcastRoom(room);
    return { ok: true };
  }

  handlePlayerAction(
    socket: Socket,
    action: Action,
    expectedVersion?: number,
  ): { ok: true } | { ok: false; error: string } {
    const ctx = this.getMember(socket);
    if (!ctx) return { ok: false, error: 'Not in a room' };
    const { room, member } = ctx;
    if (!room.state || room.status !== 'ACTIVE') return { ok: false, error: 'No active match' };

    if (expectedVersion !== undefined && expectedVersion !== room.state.version) {
      // Resync client with latest snapshot
      this.sendGameUpdateToMember(room, member, []);
      return { ok: false, error: 'State out of sync — refreshed' };
    }

    return this.applyEngineAction(room, action);
  }

  sendChat(socket: Socket, text: string): { ok: true } | { ok: false; error: string } {
    const ctx = this.getMember(socket);
    if (!ctx) return { ok: false, error: 'Not in a room' };
    const msg: ChatMessage = {
      id: crypto.randomBytes(4).toString('hex'),
      senderId: ctx.member.id,
      senderName: ctx.member.name,
      text,
      ts: Date.now(),
    };
    ctx.room.chat.push(msg);
    if (ctx.room.chat.length > 50) ctx.room.chat.shift();
    this.io.to(ctx.room.code).emit('chat:message', msg);
    return { ok: true };
  }

  handleDisconnect(socket: Socket): void {
    const ref = this.socketIndex.get(socket.id);
    if (!ref) return;
    this.socketIndex.delete(socket.id);

    const room = this.rooms.get(ref.code);
    if (!room) return;
    const member = room.members.find((m) => m.id === ref.memberId);
    if (!member) return;

    member.connected = false;
    member.socketId = null;

    if (room.status === 'LOBBY') {
      this.removeMemberFromLobby(room, member.id);
      return;
    }

    this.broadcastRoom(room);

    if (room.status === 'ACTIVE') {
      // Hold their seat for RECONNECT_GRACE_MS before forfeiting
      member.disconnectTimer = setTimeout(() => {
        member.disconnectTimer = null;
        if (!member.connected && room.status === 'ACTIVE' && room.state) {
          this.applyEngineAction(room, { type: 'LEAVE', playerId: member.id });
        }
      }, RECONNECT_GRACE_MS);
    }
  }

  leaveCurrentRoom(socket: Socket): void {
    const ref = this.socketIndex.get(socket.id);
    if (!ref) return;
    this.socketIndex.delete(socket.id);
    socket.leave(ref.code);

    const room = this.rooms.get(ref.code);
    if (!room) return;
    const member = room.members.find((m) => m.id === ref.memberId);
    if (!member) return;

    if (member.disconnectTimer) {
      clearTimeout(member.disconnectTimer);
      member.disconnectTimer = null;
    }
    member.connected = false;
    member.socketId = null;

    if (room.status === 'LOBBY') {
      this.removeMemberFromLobby(room, member.id);
    } else if (room.status === 'ACTIVE' && room.state) {
      this.applyEngineAction(room, { type: 'LEAVE', playerId: member.id });
    } else {
      this.cleanupIfEmpty(room);
    }
  }

  private removeMemberFromLobby(room: Room, memberId: string): void {
    room.members = room.members.filter((m) => m.id !== memberId);
    if (room.hostId === memberId) {
      const nextHuman = room.members.find((m) => !m.isBot);
      if (nextHuman) {
        room.hostId = nextHuman.id;
        nextHuman.ready = true;
      }
    }
    if (!this.cleanupIfEmpty(room)) {
      this.broadcastRoom(room);
    }
  }

  private cleanupIfEmpty(room: Room): boolean {
    const anyHumanConnected = room.members.some((m) => !m.isBot && m.connected);
    if (!anyHumanConnected) {
      this.clearTimers(room);
      for (const m of room.members) {
        if (m.disconnectTimer) clearTimeout(m.disconnectTimer);
      }
      this.rooms.delete(room.code);
      return true;
    }
    return false;
  }

  private getMember(socket: Socket): { room: Room; member: Member } | null {
    const ref = this.socketIndex.get(socket.id);
    if (!ref) return null;
    const room = this.rooms.get(ref.code);
    if (!room) return null;
    const member = room.members.find((m) => m.id === ref.memberId);
    if (!member) return null;
    return { room, member };
  }

  private applyEngineAction(room: Room, action: Action): { ok: true } | { ok: false; error: string } {
    if (!room.state) return { ok: false, error: 'No active match' };

    const res = applyAction(room.state, action, this.rng);
    if (!res.ok) return { ok: false, error: res.error.message };

    room.state = res.state;
    for (const ev of res.events) {
      room.eventLog.push({ seq: room.eventLog.length + 1, round: res.state.round, event: ev });
    }

    if (res.state.phase === 'GAME_OVER') {
      this.clearTimers(room);
      room.status = 'FINISHED';
      this.broadcastRoom(room);
      this.broadcastGame(room, res.events);

      const userIds: Record<string, string | null> = {};
      for (const m of room.members) userIds[m.id] = m.userId;

      void persistFinishedMatch({
        roomCode: room.code,
        startedAt: room.startedAt ?? new Date(),
        endedAt: new Date(),
        finalState: res.state,
        events: room.eventLog,
        userIds,
      });
      return { ok: true };
    }

    this.scheduleTimers(room);
    this.broadcastRoom(room);
    this.broadcastGame(room, res.events);
    return { ok: true };
  }

  private scheduleTimers(room: Room): void {
    this.clearTimers(room);
    const state = room.state;
    if (!state || state.phase === 'GAME_OVER') return;

    // Bot actions
    if (state.phase === 'CHARACTER_SELECT') {
      const unpickedBot = room.members.find(
        (m) => m.isBot && state.players.find((p) => p.id === m.id && p.alive && !p.character),
      );
      if (unpickedBot) {
        room.botTimer = setTimeout(() => {
          if (!room.state || room.state.phase !== 'CHARACTER_SELECT') return;
          const legal = getLegalActions(room.state, unpickedBot.id);
          if (legal.length === 0) return;
          const pick = randomBot(viewFor(room.state, unpickedBot.id), legal, this.rng);
          this.applyEngineAction(room, pick);
        }, 450);
      }

      // Character select deadline for all remaining humans
      room.turnDeadline = Date.now() + CHAR_SELECT_SECONDS * 1000;
      room.turnTimer = setTimeout(() => {
        if (!room.state || room.state.phase !== 'CHARACTER_SELECT') return;
        const unpicked = room.state.players.filter((p) => p.alive && !p.character);
        for (const p of unpicked) {
          if (room.state?.phase !== 'CHARACTER_SELECT') break;
          this.applyEngineAction(room, { type: 'TIMEOUT', playerId: p.id });
        }
      }, CHAR_SELECT_SECONDS * 1000);
      return;
    }

    const activeId = state.activePlayerId;
    if (!activeId) return;
    const activeMember = room.members.find((m) => m.id === activeId);

    if (activeMember?.isBot) {
      room.botTimer = setTimeout(() => {
        if (!room.state || room.state.activePlayerId !== activeId) return;
        const legal = getLegalActions(room.state, activeId);
        if (legal.length === 0) return;
        const move = heuristicBot(viewFor(room.state, activeId), legal, this.rng);
        this.applyEngineAction(room, move);
      }, 950);
      return;
    }

    // Human turn deadline
    room.turnDeadline = Date.now() + room.turnSeconds * 1000;
    room.turnTimer = setTimeout(() => {
      if (!room.state || room.state.activePlayerId !== activeId) return;
      this.applyEngineAction(room, { type: 'TIMEOUT', playerId: activeId });
    }, room.turnSeconds * 1000);
  }
}
