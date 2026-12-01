import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { Action, CharacterId, GameEvent, GameState } from '@rr/engine';
import { formatEvent, type LogEntry } from '../lib/eventFormat';
import type { ChatMessage, GameUpdatePayload, RoomSnapshot } from '../lib/onlineTypes';
import { useReactionDirector } from '../lib/reactions';
import { sfx } from '../lib/sound';
import { supabase } from '../lib/supabase';
import { CharacterSelect } from './CharacterSelect';
import { GameOver } from './GameOver';
import { GameTable } from './GameTable';
import { OnlineLobby } from './OnlineLobby';

const SERVER_URL = (import.meta.env.VITE_SERVER_URL as string | undefined) ?? 'http://localhost:3001';
const SESSION_KEY = 'rr_online_session';

interface OnlinePanelProps {
  defaultName: string;
  onExit: () => void;
}

export function OnlinePanel({ defaultName, onExit }: OnlinePanelProps) {
  const [name, setName] = useState(defaultName);
  const [joinCode, setJoinCode] = useState('');
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [myPlayerId, setMyPlayerId] = useState<string | null>(null);
  const [gamePayload, setGamePayload] = useState<GameUpdatePayload | null>(null);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [spinning, setSpinning] = useState(false);
  const [flashBang, setFlashBang] = useState(false);
  const [callout, setCallout] = useState<{ text: string; tone: 'danger' | 'safe' | 'neutral' } | null>(null);
  const { transientPoses, popups, arenaBurst, spotlightHoldId, triggerEvents, resetReactions } =
    useReactionDirector();

  const socketRef = useRef<Socket | null>(null);
  const logSeq = useRef(1);
  const myPlayerIdRef = useRef<string | null>(null);
  myPlayerIdRef.current = myPlayerId;

  const playFeedback = useCallback((events: GameEvent[]) => {
    for (const ev of events) {
      if (ev.type === 'POWERUP_USED') {
        if (ev.powerUp === 'HEALTH_PACK') sfx.heal();
        if (ev.powerUp === 'ADD_BULLET') sfx.loadBullet();
        if (ev.powerUp === 'DEATH_WISH') sfx.deathWishActivate();
        if (ev.powerUp === 'LUCKY_DRAW') {
          sfx.luckyDraw();
          setCallout({ text: '♦ LUCKY DRAW! −1 HP', tone: 'danger' });
        }
      } else if (ev.type === 'CLICK') {
        sfx.click();
        setCallout({ text: 'CLICK — SAFE', tone: 'safe' });
      } else if (ev.type === 'BANG') {
        sfx.bang();
        if (ev.deathWish) {
          window.setTimeout(() => sfx.deathWishTrigger(), 140);
        }
        setFlashBang(true);
        window.setTimeout(() => setFlashBang(false), 600);
        setCallout({
          text: ev.deathWish ? '☠ BANG! DEATH WISH BLAST!' : '💥 BANG! −1 HP',
          tone: 'danger',
        });
      } else if (ev.type === 'DEATH_WISH_BACKFIRED') {
        sfx.deathWishTrigger();
      } else if (ev.type === 'PLAYER_ELIMINATED') {
        window.setTimeout(() => sfx.eliminated(), 220);
      } else if (ev.type === 'TENSION_BULLET_ADDED') {
        window.setTimeout(() => sfx.loadBullet(), 180);
        setCallout({
          text: `☠ RISING TENSION · +1 BULLET (${ev.liveBullets}/6)`,
          tone: 'danger',
        });
      } else if (ev.type === 'TURN_STARTED' && ev.playerId === myPlayerIdRef.current) {
        sfx.yourTurn();
      }
    }
  }, []);

  // Connect to Socket.IO server
  useEffect(() => {
    let active = true;
    let socket: Socket | null = null;

    (async () => {
      const token = supabase ? (await supabase.auth.getSession()).data.session?.access_token : undefined;
      if (!active) return;

      socket = io(SERVER_URL, {
        auth: { accessToken: token ?? '' },
        transports: ['websocket', 'polling'],
      });
      socketRef.current = socket;

      socket.on('connect', () => {
        setConnected(true);
        setConnecting(false);
        setError(null);

        // Attempt seamless reconnect if a session was stored
        try {
          const saved = sessionStorage.getItem(SESSION_KEY);
          if (saved) {
            const { code, playerToken, savedName } = JSON.parse(saved) as {
              code: string;
              playerToken: string;
              savedName: string;
            };
            socket?.emit(
              'room:join',
              { code, name: savedName || name, playerToken },
              (res: {
                ok: boolean;
                playerId?: string;
                playerToken?: string;
                room?: RoomSnapshot;
                game?: GameUpdatePayload | null;
                chat?: ChatMessage[];
              }) => {
                if (res.ok && res.room && res.playerId) {
                  setRoom(res.room);
                  setMyPlayerId(res.playerId);
                  setGamePayload(res.game ?? null);
                  setChat(res.chat ?? []);
                } else {
                  sessionStorage.removeItem(SESSION_KEY);
                }
              },
            );
          }
        } catch {
          // ignore storage errors
        }
      });

      socket.on('disconnect', () => {
        setConnected(false);
      });

      socket.on('connect_error', () => {
        setConnecting(false);
        setConnected(false);
        setError(`Could not reach game server at ${SERVER_URL}. Make sure "npm run dev:server" is running.`);
      });

      socket.on('room:update', (snap: RoomSnapshot) => {
        setRoom(snap);
        if (snap.status === 'LOBBY') {
          setGamePayload(null);
          setLog([]);
          setCallout(null);
          resetReactions();
        }
      });

      socket.on('game:update', (payload: GameUpdatePayload) => {
        setSpinning(false);
        setGamePayload(payload);
        if (payload.events.length > 0) {
          const entries = payload.events
            .map((e) => formatEvent(e, payload.view.players, logSeq.current++))
            .filter((x): x is LogEntry => x !== null);
          if (entries.length > 0) {
            setLog((prev) => [...entries.reverse(), ...prev].slice(0, 60));
          }
          playFeedback(payload.events);
          triggerEvents(payload.events);
        }
      });

      socket.on('chat:message', (msg: ChatMessage) => {
        setChat((prev) => [...prev, msg].slice(-50));
      });
    })();

    return () => {
      active = false;
      socket?.disconnect();
    };
  }, [playFeedback, triggerEvents, resetReactions]);

  // Countdown timer ticker + subtle non-overlapping warning on final 5s of YOUR turn
  const deadline = gamePayload?.turnDeadline ?? room?.turnDeadline ?? null;
  const needsMyAction = Boolean(
    myPlayerId &&
      gamePayload?.view &&
      ((gamePayload.view.phase === 'CHARACTER_SELECT' &&
        !gamePayload.view.players.find((p) => p.id === myPlayerId)?.character) ||
        gamePayload.view.activePlayerId === myPlayerId),
  );

  useEffect(() => {
    if (!deadline) {
      setSecondsLeft(null);
      sfx.stopTimer();
      return;
    }
    const tick = () => {
      const rem = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setSecondsLeft(rem);
      if (needsMyAction && rem >= 1 && rem <= 5) {
        sfx.startTimer();
      } else {
        sfx.stopTimer();
      }
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => {
      window.clearInterval(id);
      sfx.stopTimer();
    };
  }, [deadline, needsMyAction]);

  const createRoom = () => {
    if (!socketRef.current) return;
    setError(null);
    const cleanName = name.trim() || 'Player';
    socketRef.current.emit(
      'room:create',
      { name: cleanName },
      (res: { ok: boolean; error?: string; code?: string; playerId?: string; playerToken?: string; room?: RoomSnapshot }) => {
        if (!res.ok || !res.room || !res.playerId || !res.code || !res.playerToken) {
          setError(res.error ?? 'Failed to create room');
          return;
        }
        setRoom(res.room);
        setMyPlayerId(res.playerId);
        setChat([]);
        setLog([]);
        sessionStorage.setItem(
          SESSION_KEY,
          JSON.stringify({ code: res.code, playerToken: res.playerToken, savedName: cleanName }),
        );
      },
    );
  };

  const joinRoom = () => {
    if (!socketRef.current) return;
    setError(null);
    const cleanName = name.trim() || 'Player';
    const cleanCode = joinCode.trim().toUpperCase();
    if (cleanCode.length < 4) {
      setError('Enter a 4-character room code');
      return;
    }
    socketRef.current.emit(
      'room:join',
      { code: cleanCode, name: cleanName },
      (res: {
        ok: boolean;
        error?: string;
        code?: string;
        playerId?: string;
        playerToken?: string;
        room?: RoomSnapshot;
        game?: GameUpdatePayload | null;
        chat?: ChatMessage[];
      }) => {
        if (!res.ok || !res.room || !res.playerId || !res.code || !res.playerToken) {
          setError(res.error ?? 'Could not join room');
          return;
        }
        setRoom(res.room);
        setMyPlayerId(res.playerId);
        setGamePayload(res.game ?? null);
        setChat(res.chat ?? []);
        sessionStorage.setItem(
          SESSION_KEY,
          JSON.stringify({ code: res.code, playerToken: res.playerToken, savedName: cleanName }),
        );
      },
    );
  };

  const leaveRoom = () => {
    socketRef.current?.emit('room:leave', {}, () => {});
    sessionStorage.removeItem(SESSION_KEY);
    setRoom(null);
    setMyPlayerId(null);
    setGamePayload(null);
    setChat([]);
    setLog([]);
  };

  const sendAction = (action: Action) => {
    const s = socketRef.current;
    const view = gamePayload?.view;
    if (!s || !view) return;
    setError(null);

    const handleAck = (res: { ok: boolean; error?: string }) => {
      if (!res.ok && res.error) setError(res.error);
    };

    if (action.type === 'SELECT_CHARACTER') {
      s.emit('game:selectCharacter', { character: action.character, version: view.version }, handleAck);
    } else if (action.type === 'USE_POWERUP') {
      s.emit('game:usePowerUp', { powerUp: action.powerUp, version: view.version }, handleAck);
    } else if (action.type === 'SKIP_POWERUP') {
      s.emit('game:skip', { version: view.version }, handleAck);
    } else if (action.type === 'PULL_TRIGGER') {
      setSpinning(true);
      sfx.spin();
      window.setTimeout(() => {
        s.emit('game:pullTrigger', { version: view.version }, (res: { ok: boolean; error?: string }) => {
          setSpinning(false);
          handleAck(res);
        });
      }, 450);
    }
  };

  // 1. Not in a room yet -> Create / Join form
  if (!room || !myPlayerId) {
    return (
      <section className="panel hero">
        <h2 style={{ margin: '0 0 8px' }}>Online Multiplayer</h2>
        <p style={{ marginBottom: 18 }}>
          Status:{' '}
          <strong style={{ color: connected ? 'var(--teal)' : 'var(--crimson)' }}>
            {connecting ? 'Connecting…' : connected ? 'Connected to Game Server' : 'Server Offline'}
          </strong>
        </p>

        {error && (
          <div
            style={{
              padding: '10px 14px',
              marginBottom: 16,
              borderRadius: 8,
              background: 'rgba(225,29,72,0.16)',
              border: '1px solid var(--crimson)',
              fontSize: '0.88rem',
              textAlign: 'left',
            }}
          >
            {error}
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, maxWidth: 420, margin: '0 auto', textAlign: 'left' }}>
          <div className="option-group">
            <label>Your Display Name</label>
            <input
              className="text-input"
              value={name}
              maxLength={24}
              onChange={(e) => setName(e.target.value)}
              placeholder="Enter display name"
            />
          </div>

          <button type="button" className="btn btn-primary" disabled={!connected} onClick={createRoom}>
            Create Private Room
          </button>

          <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
            <input
              className="text-input"
              style={{ textTransform: 'uppercase', letterSpacing: '0.14em', fontWeight: 700 }}
              value={joinCode}
              maxLength={6}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder="ROOM CODE"
            />
            <button type="button" className="btn btn-brass" disabled={!connected} onClick={joinRoom}>
              Join
            </button>
          </div>

          <button type="button" className="btn" style={{ marginTop: 6 }} onClick={onExit}>
            Back to Main Menu
          </button>
        </div>
      </section>
    );
  }

  // 2. Lobby
  if (room.status === 'LOBBY') {
    return (
      <OnlineLobby
        room={room}
        myPlayerId={myPlayerId}
        chat={chat}
        error={error}
        onToggleReady={() => socketRef.current?.emit('room:ready', {}, () => {})}
        onAddBot={() => socketRef.current?.emit('room:addBot', {}, (r: { ok: boolean; error?: string }) => !r.ok && setError(r.error ?? null))}
        onRemoveBot={(botId) => socketRef.current?.emit('room:removeBot', { botId }, () => {})}
        onStart={() => socketRef.current?.emit('room:start', {}, (r: { ok: boolean; error?: string }) => !r.ok && setError(r.error ?? null))}
        onLeave={leaveRoom}
        onSendChat={(text) => socketRef.current?.emit('chat:send', { text }, () => {})}
      />
    );
  }

  const view = gamePayload?.view;
  if (!view) {
    return (
      <section className="panel" style={{ textAlign: 'center', padding: 40 }}>
        <h2>Loading match…</h2>
      </section>
    );
  }

  // 3. Character Select
  if (view.phase === 'CHARACTER_SELECT') {
    const me = view.players.find((p) => p.id === myPlayerId);
    if (me && !me.character) {
      return (
        <div>
          {secondsLeft !== null && (
            <div className="phase-banner" style={{ marginBottom: 14 }}>
              <span>Room <strong>{room.code}</strong> · Character Select</span>
              <strong style={{ color: secondsLeft <= 5 ? 'var(--crimson)' : 'var(--brass)' }}>
                ⏱ {secondsLeft}s
              </strong>
            </div>
          )}
          <CharacterSelect
            playerName={me.name}
            onSelect={(character: CharacterId) =>
              sendAction({ type: 'SELECT_CHARACTER', playerId: myPlayerId, character })
            }
          />
        </div>
      );
    }
    return (
      <section className="panel" style={{ textAlign: 'center', padding: 40 }}>
        <h2 style={{ margin: '0 0 8px' }}>Waiting for other players to pick…</h2>
        {secondsLeft !== null && <p style={{ color: 'var(--brass)', margin: 0 }}>⏱ {secondsLeft}s remaining</p>}
      </section>
    );
  }

  // 4. Game Over
  if (view.phase === 'GAME_OVER') {
    const isHost = room.hostId === myPlayerId;
    return (
      <GameOver
        state={view as unknown as GameState}
        onRematch={() => {
          if (isHost) socketRef.current?.emit('room:rematch', {}, () => {});
        }}
        onMenu={leaveRoom}
      />
    );
  }

  // 5. Active Game Table
  const isMyTurn = view.activePlayerId === myPlayerId;
  const activeMember = room.players.find((p) => p.id === view.activePlayerId);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <span className="pill">
          Room <strong style={{ color: 'var(--brass)' }}>{room.code}</strong>
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {secondsLeft !== null && (
            <span
              className="pill"
              style={{
                borderColor: secondsLeft <= 5 ? 'var(--crimson)' : 'var(--border)',
                color: secondsLeft <= 5 ? '#fda4af' : 'var(--text)',
              }}
            >
              ⏱ {secondsLeft}s
            </span>
          )}
          <button type="button" className="pill pill-btn" onClick={leaveRoom}>
            Leave Match
          </button>
        </div>
      </div>

      {error && (
        <div style={{ padding: '10px 14px', borderRadius: 8, background: 'rgba(225,29,72,0.16)', border: '1px solid var(--crimson)', fontSize: '0.88rem' }}>
          {error}
        </div>
      )}

      <GameTable
        view={view}
        legal={gamePayload.legal}
        isHumanTurn={isMyTurn}
        waitingOnBot={Boolean(activeMember?.isBot)}
        spinning={spinning}
        flashBang={flashBang}
        callout={callout}
        transientPoses={transientPoses}
        popups={popups}
        arenaBurst={arenaBurst}
        spotlightHoldId={spotlightHoldId}
        log={log}
        onAction={sendAction}
      />
    </div>
  );
}
