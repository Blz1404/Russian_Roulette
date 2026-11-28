import { useState } from 'react';
import {
  CHARACTERS,
  POWER_UPS,
  type CharacterId,
  type PowerUpId,
} from '@rr/engine';
import {
  CARD_BACK_ART,
  CHARACTER_AVATAR,
  CHARACTER_POWERUP_ART,
  POWERUP_META,
} from '../lib/assets';

export interface HandCardEntry {
  powerUp: PowerUpId;
  usable: boolean;
  disabledReason: string | null;
}

interface PowerUpCardModalProps {
  playerName: string;
  character: CharacterId | null;
  inventory: PowerUpId[];
  inventoryCap: number;
  isPowerUpTurn: boolean;
  canSkip: boolean;
  canUseFn: (pu: PowerUpId) => boolean;
  disabledReasonFn: (pu: PowerUpId) => string | null;
  onPlayCard: (pu: PowerUpId) => void;
  onSkip: () => void;
  onClose: () => void;
}

export function PowerUpCardModal({
  playerName,
  character,
  inventory,
  inventoryCap,
  isPowerUpTurn,
  canSkip,
  canUseFn,
  disabledReasonFn,
  onPlayCard,
  onSkip,
  onClose,
}: PowerUpCardModalProps) {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const charDef = character ? CHARACTERS[character] : null;
  const selectedPowerUp = selectedIdx !== null ? inventory[selectedIdx] ?? null : null;
  const canConfirmSelected = Boolean(
    isPowerUpTurn && selectedPowerUp && canUseFn(selectedPowerUp),
  );

  const getEffectText = (pu: PowerUpId): string => {
    if (pu === 'HEALTH_PACK') {
      return character === 'MEDIC'
        ? 'Immediately restores +1 HP (Medic max: 6 HP).'
        : 'Immediately restores +1 HP (up to 5 HP).';
    }
    if (pu === 'ADD_BULLET') {
      return character === 'GUNSMITH'
        ? 'Gunsmith Passive: +1 live bullet AND you skip your own shot this round!'
        : 'Loads +1 live bullet into the cylinder (stacks up to 6/6).';
    }
    if (pu === 'DEATH_WISH') {
      return character === 'DAREDEVIL'
        ? 'Secretly arm: if shot, deal 2 HP to all others! −2 HP if you pull blank; voided if someone earlier is shot.'
        : 'Secretly arm: if shot, deal 1 HP to all others! −2 HP if you pull blank; voided if someone earlier is shot.';
    }
    return '1-time Gambler card. Deals 1 guaranteed damage to a random surviving enemy.';
  };

  return (
    <div className="modal-backdrop card-hand-backdrop" onClick={onClose}>
      <div className="card-hand-modal" onClick={(e) => e.stopPropagation()}>
        {/* Header with character holding cards art */}
        <div className="card-hand-header">
          <div className="card-hand-player">
            {character && (
              <img
                className="card-hand-portrait"
                src={CHARACTER_POWERUP_ART[character]}
                onError={(e) => {
                  const fallback = CHARACTER_AVATAR[character];
                  if (!e.currentTarget.src.endsWith(fallback)) {
                    e.currentTarget.src = fallback;
                  }
                }}
                alt={charDef?.name ?? playerName}
              />
            )}
            <div>
              <div className="card-hand-eyebrow">
                {isPowerUpTurn ? 'YOUR POWER-UP TURN · PLAY 1 CARD OR SKIP' : 'PEEKING YOUR SECRET HAND'}
              </div>
              <h2 style={{ margin: '2px 0 0' }}>
                {playerName}&apos;s Cards{' '}
                <span style={{ color: 'var(--muted)', fontSize: '0.9rem', fontFamily: 'Inter, sans-serif' }}>
                  ({inventory.length}/{inventoryCap})
                </span>
              </h2>
            </div>
          </div>

          <button type="button" className="pill pill-btn" onClick={onClose}>
            ✕ Close
          </button>
        </div>

        {/* Fanned Playing Cards */}
        {inventory.length === 0 ? (
          <div className="card-hand-empty">
            <img
              src={CARD_BACK_ART}
              alt=""
              className="card-back-empty"
              onError={(e) => (e.currentTarget.style.display = 'none')}
            />
            <p style={{ margin: 0, color: 'var(--muted)' }}>
              Your hand is empty. Survivors draw 1 random card every 3 rounds!
            </p>
          </div>
        ) : (
          <div className="playing-cards-fan">
            {inventory.map((pu, idx) => {
              const meta = POWERUP_META[pu];
              const usable = isPowerUpTurn && canUseFn(pu);
              const reason = disabledReasonFn(pu);
              const isSelected = selectedIdx === idx;
              const mid = (inventory.length - 1) / 2;
              const angle = (idx - mid) * 3.2;
              const liftY = Math.abs(idx - mid) * 5;

              return (
                <button
                  key={`${pu}-${idx}`}
                  type="button"
                  className={[
                    'playing-card',
                    isSelected ? 'selected' : '',
                    !usable && isPowerUpTurn ? 'unusable' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  style={{
                    ['--card-accent' as string]: meta.color,
                    ['--fan-angle' as string]: `${angle}deg`,
                    ['--fan-y' as string]: `${liftY}px`,
                  }}
                  onClick={() => {
                    if (!isPowerUpTurn) {
                      setSelectedIdx(isSelected ? null : idx);
                      return;
                    }
                    if (!usable) return;
                    if (isSelected) {
                      onPlayCard(pu);
                    } else {
                      setSelectedIdx(idx);
                    }
                  }}
                  title={POWER_UPS[pu].description}
                >
                  {/* Top corner pip */}
                  <div className="playing-card-corner top">
                    <span className="corner-icon">{meta.icon}</span>
                    <span className="corner-label">{meta.shortLabel}</span>
                  </div>

                  {/* Card Illustration */}
                  <div className="playing-card-art">
                    {!failedImages[pu] ? (
                      <img
                        src={meta.cardArt}
                        alt={meta.shortLabel}
                        onError={() =>
                          setFailedImages((prev) => ({ ...prev, [pu]: true }))
                        }
                      />
                    ) : (
                      <div className="playing-card-fallback">
                        <span>{meta.icon}</span>
                      </div>
                    )}
                    {pu === 'DEATH_WISH' && (
                      <span className="card-secret-ribbon">SECRET PLAY</span>
                    )}
                    {pu === 'LUCKY_DRAW' && (
                      <span className="card-secret-ribbon purple">1-TIME UNIQUE</span>
                    )}
                  </div>

                  {/* Card Title & Rules Text */}
                  <div className="playing-card-body">
                    <div className="playing-card-title font-display">{meta.shortLabel}</div>
                    <p className="playing-card-desc">{getEffectText(pu)}</p>
                  </div>

                  {/* Status / CTA footer */}
                  <div className="playing-card-footer">
                    {!isPowerUpTurn ? (
                      <span className="card-state-pill muted">Wait for Power-Up Phase</span>
                    ) : !usable ? (
                      <span className="card-state-pill blocked">{reason ?? 'Cannot use now'}</span>
                    ) : isSelected ? (
                      <span className="card-state-pill confirm">Click Again to Play!</span>
                    ) : (
                      <span className="card-state-pill ready">Select Card</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* Bottom action bar */}
        <div className="card-hand-actions">
          <div style={{ fontSize: '0.84rem', color: 'var(--muted)' }}>
            {isPowerUpTurn
              ? selectedPowerUp
                ? `Selected: ${POWERUP_META[selectedPowerUp].shortLabel} — click "Play Selected Card" or click the card again.`
                : 'Click a card to select it, or skip to save your cards for a later round.'
              : 'Your cards are hidden from all other players.'}
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {isPowerUpTurn && selectedPowerUp && (
              <button
                type="button"
                className="btn btn-primary"
                disabled={!canConfirmSelected}
                onClick={() => onPlayCard(selectedPowerUp)}
              >
                {POWERUP_META[selectedPowerUp].icon} Play {POWERUP_META[selectedPowerUp].shortLabel}
              </button>
            )}
            {isPowerUpTurn && (
              <button
                type="button"
                className="btn"
                disabled={!canSkip}
                onClick={() => {
                  onSkip();
                  onClose();
                }}
              >
                Skip Power-Up Turn
              </button>
            )}
            <button type="button" className="btn" onClick={onClose}>
              Back to Table
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
