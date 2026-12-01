import { POWER_UPS, type GameEvent, type PlayerView } from '@rr/engine';

export interface LogEntry {
  id: number;
  text: string;
  tone: 'neutral' | 'danger' | 'heal' | 'special' | 'muted';
}

export function formatEvent(event: GameEvent, players: PlayerView[], id: number): LogEntry | null {
  const nameOf = (pid: string) => players.find((p) => p.id === pid)?.name ?? pid;

  switch (event.type) {
    case 'ROUND_STARTED':
      return { id, text: `— Round ${event.round} begins (${nameOf(event.starterId)} starts) —`, tone: 'muted' };
    case 'RISING_TENSION_STARTED':
      return {
        id,
        text: `☠ UNLUCKY ROUND ${event.round} — Rising Tension active! Bloodless rounds now load +1 live bullet.`,
        tone: 'danger',
      };
    case 'TENSION_BULLET_ADDED':
      return {
        id,
        text: `☠ Rising Tension: nobody was shot — the dealer slides +1 bullet into the cylinder (${event.liveBullets}/6)!`,
        tone: 'danger',
      };
    case 'POWERUPS_DISTRIBUTED':
      return { id, text: `Round ${event.round} supply drop: survivors receive a hidden power-up!`, tone: 'special' };
    case 'POWERUP_GRANTED':
      return { id, text: `You received ${POWER_UPS[event.powerUp].name}.`, tone: 'special' };
    case 'POWERUP_USED': {
      const actor = nameOf(event.playerId);
      if (event.powerUp === 'HEALTH_PACK') {
        return { id, text: `${actor} used Health Pack (+1 HP → ${event.hp}).`, tone: 'heal' };
      }
      if (event.powerUp === 'ADD_BULLET') {
        return { id, text: `${actor} loaded a live bullet (${event.liveBullets}/6).`, tone: 'danger' };
      }
      if (event.powerUp === 'DEATH_WISH') {
        return { id, text: `You secretly armed Death Wish for this round.`, tone: 'special' };
      }
      if (event.powerUp === 'LUCKY_DRAW') {
        return { id, text: `${actor} played Lucky Draw on ${nameOf(event.targetId!)}!`, tone: 'special' };
      }
      return null;
    }
    case 'POWERUP_TURN_ENDED':
      return { id, text: `${nameOf(event.playerId)} finished their Power-Up turn.`, tone: 'muted' };
    case 'SHOT_SKIPPED':
      return { id, text: `${nameOf(event.playerId)} skipped their shot (Gunsmith passive).`, tone: 'special' };
    case 'CLICK':
      return { id, text: `${nameOf(event.playerId)} pulled the trigger… CLICK! Safe.`, tone: 'neutral' };
    case 'BANG':
      return {
        id,
        text: event.deathWish
          ? `${nameOf(event.playerId)} pulled the trigger… BANG! DEATH WISH TRIGGERED!`
          : `${nameOf(event.playerId)} pulled the trigger… BANG!`,
        tone: 'danger',
      };
    case 'DEATH_WISH_BACKFIRED':
      return { id, text: `${nameOf(event.playerId)}'s Death Wish backfired (−2 HP)!`, tone: 'danger' };
    case 'DEATH_WISH_VOIDED':
      return { id, text: `Your Death Wish was voided (earlier player got shot — no penalty).`, tone: 'special' };
    case 'DAMAGE':
      if (event.source === 'DEATH_WISH_BLAST') {
        return { id, text: `${nameOf(event.playerId)} took ${event.amount} blast damage (${event.hp} HP left).`, tone: 'danger' };
      }
      if (event.source === 'LUCKY_DRAW') {
        return { id, text: `${nameOf(event.playerId)} lost ${event.amount} HP (${event.hp} HP left).`, tone: 'danger' };
      }
      return null;
    case 'PLAYER_ELIMINATED':
      return { id, text: `☠ ${nameOf(event.playerId)} has been eliminated!`, tone: 'danger' };
    case 'GAME_OVER':
      return {
        id,
        text: event.outcome.type === 'WIN' ? `🏆 ${nameOf(event.outcome.winnerId)} wins the match!` : `Match ended in a DRAW.`,
        tone: 'special',
      };
    default:
      return null;
  }
}
