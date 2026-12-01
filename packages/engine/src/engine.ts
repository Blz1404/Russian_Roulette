import { availableCharacters, canUsePowerUp, findPlayer, gameError } from './legal';
import { CHARACTERS, CHARACTER_IDS, DEFAULT_RULESET, POWER_UP_IDS } from './ruleset';
import type { Rng } from './rng';
import type {
  Action,
  ActionResult,
  CharacterId,
  DamageSource,
  GameError,
  GameEvent,
  GameState,
  Phase,
  PlayerState,
  PowerUpId,
  Ruleset,
} from './types';

// ─────────────────────────────────────────────────────────────────────────────
// Public API
// ─────────────────────────────────────────────────────────────────────────────

export interface CreateGameOptions {
  /** In seat order (clockwise). Shuffle on the server beforehand if seats should be random. */
  players: { id: string; name: string }[];
  ruleset?: Partial<Omit<Ruleset, 'powerUpWeights'>> & { powerUpWeights?: Partial<Record<PowerUpId, number>> };
}

export function createGame(opts: CreateGameOptions): GameState {
  const ruleset: Ruleset = {
    ...DEFAULT_RULESET,
    ...opts.ruleset,
    powerUpWeights: { ...DEFAULT_RULESET.powerUpWeights, ...opts.ruleset?.powerUpWeights },
  };
  validateRuleset(ruleset);

  const n = opts.players.length;
  if (n < ruleset.minPlayers || n > ruleset.maxPlayers) {
    throw new Error(`A game needs ${ruleset.minPlayers}-${ruleset.maxPlayers} players, got ${n}`);
  }
  if (new Set(opts.players.map((p) => p.id)).size !== n) throw new Error('Player ids must be unique');

  return {
    phase: 'CHARACTER_SELECT',
    round: 0,
    players: opts.players.map((p, seat) => ({
      id: p.id,
      name: p.name,
      seat,
      character: null,
      hp: ruleset.startingHp,
      maxHp: ruleset.defaultMaxHp,
      inventory: [],
      deathWishActive: false,
      shotThisRound: false,
      skipNextShot: false,
      alive: true,
      eliminatedRound: null,
      left: false,
    })),
    roundStarterSeat: 0,
    roundOrder: [],
    turnQueue: [],
    activePlayerId: null,
    liveBullets: ruleset.startingBullets,
    outcome: null,
    version: 0,
    ruleset,
  };
}

/**
 * Pure reducer: never mutates `state`. Returns the next state plus the ordered events that occurred,
 * or an error if the action is illegal (in which case nothing changes).
 */
export function applyAction(state: GameState, action: Action, rng: Rng): ActionResult {
  if (state.phase === 'GAME_OVER') return { ok: false, error: gameError('GAME_OVER', 'The game is over') };

  const ctx: Ctx = { s: structuredClone(state), rng, ev: [] };
  let error: GameError | null;

  switch (action.type) {
    case 'SELECT_CHARACTER':
      error = handleSelectCharacter(ctx, action.playerId, action.character);
      break;
    case 'USE_POWERUP':
      error = handleUsePowerUp(ctx, action.playerId, action.powerUp);
      break;
    case 'SKIP_POWERUP':
      error = handleSkip(ctx, action.playerId);
      break;
    case 'PULL_TRIGGER':
      error = handlePullTrigger(ctx, action.playerId);
      break;
    case 'TIMEOUT':
      error = handleTimeout(ctx, action.playerId);
      break;
    case 'LEAVE':
      error = handleLeave(ctx, action.playerId);
      break;
    default:
      error = gameError('UNKNOWN_ACTION', `Unknown action ${JSON.stringify(action)}`);
  }

  if (error) return { ok: false, error };
  ctx.s.version++;
  return { ok: true, state: ctx.s, events: ctx.ev };
}

// ─────────────────────────────────────────────────────────────────────────────
// Internals
// ─────────────────────────────────────────────────────────────────────────────

interface Ctx {
  s: GameState;
  rng: Rng;
  ev: GameEvent[];
}

