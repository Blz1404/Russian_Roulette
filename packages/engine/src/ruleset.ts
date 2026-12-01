import type { CharacterDef, CharacterId, PowerUpDef, PowerUpId, Ruleset } from './types';

/** Fixed order — used for weighted picks so results are deterministic. */
export const POWER_UP_IDS: readonly PowerUpId[] = ['HEALTH_PACK', 'ADD_BULLET', 'DEATH_WISH', 'LUCKY_DRAW'];
export const CHARACTER_IDS: readonly CharacterId[] = ['MEDIC', 'GUNSMITH', 'DAREDEVIL', 'GAMBLER'];

export const CHARACTERS: Readonly<Record<CharacterId, CharacterDef>> = {
  MEDIC: {
    id: 'MEDIC',
    name: 'The Medic',
    description: 'Starts with 2x Health Pack. Passive: max HP is 6 instead of 5.',
    maxHp: 6,
    startingKit: ['HEALTH_PACK', 'HEALTH_PACK'],
  },
  GUNSMITH: {
    id: 'GUNSMITH',
    name: 'The Gunsmith',
    description: 'Starts with 2x Add Bullet. Passive: skips their own shot in any round they use Add Bullet.',
    addBulletSkipsOwnShot: true,
    startingKit: ['ADD_BULLET', 'ADD_BULLET'],
  },
  DAREDEVIL: {
    id: 'DAREDEVIL',
    name: 'The Daredevil',
    description: 'Starts with 1x Add Bullet and 1x Death Wish. Passive: Death Wish deals 2 damage to each opponent.',
    deathWishBlastDamage: 2,
    startingKit: ['ADD_BULLET', 'DEATH_WISH'],
  },
  GAMBLER: {
    id: 'GAMBLER',
    name: 'The Gambler',
    description: 'Starts with 1x Health Pack, 1x Death Wish, and a 1-time Lucky Draw (-1 HP to a random enemy).',
    startingKit: ['HEALTH_PACK', 'DEATH_WISH', 'LUCKY_DRAW'],
  },
};

export const POWER_UPS: Readonly<Record<PowerUpId, PowerUpDef>> = {
  HEALTH_PACK: {
    id: 'HEALTH_PACK',
    name: 'Health Pack',
    description: 'Immediately restores +1 HP (up to your max HP).',
  },
  ADD_BULLET: {
    id: 'ADD_BULLET',
    name: 'Add Bullet',
    description: 'Adds +1 live bullet to the revolver (max 6/6). Stacks until someone is shot.',
  },
  DEATH_WISH: {
    id: 'DEATH_WISH',
    name: 'Death Wish',
    description:
      'Hidden. If you are shot this round you take 0 damage and every other survivor loses 1 HP (2 HP for Daredevil). ' +
      'If you pull a blank, you lose 2 HP at round end. Voided (no penalty) if an earlier player gets shot first.',
  },
  LUCKY_DRAW: {
    id: 'LUCKY_DRAW',
    name: 'Lucky Draw',
    description: "Gambler's 1-time power-up. Immediately deals 1 guaranteed damage to a random surviving opponent.",
  },
};

export const DEFAULT_RULESET: Readonly<Ruleset> = {
  minPlayers: 2,
  maxPlayers: 4,
  startingHp: 3,
  defaultMaxHp: 5,
  chambers: 6,
  startingBullets: 1,
  maxBullets: 6,
  shotDamage: 1,
  deathWishBlastDamage: 1,
  deathWishPenalty: 2,
  powerUpInterval: 3,
  risingTensionStartRound: 13,
  inventoryCap: 6,
  // LUCKY_DRAW has weight 0 so it never drops randomly — only Gambler starts with 1.
  powerUpWeights: { HEALTH_PACK: 1, ADD_BULLET: 1, DEATH_WISH: 1, LUCKY_DRAW: 0 },
  uniqueCharacters: false,
};
