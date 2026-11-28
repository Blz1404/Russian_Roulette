import { applyAction, createGame, type CreateGameOptions } from '../src/engine';
import { createScriptedRng } from '../src/rng';
import type { Action, ActionResult, CharacterId, GameEvent, GameState } from '../src/types';

export const CLICK = 5; // rng value that is a blank for any bullet count < 6
export const BANG = 0; // rng value that is always live (bullets >= 1)

export function must(res: ActionResult): Extract<ActionResult, { ok: true }> {
  if (!res.ok) throw new Error(`Expected ok, got ${res.error.code}: ${res.error.message}`);
  return res;
}

/** Applies an action with an exact list of rng values; asserts all values were consumed. */
export function act(state: GameState, action: Action, rngValues: number[] = []): { state: GameState; events: GameEvent[] } {
  const rng = createScriptedRng(rngValues);
  const res = must(applyAction(state, action, rng));
  if (rng.remaining() !== 0) throw new Error(`${rng.remaining()} scripted rng values unused`);
  return { state: res.state, events: res.events };
}

export function tryAct(state: GameState, action: Action, rngValues: number[] = []): ActionResult {
  return applyAction(state, action, createScriptedRng(rngValues));
}

/** Creates a game with players p0..pN and picks the given characters. Ends in round 1 POWERUP phase. */
export function startGame(chars: CharacterId[], ruleset?: CreateGameOptions['ruleset']): GameState {
  let state = createGame({ players: chars.map((_, i) => ({ id: `p${i}`, name: `P${i}` })), ruleset });
  chars.forEach((character, i) => {
    state = act(state, { type: 'SELECT_CHARACTER', playerId: `p${i}`, character }).state;
  });
  return state;
}

/** Everyone remaining in the power-up phase skips. */
export function skipAll(state: GameState): GameState {
  while (state.phase === 'POWERUP') {
    state = act(state, { type: 'SKIP_POWERUP', playerId: state.activePlayerId! }).state;
  }
  return state;
}

export function pull(state: GameState, rngValues: number[]) {
  return act(state, { type: 'PULL_TRIGGER', playerId: state.activePlayerId! }, rngValues);
}

export function use(
  state: GameState,
  powerUp: 'HEALTH_PACK' | 'ADD_BULLET' | 'DEATH_WISH' | 'LUCKY_DRAW',
  rngValues: number[] = [],
) {
  return act(state, { type: 'USE_POWERUP', playerId: state.activePlayerId!, powerUp }, rngValues);
}

export function player(state: GameState, id: string) {
  const p = state.players.find((x) => x.id === id);
  if (!p) throw new Error(`no player ${id}`);
  return p;
}

/** Mutable copy helper for arranging test scenarios. */
export function arrange(state: GameState, fn: (s: GameState) => void): GameState {
  const s = structuredClone(state);
  fn(s);
  return s;
}

export const types = (events: GameEvent[]) => events.map((e) => e.type);
