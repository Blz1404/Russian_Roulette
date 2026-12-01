import { describe, expect, it } from 'vitest';
import { applyAction, createGame } from '../src/engine';
import { createScriptedRng } from '../src/rng';
import { act, arrange, BANG, CLICK, player, pull, skipAll, startGame, tryAct, types, use } from './helpers';

describe('createGame', () => {
  it('rejects bad player counts and duplicate ids', () => {
    expect(() => createGame({ players: [{ id: 'a', name: 'A' }] })).toThrow();
    expect(() => createGame({ players: ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, name: id })) })).toThrow();
    expect(() => createGame({ players: [{ id: 'a', name: 'A' }, { id: 'a', name: 'B' }] })).toThrow();
  });

  it('rejects invalid rulesets', () => {
    const players = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }];
    expect(() => createGame({ players, ruleset: { maxBullets: 7 } })).toThrow();
    expect(() => createGame({ players, ruleset: { powerUpWeights: { HEALTH_PACK: 0, ADD_BULLET: 0, DEATH_WISH: 0 } } })).toThrow();
  });

  it('starts in character select with 3 HP and a 1/6 gun', () => {
    const s = createGame({ players: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }] });
    expect(s.phase).toBe('CHARACTER_SELECT');
    expect(s.liveBullets).toBe(1);
    expect(s.players.every((p) => p.hp === 3)).toBe(true);
  });
});

describe('character select', () => {
  it('applies starting kits and Medic max HP of 6 (others 5)', () => {
    const s = startGame(['MEDIC', 'GUNSMITH', 'DAREDEVIL', 'GAMBLER']);
    expect(player(s, 'p0')).toMatchObject({ character: 'MEDIC', maxHp: 6, hp: 3, inventory: ['HEALTH_PACK', 'HEALTH_PACK'] });
    expect(player(s, 'p1')).toMatchObject({ maxHp: 5, inventory: ['ADD_BULLET', 'ADD_BULLET'] });
    expect(player(s, 'p2')).toMatchObject({ maxHp: 5, inventory: ['ADD_BULLET', 'DEATH_WISH'] });
    expect(player(s, 'p3')).toMatchObject({ maxHp: 5, inventory: ['HEALTH_PACK', 'DEATH_WISH', 'LUCKY_DRAW'] });
  });

  it('starts round 1 in the power-up phase once everyone has picked', () => {
    const s = startGame(['MEDIC', 'GAMBLER']);
    expect(s).toMatchObject({ phase: 'POWERUP', round: 1, activePlayerId: 'p0', roundOrder: ['p0', 'p1'] });
    expect(s.version).toBe(2);
  });

  it('rejects double picks and enforces unique characters when enabled', () => {
    let s = createGame({ players: [{ id: 'p0', name: 'A' }, { id: 'p1', name: 'B' }, { id: 'p2', name: 'C' }], ruleset: { uniqueCharacters: true } });
    s = act(s, { type: 'SELECT_CHARACTER', playerId: 'p0', character: 'MEDIC' }).state;
    expect(tryAct(s, { type: 'SELECT_CHARACTER', playerId: 'p0', character: 'GAMBLER' })).toMatchObject({ ok: false, error: { code: 'ALREADY_SELECTED' } });
    expect(tryAct(s, { type: 'SELECT_CHARACTER', playerId: 'p1', character: 'MEDIC' })).toMatchObject({ ok: false, error: { code: 'CHARACTER_TAKEN' } });
  });

  it('allows duplicate characters by default', () => {
    const s = startGame(['MEDIC', 'MEDIC']);
    expect(s.phase).toBe('POWERUP');
  });
});

