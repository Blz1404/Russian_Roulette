import { useState, type FormEvent } from 'react';
import type { ChatMessage, RoomSnapshot } from '../lib/onlineTypes';

interface OnlineLobbyProps {
  room: RoomSnapshot;
  myPlayerId: string;
  chat: ChatMessage[];
  error: string | null;
  onToggleReady: () => void;
  onAddBot: () => void;
  onRemoveBot: (botId: string) => void;
  onStart: () => void;
  onLeave: () => void;
  onSendChat: (text: string) => void;
}

export function OnlineLobby({
  room,
  myPlayerId,
  chat,
  error,
  onToggleReady,
  onAddBot,
  onRemoveBot,
  onStart,
  onLeave,
  onSendChat,
}: OnlineLobbyProps) {
  const [copied, setCopied] = useState(false);
  const [draft, setDraft] = useState('');

  const isHost = room.hostId === myPlayerId;
  const me = room.players.find((p) => p.id === myPlayerId);
  const canStart = isHost && room.players.length >= 2;

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(room.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  const submitChat = (e: FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    onSendChat(text);
    setDraft('');
  };

  return (
    <div className="table-layout">
      <section className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <div style={{ fontSize: '0.78rem', textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--muted)' }}>
              Private Room Code
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 4 }}>
              <span className="font-display" style={{ fontSize: '2.1rem', fontWeight: 800, color: 'var(--brass)', letterSpacing: '0.16em' }}>
                {room.code}
              </span>
              <button type="button" className="btn" style={{ padding: '6px 12px', fontSize: '0.82rem' }} onClick={copyCode}>
                {copied ? 'Copied!' : 'Copy Code'}
              </button>
            </div>
          </div>

          <button type="button" className="btn" onClick={onLeave}>
            Leave Room
          </button>
        </div>

        {error && (
          <div style={{ padding: '10px 14px', borderRadius: 8, background: 'rgba(225,29,72,0.16)', border: '1px solid var(--crimson)', fontSize: '0.88rem' }}>
            {error}
          </div>
        )}

        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <strong>Players ({room.players.length} / 4)</strong>
            {isHost && room.players.length < 4 && (
              <button type="button" className="btn" style={{ padding: '6px 12px', fontSize: '0.82rem' }} onClick={onAddBot}>
                + Add Bot
              </button>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {room.players.map((p) => (
              <div
                key={p.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '12px 14px',
                  borderRadius: 10,
                  background: 'var(--surface-2)',
                  border: `1px solid ${p.id === myPlayerId ? 'var(--brass)' : 'var(--border)'}`,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <strong>{p.name}</strong>
                  {p.id === myPlayerId && <span className="mini-badge">YOU</span>}
                  {p.isHost && <span className="mini-badge brass">HOST</span>}
                  {p.isBot && <span className="mini-badge">BOT</span>}
                  {!p.connected && !p.isBot && <span className="mini-badge crimson">OFFLINE</span>}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: '0.8rem', color: p.ready ? 'var(--teal)' : 'var(--muted)' }}>
                    {p.ready ? '● Ready' : '○ Waiting'}
                  </span>
                  {isHost && p.isBot && (
                    <button
                      type="button"
                      className="pill pill-btn"
                      style={{ padding: '3px 8px', fontSize: '0.72rem' }}
                      onClick={() => onRemoveBot(p.id)}
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {!isHost && (
            <button type="button" className="btn btn-brass" onClick={onToggleReady}>
              {me?.ready ? 'Cancel Ready' : 'Ready Up'}
            </button>
          )}
          {isHost && (
            <button type="button" className="btn btn-primary" disabled={!canStart} onClick={onStart}>
              {room.players.length < 2 ? 'Need 2+ Players (or Add Bot)' : 'Start Match'}
            </button>
          )}
        </div>
      </section>

      <aside className="feed">
        <h3 className="font-display">LOBBY CHAT</h3>
        <div className="feed-list" style={{ minHeight: 200 }}>
          {chat.length === 0 && <div className="feed-item muted">Share the room code with your friends to join.</div>}
          {chat.map((m) => (
            <div key={m.id} className="feed-item">
              <strong style={{ color: 'var(--brass)' }}>{m.senderName}: </strong>
              {m.text}
            </div>
          ))}
        </div>
        <form onSubmit={submitChat} style={{ display: 'flex', gap: 6, marginTop: 'auto' }}>
          <input
            className="text-input"
            placeholder="Say something…"
            value={draft}
            maxLength={240}
            onChange={(e) => setDraft(e.target.value)}
          />
          <button type="button" className="btn" style={{ padding: '8px 14px' }} onClick={submitChat}>
            Send
          </button>
        </form>
      </aside>
    </div>
  );
}