function validateRuleset(r: Ruleset): void {
  const fail = (msg: string) => {
    throw new Error(`Invalid ruleset: ${msg}`);
  };
  if (r.minPlayers < 2 || r.maxPlayers < r.minPlayers) fail('player counts');
  if (r.startingHp < 1 || r.defaultMaxHp < r.startingHp) fail('HP values');
  if (r.chambers < 1 || r.maxBullets > r.chambers) fail('maxBullets must be <= chambers');
  if (r.startingBullets < 1 || r.startingBullets > r.maxBullets) fail('startingBullets out of range');
  if (r.powerUpInterval < 1) fail('powerUpInterval must be >= 1');
  if (r.inventoryCap < 0) fail('inventoryCap must be >= 0');
  for (const id of POWER_UP_IDS) {
    const w = r.powerUpWeights[id];
    if (!Number.isInteger(w) || w < 0) fail(`powerUpWeights.${id} must be a non-negative integer`);
  }
  if (POWER_UP_IDS.every((id) => r.powerUpWeights[id] === 0)) fail('at least one power-up weight must be > 0');
}

function requireTurn(ctx: Ctx, playerId: string, phase: Phase): { p: PlayerState } | { error: GameError } {
  const p = findPlayer(ctx.s, playerId);
  if (!p) return { error: gameError('UNKNOWN_PLAYER', `Unknown player "${playerId}"`) };
  if (ctx.s.phase !== phase) return { error: gameError('WRONG_PHASE', `Not allowed during ${ctx.s.phase}`) };
  if (!p.alive) return { error: gameError('PLAYER_NOT_ALIVE', 'You are out of the game') };
  if (ctx.s.activePlayerId !== p.id) return { error: gameError('NOT_YOUR_TURN', "It's not your turn") };
  return { p };
}

// ── Character select ────────────────────────────────────────────────────────

function handleSelectCharacter(ctx: Ctx, playerId: string, character: CharacterId): GameError | null {
  const { s } = ctx;
  if (s.phase !== 'CHARACTER_SELECT') return gameError('WRONG_PHASE', `Not allowed during ${s.phase}`);
  const p = findPlayer(s, playerId);
  if (!p) return gameError('UNKNOWN_PLAYER', `Unknown player "${playerId}"`);
  if (!p.alive) return gameError('PLAYER_NOT_ALIVE', 'You have left the game');
  if (p.character) return gameError('ALREADY_SELECTED', 'You already picked a character');
  if (!CHARACTER_IDS.includes(character)) return gameError('INVALID_CHARACTER', `Unknown character "${character}"`);
  if (!availableCharacters(s).includes(character)) return gameError('CHARACTER_TAKEN', `${character} is already taken`);

  assignCharacter(ctx, p, character);
  maybeStartGame(ctx);
  return null;
}

function assignCharacter(ctx: Ctx, p: PlayerState, character: CharacterId): void {
  const def = CHARACTERS[character];
  p.character = character;
  p.maxHp = def.maxHp ?? ctx.s.ruleset.defaultMaxHp;
  p.hp = Math.min(ctx.s.ruleset.startingHp, p.maxHp);
  p.inventory = [...def.startingKit];
  ctx.ev.push({ type: 'CHARACTER_SELECTED', playerId: p.id, character });
}

function maybeStartGame(ctx: Ctx): void {
  const alive = ctx.s.players.filter((p) => p.alive);
  if (!alive.every((p) => p.character !== null)) return;
  ctx.ev.push({ type: 'GAME_STARTED', playerIds: alive.map((p) => p.id) });
  startRound(ctx);
}

// ── Round flow ──────────────────────────────────────────────────────────────

function nextAliveSeat(s: GameState, fromSeat: number, inclusive: boolean): number {
  const n = s.players.length;
  for (let i = inclusive ? 0 : 1; i <= n; i++) {
    const seat = (fromSeat + i) % n;
    if (s.players[seat]!.alive) return seat;
  }
  throw new Error('No alive players');
}

function clockwiseOrder(s: GameState, startSeat: number): string[] {
  const n = s.players.length;
  const order: string[] = [];
  for (let i = 0; i < n; i++) {
    const p = s.players[(startSeat + i) % n]!;
    if (p.alive) order.push(p.id);
  }
  return order;
}

function weightedPowerUp(ctx: Ctx): PowerUpId {
  const w = ctx.s.ruleset.powerUpWeights;
  const total = POWER_UP_IDS.reduce((sum, id) => sum + w[id], 0);
  let r = ctx.rng.int(total);
  for (const id of POWER_UP_IDS) {
    if (r < w[id]) return id;
    r -= w[id];
  }
  throw new Error('unreachable');
}

