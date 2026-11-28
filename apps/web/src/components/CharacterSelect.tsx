import { CHARACTER_IDS, CHARACTERS, type CharacterId } from '@rr/engine';
import { CHARACTER_AVATAR, CHARACTER_META, POWERUP_META } from '../lib/assets';

interface CharacterSelectProps {
  playerName: string;
  onSelect: (character: CharacterId) => void;
}

export function CharacterSelect({ playerName, onSelect }: CharacterSelectProps) {
  return (
    <section className="panel">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <h2 style={{ margin: 0 }}>Choose Your Character</h2>
          <p style={{ margin: '4px 0 0', color: 'var(--muted)', fontSize: '0.92rem' }}>
            Picking for <strong style={{ color: 'var(--text)' }}>{playerName}</strong> · Everyone starts at 3 HP.
          </p>
        </div>
      </div>

      <div className="char-grid">
        {CHARACTER_IDS.map((id) => {
          const def = CHARACTERS[id];
          const meta = CHARACTER_META[id];
          return (
            <button
              key={id}
              type="button"
              className="char-card"
              style={{ ['--accent' as string]: meta.accent }}
              onClick={() => onSelect(id)}
            >
              <div className="char-img-wrap">
                <img src={CHARACTER_AVATAR[id]} alt={def.name} />
              </div>
              <div className="char-body">
                <div className="char-title-row">
                  <h3>{def.name}</h3>
                  <span className="passive-tag">{meta.passiveLabel}</span>
                </div>
                <p className="char-desc">{meta.passiveDetail}</p>
                <div className="kit-row">
                  {def.startingKit.map((pu, idx) => (
                    <span key={`${pu}-${idx}`} className="kit-chip">
                      <span style={{ color: POWERUP_META[pu].color, marginRight: 4 }}>
                        {POWERUP_META[pu].icon}
                      </span>
                      {POWERUP_META[pu].shortLabel}
                    </span>
                  ))}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