describe('validation', () => {
  const s = startGame(['MEDIC', 'GAMBLER']);

  it('rejects acting out of turn, in the wrong phase, or with missing items', () => {
    expect(tryAct(s, { type: 'SKIP_POWERUP', playerId: 'p1' })).toMatchObject({ ok: false, error: { code: 'NOT_YOUR_TURN' } });
    expect(tryAct(s, { type: 'PULL_TRIGGER', playerId: 'p0' })).toMatchObject({ ok: false, error: { code: 'WRONG_PHASE' } });
    expect(tryAct(s, { type: 'USE_POWERUP', playerId: 'p0', powerUp: 'DEATH_WISH' })).toMatchObject({ ok: false, error: { code: 'NO_SUCH_POWERUP' } });
    expect(tryAct(s, { type: 'SKIP_POWERUP', playerId: 'nobody' })).toMatchObject({ ok: false, error: { code: 'UNKNOWN_PLAYER' } });
    expect(tryAct(s, { type: 'SELECT_CHARACTER', playerId: 'p0', character: 'MEDIC' })).toMatchObject({ ok: false, error: { code: 'WRONG_PHASE' } });
  });

  it('never mutates the input state', () => {
    const before = structuredClone(s);
    applyAction(s, { type: 'USE_POWERUP', playerId: 'p0', powerUp: 'HEALTH_PACK' }, createScriptedRng([]));
    expect(s).toEqual(before);
  });
});

describe('power-ups', () => {
  it('Health Pack heals +1 and is rejected at max HP', () => {
    const s0 = startGame(['MEDIC', 'GAMBLER']);
    const { state, events } = use(s0, 'HEALTH_PACK');
    expect(player(state, 'p0')).toMatchObject({ hp: 4, inventory: ['HEALTH_PACK'] });
    expect(events).toContainEqual({ type: 'POWERUP_USED', playerId: 'p0', powerUp: 'HEALTH_PACK', hp: 4 });
    expect(state.activePlayerId).toBe('p1');

    // Gambler capped at 5
    const capped = arrange(state, (s) => (player(s, 'p1').hp = 5));
    expect(tryAct(capped, { type: 'USE_POWERUP', playerId: 'p1', powerUp: 'HEALTH_PACK' })).toMatchObject({ ok: false, error: { code: 'HP_FULL' } });
  });

  it('Medic passive: can heal up to 6 HP but not beyond', () => {
    const s5 = arrange(startGame(['MEDIC', 'GAMBLER']), (s) => (player(s, 'p0').hp = 5));
    expect(player(use(s5, 'HEALTH_PACK').state, 'p0').hp).toBe(6);
    const s6 = arrange(s5, (s) => (player(s, 'p0').hp = 6));
    expect(tryAct(s6, { type: 'USE_POWERUP', playerId: 'p0', powerUp: 'HEALTH_PACK' })).toMatchObject({ ok: false, error: { code: 'HP_FULL' } });
  });

  it('Add Bullet adds +1 live round and is rejected at 6/6', () => {
    const s0 = startGame(['GUNSMITH', 'GAMBLER']);
    const { state } = use(s0, 'ADD_BULLET');
    expect(state.liveBullets).toBe(2);
    const full = arrange(s0, (s) => (s.liveBullets = 6));
    expect(tryAct(full, { type: 'USE_POWERUP', playerId: 'p0', powerUp: 'ADD_BULLET' })).toMatchObject({ ok: false, error: { code: 'GUN_FULL' } });
  });

  it('only one power-up per player per power-up phase', () => {
    const { state } = use(startGame(['MEDIC', 'GAMBLER']), 'HEALTH_PACK');
    expect(tryAct(state, { type: 'USE_POWERUP', playerId: 'p0', powerUp: 'HEALTH_PACK' })).toMatchObject({ ok: false, error: { code: 'NOT_YOUR_TURN' } });
  });

  it('grants 1 random power-up to each survivor at the start of round 3, respecting the cap of 6', () => {
    let s = startGame(['MEDIC', 'GAMBLER']);
    // Round 1 (order p0, p1)
    s = skipAll(s);
    s = pull(s, [CLICK]).state;
    s = pull(s, [CLICK]).state;
    // Round 2 (order p1, p0)
    expect(s.round).toBe(2);
    s = skipAll(s);
    s = pull(s, [CLICK]).state;
    const beforeLastShot = s;
    // Last shot of round 2 -> round 3 starts -> grants in order p0, p1 (weights 1/1/1: 0=HP, 1=ADD, 2=DW)
    const { state, events } = pull(s, [CLICK, 2, 1]);
    expect(state.round).toBe(3);
    expect(player(state, 'p0').inventory).toEqual(['HEALTH_PACK', 'HEALTH_PACK', 'DEATH_WISH']);
    expect(player(state, 'p1').inventory).toEqual(['HEALTH_PACK', 'DEATH_WISH', 'LUCKY_DRAW', 'ADD_BULLET']);
    expect(events).toContainEqual({ type: 'POWERUPS_DISTRIBUTED', round: 3 });
    expect(events).toContainEqual({ type: 'POWERUP_GRANTED', playerId: 'p0', powerUp: 'DEATH_WISH', visibleTo: 'p0' });

    // With a full inventory, p0 receives nothing (and no rng is consumed for p0).
    const full = arrange(beforeLastShot, (x) => (player(x, 'p0').inventory = Array(6).fill('HEALTH_PACK')));
    const capped = pull(full, [CLICK, 1]).state;
    expect(player(capped, 'p0').inventory).toHaveLength(6);
    expect(player(capped, 'p1').inventory).toEqual(['HEALTH_PACK', 'DEATH_WISH', 'LUCKY_DRAW', 'ADD_BULLET']);
  });
});