function startRound(ctx: Ctx): void {
  const { s } = ctx;
  s.round++;
  s.roundStarterSeat = s.round === 1 ? nextAliveSeat(s, 0, true) : nextAliveSeat(s, s.roundStarterSeat, false);
  s.roundOrder = clockwiseOrder(s, s.roundStarterSeat);
  for (const p of s.players) {
    p.shotThisRound = false;
    p.deathWishActive = false;
    p.skipNextShot = false;
  }
  ctx.ev.push({ type: 'ROUND_STARTED', round: s.round, starterId: s.roundOrder[0]!, turnOrder: [...s.roundOrder] });

  if (s.ruleset.risingTensionStartRound !== null && s.round === s.ruleset.risingTensionStartRound) {
    ctx.ev.push({ type: 'RISING_TENSION_STARTED', round: s.round });
  }

  if (s.round % s.ruleset.powerUpInterval === 0) {
    ctx.ev.push({ type: 'POWERUPS_DISTRIBUTED', round: s.round });
    for (const id of s.roundOrder) {
      const p = findPlayer(s, id)!;
      if (p.inventory.length >= s.ruleset.inventoryCap) continue; // full inventory: grant is lost
      const powerUp = weightedPowerUp(ctx);
      p.inventory.push(powerUp);
      ctx.ev.push({ type: 'POWERUP_GRANTED', playerId: id, powerUp, visibleTo: id });
    }
  }

  beginPhase(ctx, 'POWERUP');
}

function beginPhase(ctx: Ctx, phase: 'POWERUP' | 'SHOOTING'): void {
  const { s } = ctx;
  s.phase = phase;
  s.turnQueue = s.roundOrder.filter((id) => findPlayer(s, id)!.alive);
  ctx.ev.push({ type: 'PHASE_CHANGED', phase });
  startNextTurn(ctx);
}

/**
 * Activates the head of the queue, skipping eliminated players (and, in the shooting phase, players
 * who earned a skip via Add Bullet in SKIP_OWN_SHOT mode). Advances the phase when the queue empties.
 */
function startNextTurn(ctx: Ctx): void {
  const { s } = ctx;
  while (s.turnQueue.length > 0) {
    const head = findPlayer(s, s.turnQueue[0]!)!;
    if (!head.alive) {
      s.turnQueue.shift();
      continue;
    }
    if (s.phase === 'SHOOTING' && head.skipNextShot) {
      head.skipNextShot = false;
      ctx.ev.push({ type: 'SHOT_SKIPPED', playerId: head.id });
      s.turnQueue.shift();
      continue;
    }
    break;
  }
  if (s.turnQueue.length === 0) {
    s.activePlayerId = null;
    if (s.phase === 'POWERUP') beginPhase(ctx, 'SHOOTING');
    else endRound(ctx);
    return;
  }
  s.activePlayerId = s.turnQueue[0]!;
  ctx.ev.push({ type: 'TURN_STARTED', playerId: s.activePlayerId, phase: s.phase });
}

/** The active player (queue head) is done. */
function finishTurn(ctx: Ctx): void {
  ctx.s.turnQueue.shift();
  startNextTurn(ctx);
}

function endRound(ctx: Ctx): void {
  const { s } = ctx;
  const anyShot = s.players.some((p) => p.shotThisRound);

  // Un-triggered Death Wishes backfire simultaneously.
  const backfired = s.players.filter((p) => p.alive && p.deathWishActive && !p.shotThisRound);
  for (const p of backfired) {
    ctx.ev.push({ type: 'DEATH_WISH_BACKFIRED', playerId: p.id });
    damage(ctx, p, s.ruleset.deathWishPenalty, 'DEATH_WISH_PENALTY', p.id);
  }
  for (const p of s.players) p.deathWishActive = false;

  markEliminations(ctx);
  ctx.ev.push({ type: 'ROUND_ENDED', round: s.round });
  if (checkGameOver(ctx)) return;

  // Rising Tension (from Round 13+): if nobody was shot this round, load +1 bullet automatically.
  if (
    !anyShot &&
    s.ruleset.risingTensionStartRound !== null &&
    s.round >= s.ruleset.risingTensionStartRound &&
    s.liveBullets < s.ruleset.maxBullets
  ) {
    s.liveBullets += 1;
    ctx.ev.push({ type: 'TENSION_BULLET_ADDED', round: s.round, liveBullets: s.liveBullets });
  }

  startRound(ctx);
}

