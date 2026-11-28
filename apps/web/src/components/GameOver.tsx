import { CHARACTERS, type GameState } from '@rr/engine';
import { CHARACTER_AVATAR, getCharacterPoseUrl } from '../lib/assets';

interface GameOverProps {
  state: GameState;
  onRematch: () => void;
  onMenu: () => void;
}

export function GameOver({ state, onRematch, onMenu }: GameOverProps) {
  const outcome = state.outcome;
  const winner =
    outcome?.type === 'WIN'
      ? state.players.find((p) => p.id === outcome.winnerId)
      : null;

  return (
    <section className="panel gameover-card">
      {winner?.character && (
        <img
          className="winner-banner-art"
          src={getCharacterPoseUrl(winner.character, 'relieved')}
          onError={(e) => {
            const fallback = CHARACTER_AVATAR[winner.character!];
            if (!e.currentTarget.src.endsWith(fallback)) e.currentTarget.src = fallback;
          }}
          alt={winner.name}
        />
      )}
      <h1 style={{ margin: 0 }}>
        {winner ? `${winner.name} Survives!` : 'Mutual Destruction — Draw'}
      </h1>
      <p style={{ margin: 0, color: 'var(--muted)' }}>
        Match lasted <strong>{state.round}</strong> rounds.
      </p>

      <div className="seats-grid" style={{ width: '100%', maxWidth: 780, marginTop: 8 }}>
        {state.players.map((p) => (
          <div key={p.id} className={`seat-card ${p.alive ? 'active' : 'dead'}`}>
            {p.character && (
              <img
                className="seat-avatar"
                src={getCharacterPoseUrl(p.character, p.alive ? 'relieved' : 'eliminated')}
                onError={(e) => {
                  const fallback = CHARACTER_AVATAR[p.character!];
                  if (!e.currentTarget.src.endsWith(fallback)) e.currentTarget.src = fallback;
                }}
                alt={p.name}
              />
            )}
            <div className="seat-info" style={{ textAlign: 'left' }}>
              <div className="seat-name">{p.name}</div>
              <div className="seat-role">{p.character ? CHARACTERS[p.character].name : ''}</div>
              <div className="seat-role">
                {p.alive
                  ? `Winner · ${p.hp}/${p.maxHp} HP`
                  : `Eliminated Round ${p.eliminatedRound ?? '?'}`}
              </div>
            </div>
          </div>
        ))}
      </div>

      <div style={{ display: 'flex', gap: 12, marginTop: 10 }}>
        <button type="button" className="btn btn-primary" onClick={onRematch}>
          Play Again
        </button>
        <button type="button" className="btn" onClick={onMenu}>
          Main Menu
        </button>
      </div>
    </section>
  );
}