describe('character passives', () => {
  it('Gunsmith passive: skips their own shot when using Add Bullet, while bullets stack', () => {
    let s = startGame(['GUNSMITH', 'MEDIC', 'GAMBLER']);
    s = use(s, 'ADD_BULLET').state;
    const r = act(s, { type: 'SKIP_POWERUP', playerId: 'p1' });
    const toShooting = act(r.state, { type: 'SKIP_POWERUP', playerId: 'p2' });
    expect(toShooting.events).toContainEqual({ type: 'SHOT_SKIPPED', playerId: 'p0' });
    expect(toShooting.state).toMatchObject({ phase: 'SHOOTING', activePlayerId: 'p1', liveBullets: 2 });

    // Bullet stays after a click
    const after = pull(toShooting.state, [CLICK]);
    expect(after.state.liveBullets).toBe(2);
    expect(player(after.state, 'p0').skipNextShot).toBe(false);
  });

  it('non-Gunsmith using Add Bullet does NOT skip their shot', () => {
    let s = startGame(['DAREDEVIL', 'MEDIC']);
    s = skipAll(use(s, 'ADD_BULLET').state);
    expect(s).toMatchObject({ phase: 'SHOOTING', activePlayerId: 'p0', liveBullets: 2 });
    expect(pull(s, [CLICK]).state.liveBullets).toBe(2);
  });

  it('two Gunsmiths both skipping still advances cleanly to round 2', () => {
    let s = startGame(['GUNSMITH', 'GUNSMITH']);
    s = use(s, 'ADD_BULLET').state;
    const r = use(s, 'ADD_BULLET');
    expect(types(r.events).filter((t) => t === 'SHOT_SKIPPED')).toHaveLength(2);
    expect(r.state).toMatchObject({ round: 2, phase: 'POWERUP', liveBullets: 3 });
  });

  it('Daredevil passive: Death Wish deals 2 damage to every other survivor', () => {
    let s = startGame(['DAREDEVIL', 'MEDIC', 'GUNSMITH']);
    s = use(s, 'DEATH_WISH').state;
    s = skipAll(s);
    const r = pull(s, [BANG]);
    expect(r.events).toContainEqual({ type: 'DEATH_WISH_TRIGGERED', playerId: 'p0' });
    expect(r.state.players.map((p) => p.hp)).toEqual([3, 1, 1]);
  });

  it('Gambler unique 1-time power-up: Lucky Draw deals guaranteed -1 HP to a random enemy', () => {
    let s = startGame(['GAMBLER', 'MEDIC', 'GUNSMITH']);
    // opponents = [p1, p2], rng [1] -> hits p2
    const r = use(s, 'LUCKY_DRAW', [1]);
    expect(r.events).toContainEqual({ type: 'POWERUP_USED', playerId: 'p0', powerUp: 'LUCKY_DRAW', targetId: 'p2' });
    expect(r.events).toContainEqual({ type: 'DAMAGE', playerId: 'p2', amount: 1, hp: 2, source: 'LUCKY_DRAW', sourcePlayerId: 'p0' });
    expect(player(r.state, 'p2').hp).toBe(2);
    expect(player(r.state, 'p0').inventory).not.toContain('LUCKY_DRAW'); // 1-time use
  });

  it('Lucky Draw can eliminate the last enemy and end the game immediately in Power-Up phase', () => {
    let s = arrange(startGame(['GAMBLER', 'MEDIC']), (x) => (player(x, 'p1').hp = 1));
    const r = use(s, 'LUCKY_DRAW', [0]);
    expect(r.state).toMatchObject({ phase: 'GAME_OVER', outcome: { type: 'WIN', winnerId: 'p0' } });
    expect(r.events).toContainEqual({ type: 'PLAYER_ELIMINATED', playerId: 'p1', round: 1 });
  });
});

