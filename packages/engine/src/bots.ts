import { CHARACTERS } from './ruleset';
import type { Rng } from './rng';
import type { Action, PowerUpId } from './types';
import type { GameView } from './visibility';

/**
 * A bot sees only what a human in its seat would see (a filtered GameView) plus its legal actions.
 * Must return one of `legal`.
 */
export type Bot = (view: GameView, legal: Action[], rng: Rng) => Action;

export const randomBot: Bot = (_view, legal, rng) => {
  if (legal.length === 0) throw new Error('randomBot: no legal actions');
  return legal[rng.int(legal.length)]!;
};

/** Simple expected-value heuristics. Good enough for balance testing and as a disconnect stand-in. */
export const heuristicBot: Bot = (view, legal, rng) => {
  if (legal.length === 0) throw new Error('heuristicBot: no legal actions');

  const pull = legal.find((a) => a.type === 'PULL_TRIGGER');
  if (pull) return pull;
  if (view.phase === 'CHARACTER_SELECT') return legal[rng.int(legal.length)]!;

  const me = view.players.find((p) => p.id === view.viewerId);
  if (!me) return legal[0]!;
  const can = (pu: PowerUpId) => legal.find((a) => a.type === 'USE_POWERUP' && a.powerUp === pu);
  const skip = legal.find((a) => a.type === 'SKIP_POWERUP')!;

  const charDef = me.character ? CHARACTERS[me.character] : null;
  const opponents = view.players.filter((p) => p.alive && p.id !== me.id);
  const avgOppHp = opponents.reduce((s, o) => s + o.hp, 0) / Math.max(1, opponents.length);
  const r = view.ruleset;
  const pShot = view.liveBullets / r.chambers;

  const heal = can('HEALTH_PACK');
  const add = can('ADD_BULLET');
  const dw = can('DEATH_WISH');
  const lucky = can('LUCKY_DRAW');

  // 1. Gunsmith passive: Add Bullet dodges this round's shot AND loads the gun.
  if (add && charDef?.addBulletSkipsOwnShot) return add;

  // 2. Gambler's Lucky Draw: finish off a 1-HP enemy immediately if possible.
  if (lucky && opponents.some((o) => o.hp === 1)) return lucky;

  // 3. Low HP: heal first.
  if (heal && me.hp <= 2) return heal;

  // 4. Death Wish when expected value is positive and the backfire won't kill us.
  if (dw && me.hp > r.deathWishPenalty) {
    const blast = charDef?.deathWishBlastDamage ?? r.deathWishBlastDamage;
    const gain = pShot * opponents.length * blast;
    const loss = (1 - pShot) * r.deathWishPenalty;
    if (gain >= loss) return dw;
  }

  // 5. Gambler's Lucky Draw: strong free damage when not urgently healing.
  if (lucky) return lucky;

  // 6. Add bullets when we can afford the risk better than opponents.
  if (add && (me.hp >= avgOppHp + 1 || (me.hp >= 3 && opponents.some((o) => o.hp === 1)))) return add;

  // 7. Top up HP.
  if (heal) return heal;

  return skip;
};