// ── Damage / elimination ────────────────────────────────────────────────────

function damage(ctx: Ctx, p: PlayerState, amount: number, source: DamageSource, sourcePlayerId: string): void {
  p.hp = Math.max(0, p.hp - amount);
  ctx.ev.push({ type: 'DAMAGE', playerId: p.id, amount, hp: p.hp, source, sourcePlayerId });
}

function markEliminations(ctx: Ctx): void {
  for (const p of ctx.s.players) {
    if (p.alive && p.hp <= 0) {
      p.alive = false;
      p.eliminatedRound = ctx.s.round;
      ctx.ev.push({ type: 'PLAYER_ELIMINATED', playerId: p.id, round: ctx.s.round });
    }
  }
}

/** Ends the game if <= 1 player is alive. 1 => win, 0 => draw. */
function checkGameOver(ctx: Ctx): boolean {
  const { s } = ctx;
  const alive = s.players.filter((p) => p.alive);
  if (alive.length > 1) return false;
  s.outcome = alive.length === 1 ? { type: 'WIN', winnerId: alive[0]!.id } : { type: 'DRAW' };
  s.phase = 'GAME_OVER';
  s.activePlayerId = null;
  s.turnQueue = [];
  for (const p of s.players) p.deathWishActive = false;
  ctx.ev.push({ type: 'GAME_OVER', outcome: s.outcome });
  return true;
}

// ── Power-up phase ──────────────────────────────────────────────────────────

function handleUsePowerUp(ctx: Ctx, playerId: string, powerUp: PowerUpId): GameError | null {
  const t = requireTurn(ctx, playerId, 'POWERUP');
  if ('error' in t) return t.error;
  const { p } = t;
  const { s } = ctx;

  const reason = canUsePowerUp(s, p, powerUp);
  if (reason) return reason;

  p.inventory.splice(p.inventory.indexOf(powerUp), 1);
  switch (powerUp) {
    case 'HEALTH_PACK':
      p.hp += 1;
      ctx.ev.push({ type: 'POWERUP_USED', playerId, powerUp, hp: p.hp });
      break;
    case 'ADD_BULLET':
      s.liveBullets += 1;
      // Gunsmith passive: skips their own shot this round when using Add Bullet.
      if (p.character && CHARACTERS[p.character].addBulletSkipsOwnShot) p.skipNextShot = true;
      ctx.ev.push({ type: 'POWERUP_USED', playerId, powerUp, liveBullets: s.liveBullets });
      break;
    case 'DEATH_WISH':
      p.deathWishActive = true;
      // Private: opponents only see POWERUP_TURN_ENDED, identical to a skip.
      ctx.ev.push({ type: 'POWERUP_USED', playerId, powerUp, visibleTo: playerId });
      break;
    case 'LUCKY_DRAW': {
      // Gambler's 1-time power-up: guaranteed -1 HP to a random surviving opponent.
      const opponents = s.players.filter((o) => o.alive && o.id !== p.id);
      const target = opponents[ctx.rng.int(opponents.length)]!;
      ctx.ev.push({ type: 'POWERUP_USED', playerId, powerUp, targetId: target.id });
      damage(ctx, target, 1, 'LUCKY_DRAW', p.id);
      markEliminations(ctx);
      if (checkGameOver(ctx)) return null;
      break;
    }
  }
  ctx.ev.push({ type: 'POWERUP_TURN_ENDED', playerId });
  finishTurn(ctx);
  return null;
}

function handleSkip(ctx: Ctx, playerId: string): GameError | null {
  const t = requireTurn(ctx, playerId, 'POWERUP');
  if ('error' in t) return t.error;
  ctx.ev.push({ type: 'POWERUP_TURN_ENDED', playerId });
  finishTurn(ctx);
  return null;
}

// ── Shooting phase ──────────────────────────────────────────────────────────

