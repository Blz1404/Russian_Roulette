import { useEffect, useState, type FormEvent } from 'react';
import { CHARACTER_IDS, CHARACTERS, type CharacterId } from '@rr/engine';
import { CHARACTER_AVATAR } from '../lib/assets';
import { supabase } from '../lib/supabase';

interface ProfileRow {
  id: string;
  username: string;
  is_guest: boolean;
  elo: number;
  created_at: string;
}

interface StatsRow {
  games_played: number;
  wins: number;
  draws: number;
  shots_survived: number;
  times_shot: number;
  death_wishes_triggered: number;
  death_wishes_backfired: number;
  wins_by_character: Record<string, number>;
}

interface HistoryRow {
  match_id: string;
  character: CharacterId | null;
  final_hp: number;
  placement: number | null;
  eliminated_round: number | null;
  matches: {
    room_code: string;
    rounds_played: number;
    outcome: 'WIN' | 'DRAW' | null;
    ended_at: string | null;
  } | null;
}

interface ProfileViewProps {
  userId: string;
  onUpgradeGuest: () => void;
  onUsernameChanged: (newName: string) => void;
  onBack: () => void;
}

export function ProfileView({
  userId,
  onUpgradeGuest,
  onUsernameChanged,
  onBack,
}: ProfileViewProps) {
  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [stats, setStats] = useState<StatsRow | null>(null);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [saveMsg, setSaveMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase) return;
    let active = true;

    (async () => {
      setLoading(true);
      const [pRes, sRes, hRes] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', userId).single(),
        supabase.from('player_stats').select('*').eq('user_id', userId).single(),
        supabase
          .from('match_players')
          .select('match_id, character, final_hp, placement, eliminated_round, matches(room_code, rounds_played, outcome, ended_at)')
          .eq('user_id', userId)
          .order('match_id', { ascending: false })
          .limit(15),
      ]);

      if (!active) return;
      if (pRes.data) {
        setProfile(pRes.data as ProfileRow);
        setNameDraft((pRes.data as ProfileRow).username);
      }
      if (sRes.data) setStats(sRes.data as StatsRow);
      if (hRes.data) setHistory(hRes.data as unknown as HistoryRow[]);
      setLoading(false);
    })();

    return () => {
      active = false;
    };
  }, [userId]);

  const saveUsername = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase || !profile) return;
    const clean = nameDraft.trim();
    if (clean.length < 2 || clean.length > 24) {
      setSaveMsg('Username must be 2–24 characters.');
      return;
    }
    const { error } = await supabase.from('profiles').update({ username: clean }).eq('id', profile.id);
    if (error) {
      setSaveMsg(error.message);
      return;
    }
    setProfile({ ...profile, username: clean });
    onUsernameChanged(clean);
    setEditingName(false);
    setSaveMsg('Username updated!');
    window.setTimeout(() => setSaveMsg(null), 2000);
  };

  if (loading) {
    return (
      <section className="panel" style={{ textAlign: 'center', padding: 40 }}>
        <h2>Loading profile…</h2>
      </section>
    );
  }

  const winRate =
    stats && stats.games_played > 0 ? Math.round((stats.wins / stats.games_played) * 100) : 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <section className="panel">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h2 style={{ margin: 0 }}>{profile?.username ?? 'Player'}</h2>
              <span className="mini-badge brass">ELO {profile?.elo ?? 1000}</span>
              {profile?.is_guest && <span className="mini-badge">GUEST</span>}
            </div>
            {saveMsg && <p style={{ margin: '6px 0 0', fontSize: '0.84rem', color: 'var(--teal)' }}>{saveMsg}</p>}
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {!editingName && (
              <button type="button" className="btn" style={{ padding: '8px 14px', fontSize: '0.85rem' }} onClick={() => setEditingName(true)}>
                Edit Username
              </button>
            )}
            {profile?.is_guest && (
              <button type="button" className="btn btn-brass" style={{ padding: '8px 14px', fontSize: '0.85rem' }} onClick={onUpgradeGuest}>
                Upgrade to Permanent Account
              </button>
            )}
            <button type="button" className="btn" style={{ padding: '8px 14px', fontSize: '0.85rem' }} onClick={onBack}>
              Back
            </button>
          </div>
        </div>

        {editingName && (
          <form onSubmit={saveUsername} style={{ display: 'flex', gap: 8, marginTop: 14, maxWidth: 380 }}>
            <input
              className="text-input"
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              minLength={2}
              maxLength={24}
              required
            />
            <button type="submit" className="btn btn-primary" style={{ padding: '8px 14px' }}>
              Save
            </button>
            <button type="button" className="btn" style={{ padding: '8px 14px' }} onClick={() => setEditingName(false)}>
              Cancel
            </button>
          </form>
        )}

        {/* Lifetime stats */}
        <div className="stats-grid" style={{ marginTop: 20 }}>
          <div className="stat-box">
            <span className="stat-val">{stats?.games_played ?? 0}</span>
            <span className="stat-lbl">Online Matches</span>
          </div>
          <div className="stat-box">
            <span className="stat-val" style={{ color: 'var(--teal)' }}>{stats?.wins ?? 0}</span>
            <span className="stat-lbl">Wins ({winRate}%)</span>
          </div>
          <div className="stat-box">
            <span className="stat-val">{stats?.shots_survived ?? 0}</span>
            <span className="stat-lbl">Clicks Survived</span>
          </div>
          <div className="stat-box">
            <span className="stat-val" style={{ color: 'var(--crimson)' }}>{stats?.times_shot ?? 0}</span>
            <span className="stat-lbl">Times Shot</span>
          </div>
          <div className="stat-box">
            <span className="stat-val" style={{ color: 'var(--brass)' }}>{stats?.death_wishes_triggered ?? 0}</span>
            <span className="stat-lbl">Death Wish Blasts</span>
          </div>
          <div className="stat-box">
            <span className="stat-val">{stats?.death_wishes_backfired ?? 0}</span>
            <span className="stat-lbl">Death Wish Backfires</span>
          </div>
        </div>

        {/* Wins by character */}
        <h3 style={{ margin: '22px 0 10px', fontSize: '0.95rem', color: 'var(--muted)' }}>
          WINS BY CHARACTER
        </h3>
        <div className="seats-grid">
          {CHARACTER_IDS.map((cid) => (
            <div key={cid} className="seat-card">
              <img className="seat-avatar" src={CHARACTER_AVATAR[cid]} alt={CHARACTERS[cid].name} />
              <div className="seat-info" style={{ justifyContent: 'center' }}>
                <div className="seat-name">{CHARACTERS[cid].name}</div>
                <div className="seat-role">
                  <strong style={{ color: 'var(--brass)' }}>{stats?.wins_by_character?.[cid] ?? 0}</strong> wins
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Recent Match History */}
      <section className="panel">
        <h3 style={{ margin: '0 0 12px', fontSize: '0.95rem', color: 'var(--muted)' }}>
          RECENT ONLINE MATCHES
        </h3>
        {history.length === 0 ? (
          <p style={{ color: 'var(--muted)', margin: 0, fontSize: '0.9rem' }}>
            No completed online matches recorded yet. Finish an online room match while signed in to see it here.
          </p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Room</th>
                  <th>Character</th>
                  <th>Result</th>
                  <th>Rounds</th>
                  <th>Ended</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h) => {
                  const won = h.placement === 1 && h.matches?.outcome === 'WIN';
                  const draw = h.matches?.outcome === 'DRAW';
                  return (
                    <tr key={h.match_id}>
                      <td><strong>{h.matches?.room_code ?? '—'}</strong></td>
                      <td>{h.character ? CHARACTERS[h.character].name : '—'}</td>
                      <td>
                        <span className={`mini-badge ${won ? 'brass' : draw ? '' : 'crimson'}`}>
                          {won ? 'VICTORY' : draw ? 'DRAW' : `OUT R${h.eliminated_round ?? '?'}`}
                        </span>
                      </td>
                      <td>{h.matches?.rounds_played ?? '—'}</td>
                      <td style={{ color: 'var(--muted)' }}>
                        {h.matches?.ended_at ? new Date(h.matches.ended_at).toLocaleDateString() : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
