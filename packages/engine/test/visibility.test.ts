import { describe, expect, it } from 'vitest';
import { filterEventsFor, viewFor } from '../src/visibility';
import { act, arrange, BANG, pull, skipAll, startGame, use } from './helpers';

describe('hidden information', () => {
  it('opponents cannot tell a Death Wish from a skip', () => {
    const s = startGame(['GAMBLER', 'MEDIC']);
    const dw = use(s, 'DEATH_WISH');
    const skip = act(s, { type: 'SKIP_POWERUP', playerId: 'p0' });

    expect(filterEventsFor(dw.events, 'p1')).toEqual(filterEventsFor(skip.events, 'p1'));
    expect(filterEventsFor(dw.events, 'p0')).toContainEqual({ type: 'POWERUP_USED', playerId: 'p0', powerUp: 'DEATH_WISH', visibleTo: 'p0' });
  });

  it('views hide opponent inventories and Death Wish status but show HP and bullets', () => {
    const s = use(startGame(['GAMBLER', 'MEDIC']), 'DEATH_WISH').state;

    const opp = viewFor(s, 'p1');
    expect(opp.players[0]).toMatchObject({ inventory: null, deathWishActive: null, hp: 3, character: 'GAMBLER' });
    expect(opp.players[1]!.inventory).toEqual(['HEALTH_PACK', 'HEALTH_PACK']);
    expect(opp.liveBullets).toBe(1);

    const own = viewFor(s, 'p0');
    expect(own.players[0]).toMatchObject({ inventory: ['HEALTH_PACK', 'LUCKY_DRAW'], deathWishActive: true });

    const spectator = viewFor(s, null);
    expect(spectator.players.every((p) => p.inventory === null && p.deathWishActive === null)).toBe(true);
  });

  it('power-up grants are private', () => {
    const events = [
      { type: 'POWERUPS_DISTRIBUTED' as const, round: 3 },
      { type: 'POWERUP_GRANTED' as const, playerId: 'p0', powerUp: 'DEATH_WISH' as const, visibleTo: 'p0' },
      { type: 'POWERUP_GRANTED' as const, playerId: 'p1', powerUp: 'ADD_BULLET' as const, visibleTo: 'p1' },
    ];
    expect(filterEventsFor(events, 'p1')).toEqual([events[0], events[2]]);
  });

  it('Death Wish is revealed publicly when it triggers', () => {
    let s = use(startGame(['GAMBLER', 'MEDIC', 'GUNSMITH']), 'DEATH_WISH').state;
    s = skipAll(s);
    const r = pull(s, [BANG]);
    expect(filterEventsFor(r.events, 'p1')).toContainEqual({ type: 'DEATH_WISH_TRIGGERED', playerId: 'p0' });
  });

  it('everything is revealed at game over', () => {
    let s = skipAll(arrange(startGame(['MEDIC', 'GAMBLER']), (x) => (x.players[0]!.hp = 1)));
    s = pull(s, [BANG]).state;
    const v = viewFor(s, 'p0');
    expect(v.players[1]!.inventory).toEqual(['HEALTH_PACK', 'DEATH_WISH', 'LUCKY_DRAW']);
  });

  it('views are deep copies', () => {
    const s = startGame(['MEDIC', 'GAMBLER']);
    const v = viewFor(s, 'p0');
    v.players[0]!.inventory!.push('DEATH_WISH');
    expect(s.players[0]!.inventory).toEqual(['HEALTH_PACK', 'HEALTH_PACK']);
  });
});
