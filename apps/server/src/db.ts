import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { GameEvent, GameState } from '@rr/engine';

const url = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

export const isDbConfigured = Boolean(
  url &&
    serviceKey &&
    url.startsWith('https://') &&
    !serviceKey.includes('PASTE_YOUR'),
);

export const supabaseAdmin: SupabaseClient | null = isDbConfigured
  ? createClient(url!, serviceKey!, { auth: { persistSession: false, autoRefreshToken: false } })
  : null;

/** Verifies a Supabase JWT from the browser handshake; returns the user UUID or null. */
export async function verifySupabaseToken(token: unknown): Promise<{ userId: string; label?: string } | null> {
  if (!supabaseAdmin || typeof token !== 'string' || !token) return null;
  try {
    const { data, error } = await supabaseAdmin.auth.getUser(token);
    if (error || !data.user) return null;
    return {
      userId: data.user.id,
      label: data.user.email ?? undefined,
    };
  } catch {
    return null;
  }
}

export interface PersistMatchInput {
  roomCode: string;
  startedAt: Date;
  endedAt: Date;
  finalState: GameState;
  events: { seq: number; round: number; event: GameEvent }[];
  /** Map from engine playerId ('p0'...) -> Supabase auth user UUID (only for authenticated humans). */
  userIds: Record<string, string | null>;
}

/**
 * Persists a finished match, its participants, and its full event log to Supabase.
 * Safe no-op when Supabase service key is not configured yet.
 */
export async function persistFinishedMatch(input: PersistMatchInput): Promise<void> {
  if (!supabaseAdmin) return;
  const { roomCode, startedAt, endedAt, finalState, events, userIds } = input;

  try {
    const winnerUserId =
      finalState.outcome?.type === 'WIN' ? (userIds[finalState.outcome.winnerId] ?? null) : null;

    const { data: matchRow, error: matchErr } = await supabaseAdmin
      .from('matches')
      .insert({
        room_code: roomCode,
        status: 'finished',
        mode: 'private',
        rounds_played: finalState.round,
        outcome: finalState.outcome?.type ?? null,
        winner_user_id: winnerUserId,
        ruleset: finalState.ruleset,
        started_at: startedAt.toISOString(),
        ended_at: endedAt.toISOString(),
      })
      .select('id')
      .single();

    if (matchErr || !matchRow) {
      console.error('[db] failed to insert match:', matchErr?.message);
      return;
    }

    const matchId = matchRow.id as string;

    // Insert authenticated match players
    const playerRows = finalState.players
      .map((p) => {
        const uid = userIds[p.id];
        if (!uid) return null;
        const isWinner = finalState.outcome?.type === 'WIN' && finalState.outcome.winnerId === p.id;
        return {
          match_id: matchId,
          user_id: uid,
          seat: p.seat,
          character: p.character,
          final_hp: p.hp,
          placement: isWinner || finalState.outcome?.type === 'DRAW' ? 1 : 2,
          eliminated_round: p.eliminatedRound,
          elo_delta: 0,
        };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null);

    if (playerRows.length > 0) {
      const { error: mpErr } = await supabaseAdmin.from('match_players').insert(playerRows);
      if (mpErr) console.error('[db] failed to insert match_players:', mpErr.message);
    }

    // Insert event log in chunks of 500
    const eventRows = events.map((e) => ({
      match_id: matchId,
      seq: e.seq,
      round: e.round,
      type: e.event.type,
      payload: e.event,
    }));

    for (let i = 0; i < eventRows.length; i += 500) {
      const chunk = eventRows.slice(i, i + 500);
      const { error: evErr } = await supabaseAdmin.from('match_events').insert(chunk);
      if (evErr) {
        console.error('[db] failed to insert match_events:', evErr.message);
        break;
      }
    }

    // Update lifetime stats for authenticated players
    for (const p of finalState.players) {
      const uid = userIds[p.id];
      if (!uid) continue;

      const { data: cur } = await supabaseAdmin
        .from('player_stats')
        .select('*')
        .eq('user_id', uid)
        .single();
      if (!cur) continue;

      const isWin = finalState.outcome?.type === 'WIN' && finalState.outcome.winnerId === p.id;
      const isDraw = finalState.outcome?.type === 'DRAW';
      let shotsSurvived = 0;
      let timesShot = 0;
      let dwTriggered = 0;
      let dwBackfired = 0;

      for (const { event } of events) {
        if (event.type === 'CLICK' && event.playerId === p.id) shotsSurvived++;
        if (event.type === 'BANG' && event.playerId === p.id) timesShot++;
        if (event.type === 'DEATH_WISH_TRIGGERED' && event.playerId === p.id) dwTriggered++;
        if (event.type === 'DEATH_WISH_BACKFIRED' && event.playerId === p.id) dwBackfired++;
      }

      const winsByChar = { ...(cur.wins_by_character as Record<string, number>) };
      if (isWin && p.character) {
        winsByChar[p.character] = (winsByChar[p.character] ?? 0) + 1;
      }

      await supabaseAdmin
        .from('player_stats')
        .update({
          games_played: (cur.games_played as number) + 1,
          wins: (cur.wins as number) + (isWin ? 1 : 0),
          draws: (cur.draws as number) + (isDraw ? 1 : 0),
          shots_survived: (cur.shots_survived as number) + shotsSurvived,
          times_shot: (cur.times_shot as number) + timesShot,
          death_wishes_triggered: (cur.death_wishes_triggered as number) + dwTriggered,
          death_wishes_backfired: (cur.death_wishes_backfired as number) + dwBackfired,
          wins_by_character: winsByChar,
          updated_at: new Date().toISOString(),
        })
        .eq('user_id', uid);
    }

    console.log(`[db] saved match ${matchId} (room ${roomCode}, ${events.length} events)`);
  } catch (err) {
    console.error('[db] unexpected error persisting match:', err);
  }
}
