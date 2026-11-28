import { CHARACTER_IDS, POWER_UP_IDS } from './ruleset';
import type { Action, CharacterId, GameError, GameState, PlayerState, PowerUpId } from './types';

export function findPlayer(state: GameState, playerId: string): PlayerState | undefined {
  return state.players.find((p) => p.id === playerId);
}

export function gameError(code: GameError['code'], message: string): GameError {
  return { code, message };
}

/** Characters a player may currently pick (respects ruleset.uniqueCharacters). */
export function availableCharacters(state: GameState): CharacterId[] {
  if (!state.ruleset.uniqueCharacters) return [...CHARACTER_IDS];
  const taken = new Set(state.players.map((p) => p.character).filter(Boolean));
  return CHARACTER_IDS.filter((c) => !taken.has(c));
}

/** Returns null if the player may use this power-up right now (ignoring turn/phase), else the reason. */
export function canUsePowerUp(state: GameState, player: PlayerState, powerUp: PowerUpId): GameError | null {
  if (!POWER_UP_IDS.includes(powerUp)) return gameError('INVALID_POWERUP', `Unknown power-up "${powerUp}"`);
  if (!player.inventory.includes(powerUp)) return gameError('NO_SUCH_POWERUP', `You don't have a ${powerUp}`);
  switch (powerUp) {
    case 'HEALTH_PACK':
      if (player.hp >= player.maxHp) return gameError('HP_FULL', `You are already at max HP (${player.maxHp})`);
      break;
    case 'ADD_BULLET':
      if (state.liveBullets >= state.ruleset.maxBullets) {
        return gameError('GUN_FULL', `The revolver is already full (${state.ruleset.maxBullets}/${state.ruleset.chambers})`);
      }
      break;
    case 'DEATH_WISH':
      if (player.deathWishActive) return gameError('DEATH_WISH_ALREADY_ACTIVE', 'Death Wish is already active');
      break;
    case 'LUCKY_DRAW':
      break;
  }
  return null;
}

/**
 * Every action the given player may legally take right now.
 * Used by the UI (enable/disable buttons) and by bots. Excludes TIMEOUT/LEAVE (server/system actions).
 */
export function getLegalActions(state: GameState, playerId: string): Action[] {
  const p = findPlayer(state, playerId);
  if (!p || !p.alive) return [];

  switch (state.phase) {
    case 'CHARACTER_SELECT':
      if (p.character) return [];
      return availableCharacters(state).map((character) => ({ type: 'SELECT_CHARACTER', playerId, character }));

    case 'POWERUP': {
      if (state.activePlayerId !== playerId) return [];
      const actions: Action[] = [{ type: 'SKIP_POWERUP', playerId }];
      for (const powerUp of POWER_UP_IDS) {
        if (canUsePowerUp(state, p, powerUp) === null) actions.push({ type: 'USE_POWERUP', playerId, powerUp });
      }
      return actions;
    }

    case 'SHOOTING':
      return state.activePlayerId === playerId ? [{ type: 'PULL_TRIGGER', playerId }] : [];

    case 'GAME_OVER':
      return [];
  }
}