function handlePullTrigger(ctx: Ctx, playerId: string): GameError | null {
  const t = requireTurn(ctx, playerId, 'SHOOTING');
  if ('error' in t) return t.error;
  const { p } = t;
  const { s } = ctx;
  const r = s.ruleset;

  ctx.ev.push({ type: 'TRIGGER_PULLED', playerId, liveBullets: s.liveBullets, chambers: r.chambers });

  // Cylinder is re-spun before every shot: P(bang) = liveBullets / chambers.
  const bang = ctx.rng.int(r.chambers) < s.liveBullets;
  if (!bang) {
    ctx.ev.push({ type: 'CLICK', playerId });
    finishTurn(ctx);
    return null;
  }

  p.shotThisRound = true;
  const deathWish = p.deathWishActive;
  ctx.ev.push({ type: 'BANG', playerId, deathWish });

  if (deathWish) {
    p.deathWishActive = false;
    ctx.ev.push({ type: 'DEATH_WISH_TRIGGERED', playerId });
    // Daredevil passive: Death Wish deals 2 damage to each opponent (1 for everyone else).
    const blastDamage = (p.character && CHARACTERS[p.character].deathWishBlastDamage) ?? r.deathWishBlastDamage;
    for (const o of s.players) {
      if (o.alive && o.id !== p.id) damage(ctx, o, blastDamage, 'DEATH_WISH_BLAST', p.id);
    }
  } else {
    damage(ctx, p, r.shotDamage, 'SHOT', p.id);
  }

  s.liveBullets = r.startingBullets;
  ctx.ev.push({ type: 'GUN_RESET', liveBullets: s.liveBullets });

  markEliminations(ctx);
  if (checkGameOver(ctx)) return null;

  // A live shot immediately ends the round: players behind the shooter whose shot was skipped
  // have their armed Death Wish voided (card consumed, 0 HP penalty). Earlier players who
  // already pulled CLICK and missed still take the round-end backfire in endRound().
  for (const skippedId of s.turnQueue.slice(1)) {
    const pl = findPlayer(s, skippedId);
    if (pl && pl.alive && pl.deathWishActive) {
      pl.deathWishActive = false;
      ctx.ev.push({ type: 'DEATH_WISH_VOIDED', playerId: pl.id, visibleTo: pl.id });
    }
  }
  s.turnQueue = [];
  endRound(ctx);
  return null;
}

// ── System actions ──────────────────────────────────────────────────────────

function handleTimeout(ctx: Ctx, playerId: string): GameError | null {
  const { s } = ctx;
  switch (s.phase) {
    case 'CHARACTER_SELECT': {
      const p = findPlayer(s, playerId);
      if (!p) return gameError('UNKNOWN_PLAYER', `Unknown player "${playerId}"`);
      if (!p.alive) return gameError('PLAYER_NOT_ALIVE', 'Player has left');
      if (p.character) return gameError('ALREADY_SELECTED', 'Player already picked a character');
      const options = availableCharacters(s);
      assignCharacter(ctx, p, options[ctx.rng.int(options.length)]!);
      maybeStartGame(ctx);
      return null;
    }
    case 'POWERUP':
      return handleSkip(ctx, playerId);
    case 'SHOOTING':
      return handlePullTrigger(ctx, playerId);
    default:
      return gameError('WRONG_PHASE', `Not allowed during ${s.phase}`);
  }
}

function handleLeave(ctx: Ctx, playerId: string): GameError | null {
  const { s } = ctx;
  const p = findPlayer(s, playerId);
  if (!p) return gameError('UNKNOWN_PLAYER', `Unknown player "${playerId}"`);
  if (!p.alive) return gameError('PLAYER_NOT_ALIVE', 'Player is already out of the game');

  const wasActive = s.activePlayerId === p.id;
  p.left = true;
  p.alive = false;
  p.deathWishActive = false;
  ctx.ev.push({ type: 'PLAYER_LEFT', playerId });

  if (s.phase === 'CHARACTER_SELECT') {
    if (!checkGameOver(ctx)) maybeStartGame(ctx);
    return null;
  }

  p.eliminatedRound = s.round;
  ctx.ev.push({ type: 'PLAYER_ELIMINATED', playerId, round: s.round });
  if (checkGameOver(ctx)) return null;
  if (wasActive) finishTurn(ctx);
  return null;
}