describe('shooting', () => {
  it('click passes the turn; bang costs 1 HP and resets the gun to 1/6', () => {
    let s = skipAll(startGame(['MEDIC', 'GAMBLER']));
    expect(s).toMatchObject({ phase: 'SHOOTING', activePlayerId: 'p0' });

    const r1 = pull(s, [CLICK]);
    expect(types(r1.events)).toEqual(['TRIGGER_PULLED', 'CLICK', 'TURN_STARTED']);
    s = arrange(r1.state, (x) => (x.liveBullets = 3));

    const r2 = pull(s, [2]); // 2 < 3 => live
    expect(player(r2.state, 'p1').hp).toBe(2);
    expect(r2.events).toContainEqual({ type: 'GUN_RESET', liveBullets: 1 });
    expect(r2.state).toMatchObject({ liveBullets: 1, round: 2, phase: 'POWERUP', activePlayerId: 'p1' });
  });

  it('odds are exactly liveBullets / chambers', () => {
    const s = arrange(skipAll(startGame(['MEDIC', 'GAMBLER'])), (x) => (x.liveBullets = 3));
    expect(types(pull(s, [3]).events)).toContain('CLICK'); // 3 is not < 3
    expect(types(pull(s, [2]).events)).toContain('BANG');
  });

  it('a bang immediately ends the round and starts the next round at 1/6', () => {
    const s = skipAll(startGame(['MEDIC', 'GAMBLER', 'GUNSMITH']));
    const r = pull(s, [BANG]);
    expect(r.events).toContainEqual({ type: 'ROUND_ENDED', round: 1 });
    expect(r.state).toMatchObject({ round: 2, phase: 'POWERUP', activePlayerId: 'p1', liveBullets: 1 });
  });
});

describe('Death Wish', () => {
  it('when shot: user takes 0 damage, every other survivor loses 1, and round ends immediately', () => {
    let s = startGame(['GAMBLER', 'MEDIC', 'GUNSMITH']);
    s = use(s, 'DEATH_WISH').state;
    s = skipAll(s);
    const r = pull(s, [BANG]);
    expect(types(r.events)).toEqual(expect.arrayContaining(['BANG', 'DEATH_WISH_TRIGGERED', 'ROUND_ENDED']));
    expect(types(r.events)).not.toContain('DEATH_WISH_BACKFIRED');
    expect(r.state.players.map((p) => p.hp)).toEqual([3, 2, 2]);
    expect(r.state.round).toBe(2);
  });

  it('when NOT shot: user loses 2 HP at the end of the round', () => {
    let s = startGame(['GAMBLER', 'MEDIC']);
    s = use(s, 'DEATH_WISH').state;
    s = skipAll(s);
    s = pull(s, [CLICK]).state;
    const end = pull(s, [CLICK]);
    expect(end.events).toContainEqual({ type: 'DEATH_WISH_BACKFIRED', playerId: 'p0' });
    expect(player(end.state, 'p0')).toMatchObject({ hp: 1, deathWishActive: false });
  });

  it('voids later player B Death Wish when earlier player A gets shot (card spent, no -2 penalty)', () => {
    let s = startGame(['GAMBLER', 'DAREDEVIL', 'MEDIC']);
    s = use(s, 'DEATH_WISH').state; // p0
    s = use(s, 'DEATH_WISH').state; // p1
    s = skipAll(s); // p2
    const r = pull(s, [BANG]); // p0 shot with DW -> p1, p2 lose 1; round ends & p1 skipped -> voided
    expect(r.events).toContainEqual({ type: 'DEATH_WISH_VOIDED', playerId: 'p1', visibleTo: 'p1' });
    expect(types(r.events)).not.toContain('DEATH_WISH_BACKFIRED');
    expect(r.state.players.map((p) => p.hp)).toEqual([3, 2, 2]);
    expect(player(r.state, 'p1').inventory).not.toContain('DEATH_WISH'); // card consumed
    expect(r.state).toMatchObject({ round: 2, activePlayerId: 'p1', roundOrder: ['p1', 'p2', 'p0'] });
  });

  it('strict rule: earlier player A who already pulled CLICK still pays -2 even if later player B gets BANG', () => {
    let s = startGame(['GAMBLER', 'MEDIC', 'GUNSMITH']);
    s = use(s, 'DEATH_WISH').state; // p0 arms DW
    s = skipAll(s);
    s = pull(s, [CLICK]).state; // p0 pulls CLICK (whiffed!)
    const r = pull(s, [BANG]); // p1 gets BANG -> round ends, p0 already shot and missed -> p0 takes -2
    expect(r.events).toContainEqual({ type: 'DEATH_WISH_BACKFIRED', playerId: 'p0' });
    expect(player(r.state, 'p0').hp).toBe(1);
    expect(player(r.state, 'p1').hp).toBe(2);
    expect(r.state.round).toBe(2);
  });
});

