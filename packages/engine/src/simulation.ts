import type { Bot } from './bots';
import { applyAction, createGame, type CreateGameOptions } from './engine';
import { getLegalActions } from './legal';
import type { Rng } from './rng';
import type { Action, CharacterId, GameEvent, GameState, Outcome } from './types';
import { viewFor } from './visibility';

export interface MatchConfig {
  /** One bot per seat. */
  bots: Bot[];
  rng: Rng;
  /** Fixed lineup per seat; otherwise bots pick. */
  characters?: CharacterId[];
  ruleset?: CreateGameOptions['ruleset'];
  /** Safety valve against infinite loops. */
  maxActions?: number;
  recordEvents?: boolean;
}

export interface MatchResult {
  outcome: Outcome;
  winnerSeat: number | null;
  rounds: number;
  characters: CharacterId[];
  finalState: GameState;
  events: GameEvent[];
}

/** Plays one full game with bots. Throws if a bot ever proposes an illegal action. */
export function runMatch(cfg: MatchConfig): MatchResult {
  const n = cfg.bots.length;
  let state = createGame({
    players: Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Bot ${i + 1}` })),
    ruleset: cfg.ruleset,
  });
  const events: GameEvent[] = [];

  const apply = (action: Action) => {
    const res = applyAction(state, action, cfg.rng);
    if (!res.ok) throw new Error(`Illegal action ${JSON.stringify(action)}: ${res.error.code} — ${res.error.message}`);
    state = res.state;
    if (cfg.recordEvents) events.push(...res.events);
  };

  const decide = (seat: number): Action => {
    const id = state.players[seat]!.id;
    return cfg.bots[seat]!(viewFor(state, id), getLegalActions(state, id), cfg.rng);
  };

  for (let seat = 0; seat < n; seat++) {
    const fixed = cfg.characters?.[seat];
    apply(fixed ? { type: 'SELECT_CHARACTER', playerId: state.players[seat]!.id, character: fixed } : decide(seat));
  }

  const maxActions = cfg.maxActions ?? 100_000;
  let count = 0;
  while (state.phase !== 'GAME_OVER') {
    if (++count > maxActions) throw new Error(`Match exceeded ${maxActions} actions`);
    const seat = state.players.findIndex((p) => p.id === state.activePlayerId);
    if (seat < 0) throw new Error(`No active player in phase ${state.phase}`);
    apply(decide(seat));
  }

  const outcome = state.outcome!;
  return {
    outcome,
    winnerSeat: outcome.type === 'WIN' ? state.players.findIndex((p) => p.id === outcome.winnerId) : null,
    rounds: state.round,
    characters: state.players.map((p) => p.character!),
    finalState: state,
    events,
  };
}
