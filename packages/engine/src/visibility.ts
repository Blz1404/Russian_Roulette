import type { GameEvent, GameState, PlayerState, PowerUpId } from './types';

/** A player as seen by a specific viewer. Hidden fields are `null` for opponents. */
export type PlayerView = Omit<PlayerState, 'inventory' | 'deathWishActive'> & {
  inventory: PowerUpId[] | null;
  deathWishActive: boolean | null;
};

export type GameView = Omit<GameState, 'players'> & {
  players: PlayerView[];
  /** null = spectator. */
  viewerId: string | null;
};

/**
 * Filters game state for one viewer. Public: HP, bullet count, characters, turn info.
 * Hidden (owner only): inventory, active Death Wish. Everything is revealed at GAME_OVER.
 */
export function viewFor(state: GameState, viewerId: string | null): GameView {
  const revealAll = state.phase === 'GAME_OVER';
  return {
    ...structuredClone(state),
    viewerId,
    players: state.players.map((p) => {
      const visible = revealAll || p.id === viewerId;
      return {
        ...p,
        inventory: visible ? [...p.inventory] : null,
        deathWishActive: visible ? p.deathWishActive : null,
      };
    }),
  };
}

/** Drops private events that don't belong to this viewer. */
export function filterEventsFor(events: readonly GameEvent[], viewerId: string | null): GameEvent[] {
  return events.filter((e) => e.visibleTo === undefined || e.visibleTo === viewerId);
}