describe('eliminations & game end', () => {
  it('a player killed mid-round is out immediately and the round ends on the bang', () => {
    let s = startGame(['GAMBLER', 'MEDIC', 'GUNSMITH']);
    s = use(s, 'DEATH_WISH').state;
    s = skipAll(s);
    s = arrange(s, (x) => (player(x, 'p1').hp = 1));
    const r = pull(s, [BANG]);
    expect(r.events).toContainEqual({ type: 'PLAYER_ELIMINATED', playerId: 'p1', round: 1 });
    expect(r.state).toMatchObject({ round: 2, phase: 'POWERUP', activePlayerId: 'p2', roundOrder: ['p2', 'p0'] });
  });

  it('the game ends immediately when one player remains (Death Wish wipe)', () => {
    let s = startGame(['GAMBLER', 'MEDIC', 'GUNSMITH']);
    s = use(s, 'DEATH_WISH').state;
    s = skipAll(s);
    s = arrange(s, (x) => {
      player(x, 'p1').hp = 1;
      player(x, 'p2').hp = 1;
    });
    const r = pull(s, [BANG]);
    expect(r.state).toMatchObject({ phase: 'GAME_OVER', outcome: { type: 'WIN', winnerId: 'p0' }, activePlayerId: null });
    expect(tryAct(r.state, { type: 'PULL_TRIGGER', playerId: 'p0' })).toMatchObject({ ok: false, error: { code: 'GAME_OVER' } });
  });

  it('the game ends mid-round when a shot kills the second-to-last player', () => {
    let s = skipAll(arrange(startGame(['MEDIC', 'GAMBLER']), (x) => (player(x, 'p0').hp = 1)));
    const r = pull(s, [BANG]);
    expect(r.state.outcome).toEqual({ type: 'WIN', winnerId: 'p1' });
    expect(types(r.events).at(-1)).toBe('GAME_OVER');
  });

  it('is a draw when the last players die simultaneously', () => {
    let s = arrange(startGame(['GAMBLER', 'DAREDEVIL']), (x) => x.players.forEach((p) => (p.hp = 2)));
    s = use(s, 'DEATH_WISH').state;
    s = use(s, 'DEATH_WISH').state;
    s = pull(s, [CLICK]).state;
    const r = pull(s, [CLICK]);
    expect(r.state.outcome).toEqual({ type: 'DRAW' });
    expect(types(r.events).filter((t) => t === 'PLAYER_ELIMINATED')).toHaveLength(2);
  });

  it('rotates the starting player clockwise each round, skipping eliminated seats', () => {
    let s = skipAll(startGame(['MEDIC', 'GUNSMITH', 'GAMBLER']));
    s = pull(s, [CLICK]).state; // p0
    s = arrange(s, (x) => (player(x, 'p1').hp = 1));
    const r = pull(s, [BANG]); // p1 dies -> round 1 ends immediately -> round 2 rotates to p2
    expect(r.state).toMatchObject({ round: 2, roundStarterSeat: 2, roundOrder: ['p2', 'p0'], activePlayerId: 'p2' });

    // Normal rotation without eliminations
    let t = skipAll(startGame(['MEDIC', 'GUNSMITH', 'GAMBLER']));
    t = pull(t, [CLICK]).state;
    t = pull(t, [CLICK]).state;
    t = pull(t, [CLICK]).state;
    expect(t).toMatchObject({ round: 2, roundOrder: ['p1', 'p2', 'p0'] });
  });
});

