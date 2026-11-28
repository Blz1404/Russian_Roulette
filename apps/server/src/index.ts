import './env';
import http from 'node:http';
import { Server } from 'socket.io';
import { isDbConfigured, verifySupabaseToken } from './db';
import {
  ChatSchema,
  CreateRoomSchema,
  JoinRoomSchema,
  SelectCharacterSchema,
  UsePowerUpSchema,
  VersionOnlySchema,
} from './protocol';
import { RoomManager } from './rooms';

const PORT = Number(process.env.PORT ?? 3001);
const ALLOWED_ORIGINS = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(',').map((s) => s.trim())
  : true;

const httpServer = http.createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        ok: true,
        rooms: rooms.roomCount(),
        supabase: isDbConfigured,
      }),
    );
    return;
  }
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('Russian Roulette Online Game Server');
});

const io = new Server(httpServer, {
  cors: {
    origin: ALLOWED_ORIGINS,
    methods: ['GET', 'POST'],
  },
});

const rooms = new RoomManager(io);

// Attach optional Supabase userId from handshake JWT
io.use(async (socket, next) => {
  const token = socket.handshake.auth?.accessToken;
  const verified = await verifySupabaseToken(token);
  socket.data.userId = verified?.userId ?? null;
  next();
});

io.on('connection', (socket) => {
  const userId = (socket.data.userId as string | null) ?? null;

  socket.on('room:create', (raw, ack) => {
    const parsed = CreateRoomSchema.safeParse(raw);
    if (!parsed.success) return ack?.({ ok: false, error: 'Invalid room options' });
    const res = rooms.createRoom(socket, parsed.data.name, userId, parsed.data.turnSeconds);
    ack?.({ ok: true, ...res });
  });

  socket.on('room:join', (raw, ack) => {
    const parsed = JoinRoomSchema.safeParse(raw);
    if (!parsed.success) return ack?.({ ok: false, error: 'Invalid room code or name' });
    const res = rooms.joinRoom(socket, parsed.data.code, parsed.data.name, userId, parsed.data.playerToken);
    ack?.(res);
  });

  socket.on('room:ready', (_raw, ack) => {
    ack?.(rooms.toggleReady(socket));
  });

  socket.on('room:addBot', (_raw, ack) => {
    ack?.(rooms.addBot(socket));
  });

  socket.on('room:removeBot', (raw, ack) => {
    const botId = typeof raw?.botId === 'string' ? raw.botId : '';
    ack?.(rooms.removeBot(socket, botId));
  });

  socket.on('room:start', (_raw, ack) => {
    ack?.(rooms.startMatch(socket));
  });

  socket.on('room:rematch', (_raw, ack) => {
    ack?.(rooms.rematch(socket));
  });

  socket.on('room:leave', (_raw, ack) => {
    rooms.leaveCurrentRoom(socket);
    ack?.({ ok: true });
  });

  socket.on('game:selectCharacter', (raw, ack) => {
    const parsed = SelectCharacterSchema.safeParse(raw);
    if (!parsed.success) return ack?.({ ok: false, error: 'Invalid character' });
    // playerId is derived server-side from socket via room lookup
    const playerId = getSocketPlayerId(socket);
    if (!playerId) return ack?.({ ok: false, error: 'Not in a room' });
    ack?.(
      rooms.handlePlayerAction(
        socket,
        { type: 'SELECT_CHARACTER', playerId, character: parsed.data.character },
        parsed.data.version,
      ),
    );
  });

  socket.on('game:usePowerUp', (raw, ack) => {
    const parsed = UsePowerUpSchema.safeParse(raw);
    if (!parsed.success) return ack?.({ ok: false, error: 'Invalid power-up' });
    const playerId = getSocketPlayerId(socket);
    if (!playerId) return ack?.({ ok: false, error: 'Not in a room' });
    ack?.(
      rooms.handlePlayerAction(
        socket,
        { type: 'USE_POWERUP', playerId, powerUp: parsed.data.powerUp },
        parsed.data.version,
      ),
    );
  });

  socket.on('game:skip', (raw, ack) => {
    const parsed = VersionOnlySchema.safeParse(raw);
    if (!parsed.success) return ack?.({ ok: false, error: 'Invalid payload' });
    const playerId = getSocketPlayerId(socket);
    if (!playerId) return ack?.({ ok: false, error: 'Not in a room' });
    ack?.(rooms.handlePlayerAction(socket, { type: 'SKIP_POWERUP', playerId }, parsed.data.version));
  });

  socket.on('game:pullTrigger', (raw, ack) => {
    const parsed = VersionOnlySchema.safeParse(raw);
    if (!parsed.success) return ack?.({ ok: false, error: 'Invalid payload' });
    const playerId = getSocketPlayerId(socket);
    if (!playerId) return ack?.({ ok: false, error: 'Not in a room' });
    ack?.(rooms.handlePlayerAction(socket, { type: 'PULL_TRIGGER', playerId }, parsed.data.version));
  });

  socket.on('chat:send', (raw, ack) => {
    const parsed = ChatSchema.safeParse(raw);
    if (!parsed.success) return ack?.({ ok: false, error: 'Message too short or too long' });
    ack?.(rooms.sendChat(socket, parsed.data.text));
  });

  socket.on('disconnect', () => {
    rooms.handleDisconnect(socket);
  });
});

function getSocketPlayerId(socket: { id: string }): string | null {
  return rooms.getPlayerId(socket.id);
}

httpServer.listen(PORT, () => {
  console.log(`Russian Roulette server listening on http://localhost:${PORT}`);
  console.log(`Supabase persistence: ${isDbConfigured ? 'ENABLED' : 'DISABLED (set SUPABASE_SERVICE_ROLE_KEY in .env to enable)'}`);
});
