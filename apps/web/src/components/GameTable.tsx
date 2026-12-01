import { useState } from 'react';
import {
  CHARACTERS,
  type Action,
  type GameView,
  type PowerUpId,
} from '@rr/engine';
import {
  CARD_BACK_ART,
  CHARACTER_AVATAR,
  getCharacterPoseUrl,
  POWERUP_META,
  type CharacterPose,
} from '../lib/assets';
import type { LogEntry } from '../lib/eventFormat';
import type { ArenaBurst, SeatPopup, TransientPose } from '../lib/reactions';
import { sfx } from '../lib/sound';
import { PowerUpCardModal } from './PowerUpCardModal';
import { RevolverCylinder } from './RevolverCylinder';

interface GameTableProps {
  view: GameView;
  legal: Action[];
  isHumanTurn: boolean;
  waitingOnBot: boolean;
  spinning: boolean;
  flashBang: boolean;
  callout: { text: string; tone: 'danger' | 'safe' | 'neutral' } | null;
  transientPoses: Record<string, TransientPose>;
  popups: SeatPopup[];
  arenaBurst: ArenaBurst;
  spotlightHoldId?: string | null;
  log: LogEntry[];
  onAction: (action: Action) => void;
}

export function GameTable({
  view,
  legal,
  isHumanTurn,
  waitingOnBot,
  spinning,
  flashBang,
  callout,
  transientPoses,
  popups,
  arenaBurst,
  spotlightHoldId,
  log,
  onAction,
}: GameTableProps) {
  const [handOpen, setHandOpen] = useState(false);
  const activePlayer = view.players.find((p) => p.id === view.activePlayerId);
  const viewer = view.players.find((p) => p.id === view.viewerId);
  const hand = viewer?.inventory ?? [];

  const canUse = (pu: PowerUpId) =>
    legal.some((a) => a.type === 'USE_POWERUP' && a.powerUp === pu);

  const disabledReason = (pu: PowerUpId): string | null => {
    if (!viewer) return null;
    if (pu === 'HEALTH_PACK' && viewer.hp >= viewer.maxHp) {
      return `HP Full (${viewer.hp}/${viewer.maxHp})`;
    }
    if (pu === 'ADD_BULLET' && view.liveBullets >= view.ruleset.maxBullets) {
      return `Cylinder Full (${view.liveBullets}/${view.ruleset.chambers})`;
    }
    if (pu === 'DEATH_WISH' && viewer.deathWishActive) {
      return 'Already Armed';
    }
    return null;
  };

  const openHand = () => {
    sfx.cardFlip();
    setHandOpen(true);
  };

  const canSkip = legal.some((a) => a.type === 'SKIP_POWERUP');
  const canPull = legal.some((a) => a.type === 'PULL_TRIGGER');
  const isPowerUpTurn = Boolean(isHumanTurn && view.phase === 'POWERUP' && !spinning);

  const phaseTitle = view.phase === 'POWERUP' ? 'PHASE 1 · POWER-UP PHASE' : 'PHASE 2 · SHOOTING PHASE';
  const risingTensionActive =
    view.ruleset.risingTensionStartRound !== null &&
    view.round >= view.ruleset.risingTensionStartRound;

  const turnActor = activePlayer
    ? {
        name: activePlayer.name,
        avatarUrl: activePlayer.character ? CHARACTER_AVATAR[activePlayer.character] : null,
        isViewer: isHumanTurn,
        prompt: isHumanTurn
          ? view.phase === 'POWERUP'
            ? 'Choose a Power-Up card below or Skip'
            : spinning
              ? 'Spinning the cylinder…'
              : 'Spin & pull the trigger!'
          : view.phase === 'POWERUP'
            ? `${activePlayer.name} is deciding on a Power-Up…`
            : spinning
              ? `${activePlayer.name} is spinning the cylinder…`
              : `${activePlayer.name} has the revolver…`,
      }
    : null;

  return (
    <>
      <div className={`phase-banner ${isHumanTurn ? 'your-turn-banner' : ''}`}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <strong className="font-display" style={{ fontSize: '1.05rem' }}>
            ROUND {view.round}
          </strong>
          {risingTensionActive && (
            <span className="mini-badge crimson" title="Bloodless rounds automatically add +1 live bullet">
              ☠ RISING TENSION
            </span>
          )}
          <span style={{ color: 'var(--muted)' }}>|</span>
          <span style={{ color: 'var(--brass)', fontWeight: 700, fontSize: '0.88rem' }}>{phaseTitle}</span>
        </div>
        <div className="phase-turn-indicator">
          {activePlayer ? (
            isHumanTurn ? (
              <span className="turn-chip mine">⚡ YOUR TURN — ACT NOW</span>
            ) : (
              <span className="turn-chip other">
                <span className="turn-pulse-dot" />
                Turn: <strong>{activePlayer.name}</strong>
                {waitingOnBot && <span style={{ color: 'var(--muted)' }}> (thinking…)</span>}
              </span>
            )
          ) : (
            'Resolving…'
          )}
        </div>
      </div>

      <div className={`table-layout ${arenaBurst !== 'none' ? `arena-burst-${arenaBurst}` : ''}`}>
        <div className="arena">
          {arenaBurst === 'death-wish' && <div className="death-wish-shockwave" aria-hidden="true" />}

          {/* Featured Active Turn Showcase + Compact Waiting Roster */}
          {(() => {
            const spotlightId = spotlightHoldId ?? view.activePlayerId ?? view.players[0]?.id;
            const featured =
              view.players.find((p) => p.id === spotlightId) ??
              activePlayer ??
              view.players[0]!;
            const waitingPlayers = view.players.filter((p) => p.id !== featured.id);

            const renderSeat = (p: (typeof view.players)[number], isFeatured: boolean) => {
              const isActive = p.id === view.activePlayerId;
              const isViewer = p.id === view.viewerId;
              const showDW = Boolean(p.deathWishActive);
              const charDef = p.character ? CHARACTERS[p.character] : null;

              const pose: CharacterPose = !p.alive
                ? 'eliminated'
                : transientPoses[p.id]
                  ? transientPoses[p.id]!
                  : view.phase === 'SHOOTING' && isActive
                    ? 'aiming'
                    : showDW
                      ? 'deathWish'
                      : view.phase === 'POWERUP'
                        ? 'drawing'
                        : 'idle';

              const seatPopups = popups.filter((pop) => pop.playerId === p.id);

              return (
                <div
                  key={p.id}
                  className={[
                    'seat-card',
                    'seat-card-comic',
                    isFeatured ? 'featured-seat' : 'compact-waiting-seat',
                    `pose-${pose}`,
                    isActive ? 'active' : 'inactive-turn',
                    isActive && isViewer ? 'active-self' : '',
                    showDW ? 'death-wish' : '',
                    !p.alive ? 'dead' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  {isFeatured && (
                    <div className={`seat-turn-ribbon ${isViewer && isActive ? 'self' : 'opponent'}`}>
                      {!isActive
                        ? `${p.name.toUpperCase()} — RESULT`
                        : isViewer
                          ? '⚡ YOUR TURN'
                          : `▶ ${p.name.toUpperCase()}'S TURN`}
                    </div>
                  )}

                  {seatPopups.length > 0 && (
                    <div className="seat-popups" aria-live="polite">
                      {seatPopups.map((pop) => (
                        <span key={pop.id} className={`seat-popup ${pop.tone}`}>
                          {pop.text}
                        </span>
                      ))}
                    </div>
                  )}

                  {p.character && (
                    <div className="seat-portrait-banner">
                      <img
                        key={`${p.character}-${pose}`}
                        className="seat-portrait-img"
                        src={getCharacterPoseUrl(p.character, pose)}
                        onError={(e) => {
                          const fallback = CHARACTER_AVATAR[p.character!];
                          if (!e.currentTarget.src.endsWith(fallback)) {
                            e.currentTarget.src = fallback;
                          }
                        }}
                        alt={`${charDef?.name ?? p.name} (${pose})`}
                      />
                      <div className="seat-portrait-fx" aria-hidden="true" />
                      {pose === 'aiming' && (
                        <span className="pose-pill aiming">
                          {spinning ? 'SPINNING…' : 'AIMING'}
                        </span>
                      )}
                      {pose === 'hit' && <span className="pose-pill hit">HIT!</span>}
                      {pose === 'relieved' && <span className="pose-pill safe">SAFE</span>}
                      {!p.alive && <span className="pose-pill dead">OUT</span>}
                    </div>
                  )}

                  <div className="seat-info">
                    <div className="seat-top-line">
                      <div className="seat-name">
                        <span>{p.name}</span>
                        {isViewer && <span className="mini-badge">YOU</span>}
                      </div>
                      <div className="seat-role">{charDef?.name ?? 'Picking…'}</div>
                    </div>

                    <div className="hp-row" aria-label={`${p.hp} of ${p.maxHp} HP`}>
                      {Array.from({ length: p.maxHp }, (_, i) => (
                        <span
                          key={i}
                          className={[
                            'hp-pip',
                            i < p.hp ? 'filled' : '',
                            i >= 5 ? 'medic-extra' : '',
                          ]
                            .filter(Boolean)
                            .join(' ')}
                        />
                      ))}
                      <span style={{ fontSize: '0.75rem', color: 'var(--muted)', marginLeft: 4 }}>
                        {p.hp}/{p.maxHp}
                      </span>
                    </div>

                    <div className="badge-row">
                      {!p.alive && <span className="mini-badge crimson">ELIMINATED</span>}
                      {showDW && <span className="mini-badge crimson">☠ DEATH WISH ARMED</span>}
                      {p.skipNextShot && <span className="mini-badge brass">SKIPPING SHOT</span>}
                    </div>
                  </div>
                </div>
              );
            };

            return (
              <div className="stage-seats-split">
                <div className="featured-seat-col">{renderSeat(featured, true)}</div>
                <div className="waiting-seats-col">
                  <div className="waiting-col-label">WAITING PLAYERS</div>
                  <div className="waiting-seats-list">
                    {waitingPlayers.map((wp) => renderSeat(wp, false))}
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Revolver center */}
          <RevolverCylinder
            liveBullets={view.liveBullets}
            chambers={view.ruleset.chambers}
            spinning={spinning}
            flashBang={flashBang}
            callout={callout}
            turnActor={turnActor}
          />

          {/* Player action dock */}
          <div className={`dock ${isHumanTurn ? 'your-turn-dock' : ''}`}>
            <div className="dock-header">
              <div>
                <strong>{viewer ? `${viewer.name}'s Secret Deck` : 'Spectating'}</strong>
                {viewer?.inventory && (
                  <span style={{ color: 'var(--muted)', fontSize: '0.82rem', marginLeft: 8 }}>
                    ({hand.length} / {view.ruleset.inventoryCap} cards · hidden from opponents)
                  </span>
                )}
              </div>
              {viewer && (
                <button
                  type="button"
                  className="pill pill-btn"
                  onClick={openHand}
                >
                  🃏 Inspect Cards ({hand.length})
                </button>
              )}
            </div>

            {view.phase === 'SHOOTING' && isHumanTurn && viewer ? (
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ flex: 1, minWidth: 220, padding: '16px', fontSize: '1.08rem' }}
                  disabled={!canPull || spinning}
                  onClick={() => onAction({ type: 'PULL_TRIGGER', playerId: viewer.id })}
                >
                  {spinning ? 'Spinning Cylinder…' : 'Spin & Pull Trigger'}
                </button>
              </div>
            ) : (
              <div className="dock-powerup-bar">
                {/* Mini fanned card preview */}
                <button
                  type="button"
                  className={`mini-deck-trigger ${isPowerUpTurn ? 'pulse-turn' : ''}`}
                  onClick={openHand}
                  disabled={!viewer}
                >
                  <div className="mini-card-stack">
                    {hand.length > 0 ? (
                      hand.slice(0, 5).map((pu, idx) => (
                        <span
                          key={`${pu}-${idx}`}
                          className="mini-card-thumb"
                          style={{
                            ['--mini-rot' as string]: `${(idx - (Math.min(hand.length, 5) - 1) / 2) * 7}deg`,
                            borderColor: POWERUP_META[pu].color,
                          }}
                        >
                          <img
                            src={POWERUP_META[pu].cardArt}
                            alt=""
                            onError={(e) => {
                              e.currentTarget.src = CARD_BACK_ART;
                            }}
                          />
                        </span>
                      ))
                    ) : (
                      <span className="mini-card-thumb empty">∅</span>
                    )}
                  </div>
                  <div className="mini-deck-copy">
                    <span className="mini-deck-title font-display">
                      {isPowerUpTurn ? '🃏 Select Power-Up Card' : '🃏 View Power-Up Cards'}
                    </span>
                    <span className="mini-deck-sub">
                      {hand.length > 0
                        ? isPowerUpTurn
                          ? `You have ${hand.length} card${hand.length === 1 ? '' : 's'} — click to fan out & play`
                          : `${hand.length} card${hand.length === 1 ? '' : 's'} in hand · click to peek`
                        : `No cards left · next draw on Round ${
                            Math.ceil((view.round + 1) / view.ruleset.powerUpInterval) *
                            view.ruleset.powerUpInterval
                          }`}
                    </span>
                  </div>
                </button>

                {isPowerUpTurn && viewer && (
                  <div className="dock-turn-btns">
                    <button
                      type="button"
                      className="btn btn-brass"
                      onClick={openHand}
                    >
                      🃏 Choose Card ({hand.length})
                    </button>
                    <button
                      type="button"
                      className="btn"
                      disabled={!canSkip || spinning}
                      onClick={() => onAction({ type: 'SKIP_POWERUP', playerId: viewer.id })}
                    >
                      Skip Power-Up
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Event feed */}
        <aside className="feed">
          <h3 className="font-display">MATCH FEED</h3>
          <div className="feed-list">
            {log.length === 0 && (
              <div className="feed-item muted">The cylinder is loaded with 1 live round…</div>
            )}
            {log.map((entry) => (
              <div key={entry.id} className={`feed-item ${entry.tone}`}>
                {entry.text}
              </div>
            ))}
          </div>
        </aside>
      </div>

      {handOpen && viewer && (
        <PowerUpCardModal
          playerName={viewer.name}
          character={viewer.character}
          inventory={hand}
          inventoryCap={view.ruleset.inventoryCap}
          isPowerUpTurn={isPowerUpTurn}
          canSkip={canSkip && !spinning}
          canUseFn={canUse}
          disabledReasonFn={disabledReason}
          onPlayCard={(pu) => {
            onAction({ type: 'USE_POWERUP', playerId: viewer.id, powerUp: pu });
            setHandOpen(false);
          }}
          onSkip={() => onAction({ type: 'SKIP_POWERUP', playerId: viewer.id })}
          onClose={() => setHandOpen(false)}
        />
      )}
    </>
  );
}