describe('Rising Tension (Round 13+)', () => {
  it('automatically adds +1 bullet after bloodless rounds starting at round 13, capped at 6/6', () => {
    // Jump to round 12 shooting phase
    let s = arrange(skipAll(startGame(['MEDIC', 'GAMBLER'])), (x) => (x.round = 12));
    s = pull(s, [CLICK]).state;
    const r12End = pull(s, [CLICK]); // round 12 ends -> round 13 starts (grants at r12? No, r13 % 3 != 0)
    expect(r12End.events).toContainEqual({ type: 'RISING_TENSION_STARTED', round: 13 });
    expect(r12End.state.liveBullets).toBe(1); // round 12 itself does not add a tension bullet

    // Round 13 bloodless -> adds +1 bullet (1 -> 2)
    s = skipAll(r12End.state);
    s = pull(s, [CLICK]).state;
    const r13End = pull(s, [CLICK]);
    expect(r13End.events).toContainEqual({ type: 'TENSION_BULLET_ADDED', round: 13, liveBullets: 2 });
    expect(r13End.state.liveBullets).toBe(2);

    // A round with a BANG resets to 1 and does NOT add a tension bullet (round 15 also grants 2 power-ups)
    s = skipAll(r13End.state);
    const r14Bang = pull(s, [BANG, 0, 0]);
    expect(types(r14Bang.events)).not.toContain('TENSION_BULLET_ADDED');
    expect(r14Bang.state.liveBullets).toBe(1);

    // Respects maxBullets cap when cylinder is already full on a bloodless round (Gunsmith skip)
    let capped = arrange(startGame(['GUNSMITH', 'GUNSMITH'], { maxBullets: 3 }), (x) => {
      x.round = 13;
      x.liveBullets = 2;
    });
    capped = use(capped, 'ADD_BULLET').state; // 3/6 + skip
    const rCap = act(capped, { type: 'SKIP_POWERUP', playerId: 'p1' });
    const afterP1 = pull(rCap.state, [CLICK]); // p1 clicks safe -> round 13 ends bloodless at 3/3 maxBullets
    expect(types(afterP1.events)).not.toContain('TENSION_BULLET_ADDED');
    expect(afterP1.state.liveBullets).toBe(3);
  });
});

describe('system actions', () => {
  it('TIMEOUT picks a random character, skips power-ups, and auto-pulls the trigger', () => {
    let s = createGame({ players: [{ id: 'p0', name: 'A' }, { id: 'p1', name: 'B' }] });
    s = act(s, { type: 'TIMEOUT', playerId: 'p0' }, [0]).state;
    expect(player(s, 'p0').character).toBe('MEDIC');
    s = act(s, { type: 'SELECT_CHARACTER', playerId: 'p1', character: 'GAMBLER' }).state;

    expect(tryAct(s, { type: 'TIMEOUT', playerId: 'p1' })).toMatchObject({ ok: false, error: { code: 'NOT_YOUR_TURN' } });
    s = act(s, { type: 'TIMEOUT', playerId: 'p0' }).state;
    s = act(s, { type: 'TIMEOUT', playerId: 'p1' }).state;
    expect(s.phase).toBe('SHOOTING');
    const r = act(s, { type: 'TIMEOUT', playerId: 'p0' }, [CLICK]);
    expect(types(r.events)).toContain('CLICK');
  });

  it('LEAVE eliminates the player, passes the turn, and can end the game', () => {
    let s = startGame(['MEDIC', 'GAMBLER', 'GUNSMITH']);
    const r = act(s, { type: 'LEAVE', playerId: 'p0' });
    expect(types(r.events)).toEqual(['PLAYER_LEFT', 'PLAYER_ELIMINATED', 'TURN_STARTED']);
    expect(r.state.activePlayerId).toBe('p1');
    const end = act(r.state, { type: 'LEAVE', playerId: 'p2' });
    expect(end.state.outcome).toEqual({ type: 'WIN', winnerId: 'p1' });
  });

  it('a non-active player leaving does not change whose turn it is', () => {
    const s = startGame(['MEDIC', 'GAMBLER', 'GUNSMITH']);
    const r = act(s, { type: 'LEAVE', playerId: 'p2' });
    expect(r.state.activePlayerId).toBe('p0');
    const done = skipAll(r.state);
    expect(done.turnQueue).toEqual(['p0', 'p1']);
  });
});
