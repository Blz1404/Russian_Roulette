import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

interface LeaderRow {
  id: string;
  username: string;
  elo: number;
  is_guest: boolean;
  player_stats: { games_played: number; wins: number } | { games_played: number; wins: number }[] | null;
}

interface LeaderboardViewProps {
  currentUserId: string | null;
  onBack: () => void;
}

export function LeaderboardView({ currentUserId, onBack }: LeaderboardViewProps) {
  const [rows, setRows] = useState<LeaderRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase) return;
    let active = true;

    (async () => {
      setLoading(true);
      const { data, error: err } = await supabase
        .from('profiles')
        .select('id, username, elo, is_guest, player_stats(games_played, wins)')
        .order('elo', { ascending: false })
        .limit(25);

      if (!active) return;
      if (err) setError(err.message);
      else setRows((data ?? []) as unknown as LeaderRow[]);
      setLoading(false);
    })();

    return () => {
      active = false;
    };
  }, []);

  return (
    <section className="panel">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <div>
          <h2 style={{ margin: 0 }}>Global Leaderboard</h2>
          <p style={{ margin: '4px 0 0', color: 'var(--muted)', fontSize: '0.88rem' }}>
            Top 25 survivors ranked by Elo
          </p>
        </div>
        <button type="button" className="btn" style={{ padding: '8px 14px', fontSize: '0.85rem' }} onClick={onBack}>
          Back
        </button>
      </div>

      {error && <div className="alert-error">{error}</div>}

      {loading ? (
        <p style={{ color: 'var(--muted)' }}>Loading leaderboard…</p>
      ) : rows.length === 0 ? (
        <p style={{ color: 'var(--muted)' }}>No players registered yet. Sign in and play a match to claim #1!</p>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Rank</th>
                <th>Player</th>
                <th>Elo</th>
                <th>Wins</th>
                <th>Matches</th>
                <th>Win Rate</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, idx) => {
                const st = Array.isArray(r.player_stats) ? r.player_stats[0] : r.player_stats;
                const games = st?.games_played ?? 0;
                const wins = st?.wins ?? 0;
                const wr = games > 0 ? `${Math.round((wins / games) * 100)}%` : '—';
                const isMe = r.id === currentUserId;
                return (
                  <tr key={r.id} style={isMe ? { background: 'rgba(245, 158, 11, 0.1)' } : undefined}>
                    <td>
                      <strong style={{ color: idx < 3 ? 'var(--brass)' : 'var(--muted)' }}>
                        #{idx + 1}
                      </strong>
                    </td>
                    <td>
                      <strong>{r.username}</strong>
                      {isMe && <span className="mini-badge" style={{ marginLeft: 6 }}>YOU</span>}
                      {r.is_guest && <span className="mini-badge" style={{ marginLeft: 6 }}>GUEST</span>}
                    </td>
                    <td><strong style={{ color: 'var(--brass)' }}>{r.elo}</strong></td>
                    <td>{wins}</td>
                    <td>{games}</td>
                    <td>{wr}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
