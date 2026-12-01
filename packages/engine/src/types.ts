// ─────────────────────────────────────────────────────────────────────────────
// Core types for the Russian Roulette rules engine.
// Everything here is plain, JSON-serializable data so it can be stored in
// Redis/Postgres and sent over the wire unchanged.
// ─────────────────────────────────────────────────────────────────────────────

export type CharacterId = 'MEDIC' | 'GUNSMITH' | 'DAREDEVIL' | 'GAMBLER';
export type PowerUpId = 'HEALTH_PACK' | 'ADD_BULLET' | 'DEATH_WISH' | 'LUCKY_DRAW';

/** Phases a player can act in. Round start / round end are resolved instantly by the engine. */
export type Phase = 'CHARACTER_SELECT' | 'POWERUP' | 'SHOOTING' | 'GAME_OVER';

export interface Ruleset {
  minPlayers: number;
  maxPlayers: number;
  startingHp: number;
  /** Max HP for characters that don't override it (the Medic has 6). */
  defaultMaxHp: number;
  chambers: number;
  startingBullets: number;
  maxBullets: number;
  shotDamage: number;
  /** Damage dealt to every other surviving player when a Death Wish user is shot. */
  deathWishBlastDamage: number;
  /** Damage taken at round end by a Death Wish user who was NOT shot. */
  deathWishPenalty: number;
  /** Every alive player receives a random power-up at the start of every Nth round. */
  powerUpInterval: number;
  /** Starting from this round (e.g. 13), any bloodless round automatically adds +1 live bullet (null = off). */
  risingTensionStartRound: number | null;
  inventoryCap: number;
  /** Integer weights for random power-up grants. */
  powerUpWeights: Record<PowerUpId, number>;
  /** If true, two players can't pick the same character. */
  uniqueCharacters: boolean;
}

export interface CharacterDef {
  id: CharacterId;
  name: string;
  description: string;
  /** Overrides ruleset.defaultMaxHp (Medic = 6). */
  maxHp?: number;
  /** Passive: using Add Bullet skips this character's own shot this round (Gunsmith). */
  addBulletSkipsOwnShot?: boolean;
  /** Passive: overrides ruleset.deathWishBlastDamage when this character triggers Death Wish (Daredevil = 2). */
  deathWishBlastDamage?: number;
  startingKit: PowerUpId[];
}

export interface PowerUpDef {
  id: PowerUpId;
  name: string;
  description: string;
}

export interface PlayerState {
  id: string;
  name: string;
  /** Seat index, 0..n-1, clockwise. Always equal to the player's index in GameState.players. */
  seat: number;
  character: CharacterId | null;
  hp: number;
  maxHp: number;
  /** HIDDEN from opponents. */
  inventory: PowerUpId[];
  /** HIDDEN from opponents. */
  deathWishActive: boolean;
  shotThisRound: boolean;
  /** Gunsmith passive: skips their own shot this round after using Add Bullet. */
  skipNextShot: boolean;
  alive: boolean;
  eliminatedRound: number | null;
  left: boolean;
}

export type Outcome = { type: 'WIN'; winnerId: string } | { type: 'DRAW' };

export interface GameState {
  phase: Phase;
  /** 0 during character select, then 1, 2, 3… */
  round: number;
  players: PlayerState[];
  roundStarterSeat: number;
  /** Alive player ids in turn order for the current round (clockwise from the starter). */
  roundOrder: string[];
  /** Remaining players to act in the current phase. Head = active player. */
  turnQueue: string[];
  activePlayerId: string | null;
  liveBullets: number;
  outcome: Outcome | null;
  /** Increments on every accepted action (used for optimistic concurrency by the server). */
  version: number;
  ruleset: Ruleset;
}

// ── Actions (player intents) ────────────────────────────────────────────────

export type Action =
  | { type: 'SELECT_CHARACTER'; playerId: string; character: CharacterId }
  | { type: 'USE_POWERUP'; playerId: string; powerUp: PowerUpId }
  | { type: 'SKIP_POWERUP'; playerId: string }
  | { type: 'PULL_TRIGGER'; playerId: string }
  /** Issued by the server when a turn timer expires. */
  | { type: 'TIMEOUT'; playerId: string }
  | { type: 'LEAVE'; playerId: string };

// ── Events (what happened — drives animations + the replay log) ─────────────

export type DamageSource = 'SHOT' | 'DEATH_WISH_BLAST' | 'DEATH_WISH_PENALTY' | 'LUCKY_DRAW';

export type GameEventBody =
  | { type: 'CHARACTER_SELECTED'; playerId: string; character: CharacterId }
  | { type: 'GAME_STARTED'; playerIds: string[] }
  | { type: 'ROUND_STARTED'; round: number; starterId: string; turnOrder: string[] }
  | { type: 'POWERUPS_DISTRIBUTED'; round: number }
  | { type: 'POWERUP_GRANTED'; playerId: string; powerUp: PowerUpId }
  | { type: 'PHASE_CHANGED'; phase: Phase }
  | { type: 'TURN_STARTED'; playerId: string; phase: Phase }
  | { type: 'POWERUP_USED'; playerId: string; powerUp: PowerUpId; hp?: number; liveBullets?: number; targetId?: string }
  | { type: 'POWERUP_TURN_ENDED'; playerId: string }
  | { type: 'TRIGGER_PULLED'; playerId: string; liveBullets: number; chambers: number }
  | { type: 'CLICK'; playerId: string }
  | { type: 'BANG'; playerId: string; deathWish: boolean }
  | { type: 'DEATH_WISH_TRIGGERED'; playerId: string }
  | { type: 'DEATH_WISH_BACKFIRED'; playerId: string }
  | { type: 'DEATH_WISH_VOIDED'; playerId: string }
  | { type: 'DAMAGE'; playerId: string; amount: number; hp: number; source: DamageSource; sourcePlayerId: string }
  | { type: 'GUN_RESET'; liveBullets: number }
  | { type: 'SHOT_SKIPPED'; playerId: string }
  | { type: 'PLAYER_LEFT'; playerId: string }
  | { type: 'PLAYER_ELIMINATED'; playerId: string; round: number }
  | { type: 'ROUND_ENDED'; round: number }
  | { type: 'RISING_TENSION_STARTED'; round: number }
  | { type: 'TENSION_BULLET_ADDED'; round: number; liveBullets: number }
  | { type: 'GAME_OVER'; outcome: Outcome };

/** `visibleTo` set => private event, only sent to that player. */
export type GameEvent = GameEventBody & { visibleTo?: string };
export type GameEventType = GameEvent['type'];

// ── Results ─────────────────────────────────────────────────────────────────

export type GameErrorCode =
  | 'GAME_OVER'
  | 'WRONG_PHASE'
  | 'UNKNOWN_PLAYER'
  | 'PLAYER_NOT_ALIVE'
  | 'NOT_YOUR_TURN'
  | 'ALREADY_SELECTED'
  | 'INVALID_CHARACTER'
  | 'CHARACTER_TAKEN'
  | 'INVALID_POWERUP'
  | 'NO_SUCH_POWERUP'
  | 'HP_FULL'
  | 'GUN_FULL'
  | 'DEATH_WISH_ALREADY_ACTIVE'
  | 'UNKNOWN_ACTION';

export interface GameError {
  code: GameErrorCode;
  message: string;
}

export type ActionResult =
  | { ok: true; state: GameState; events: GameEvent[] }
  | { ok: false; error: GameError };
