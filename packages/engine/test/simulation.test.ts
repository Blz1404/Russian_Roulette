import { describe, expect, it } from 'vitest';
import { heuristicBot, randomBot } from '../src/bots';
import { getLegalActions } from '../src/legal';
import { createSeededRng } from '../src/rng';
import { runMatch } from '../src/simulation';
import { startGame } from './helpers';

describe('legal actions', () => {
  it('lists only usable power-ups for the active player', () => {
    const s = startGame(['MEDIC', 'GAMBLER']);
    expect(getLegalActions(s, 'p0')).toEqual([
      { type: 'SKIP_POWERUP', playerId: 'p0' },
      { type: 'USE_POWERUP', playerId: 'p0', powerUp: 'HEALTH_PACK' },
    ]);
    expect(getLegalActions(s, 'p1')).toEqual([]);
  }, 15_000);
});

describe('simulation', () => {
  it('is deterministic for a given seed', () => {
    const run = () => runMatch({ bots: [heuristicBot, heuristicBot, heuristicBot], rng: createSeededRng('seed-42'), recordEvents: true });
    const a = run();
    const b = run();
    expect(a.events).toEqual(b.events);
    expect(a.outcome).toEqual(b.outcome);
  });

  it('plays thousands of random games without illegal states', () => {
    const rng = createSeededRng('fuzz');
    for (let i = 0; i < 1500; i++) {
      const n = 2 + (i % 3);
      const bots = Array.from({ length: n }, (_, k) => ((i + k) % 2 === 0 ? randomBot : heuristicBot));
      const res = runMatch({ bots, rng, recordEvents: true });

      const s = res.finalState;
      expect(s.phase).toBe('GAME_OVER');
      const alive = s.players.filter((p) => p.alive);
      if (res.outcome.type === 'WIN') expect(alive.map((p) => p.id)).toEqual([res.outcome.winnerId]);
      else expect(alive).toHaveLength(0);

      for (const p of s.players) {
        expect(p.hp).toBeGreaterThanOrEqual(0);
        expect(p.hp).toBeLessThanOrEqual(p.maxHp);
        expect(p.inventory.length).toBeLessThanOrEqual(s.ruleset.inventoryCap);
      }
      for (const e of res.events) {
        if (e.type === 'TRIGGER_PULLED') {
          expect(e.liveBullets).toBeGreaterThanOrEqual(1);
          expect(e.liveBullets).toBeLessThanOrEqual(6);
        }
        if (e.type === 'POWERUP_USED' && e.hp !== undefined) {
          expect(e.hp).toBeLessThanOrEqual(s.players.find((p) => p.id === e.playerId)!.maxHp);
        }
      }
    }
  }, 15_000);
});
