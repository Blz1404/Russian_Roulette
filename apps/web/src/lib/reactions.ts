import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameEvent } from '@rr/engine';
import type { CharacterPose } from './assets';

export type TransientPose = Extract<CharacterPose, 'relieved' | 'hit' | 'deathWish'>;

export interface SeatPopup {
  id: number;
  playerId: string;
  text: string;
  tone: 'damage' | 'heal' | 'safe' | 'special';
}

export type ArenaBurst = 'none' | 'bang' | 'death-wish' | 'lucky-draw';

/**
 * Translates engine events into timed character reaction poses, floating HP/status popups,
 * and full-table camera shake / shockwave bursts for both local and online matches.
 */
export function useReactionDirector() {
  const [transientPoses, setTransientPoses] = useState<Record<string, TransientPose>>({});
  const [popups, setPopups] = useState<SeatPopup[]>([]);
  const [arenaBurst, setArenaBurst] = useState<ArenaBurst>('none');
  const [spotlightHoldId, setSpotlightHoldId] = useState<string | null>(null);

  const seqRef = useRef(1);
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      for (const t of timersRef.current) window.clearTimeout(t);
    };
  }, []);

  const schedule = (fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
  };

  const resetReactions = useCallback(() => {
    for (const t of timersRef.current) window.clearTimeout(t);
    timersRef.current = [];
    setTransientPoses({});
    setPopups([]);
    setArenaBurst('none');
    setSpotlightHoldId(null);
  }, []);

  const triggerEvents = useCallback((events: GameEvent[]) => {
    if (events.length === 0) return;

    const nextPoses: Record<string, TransientPose> = {};
    const newPopups: SeatPopup[] = [];
    let burst: ArenaBurst = 'none';
    let shotActorId: string | null = null;

    const pushPopup = (playerId: string, text: string, tone: SeatPopup['tone']) => {
      newPopups.push({ id: seqRef.current++, playerId, text, tone });
    };

    for (const ev of events) {
      if (ev.type === 'CLICK') {
        nextPoses[ev.playerId] = 'relieved';
        shotActorId = ev.playerId;
        pushPopup(ev.playerId, 'CLICK · SAFE', 'safe');
      } else if (ev.type === 'BANG') {
        shotActorId = ev.playerId;
        if (ev.deathWish) {
          nextPoses[ev.playerId] = 'deathWish';
          pushPopup(ev.playerId, '☠ DEATH WISH!', 'special');
          burst = 'death-wish';
        } else {
          nextPoses[ev.playerId] = 'hit';
          burst = 'bang';
        }
      } else if (ev.type === 'DAMAGE') {
        nextPoses[ev.playerId] = 'hit';
        pushPopup(ev.playerId, `−${ev.amount} HP`, 'damage');
      } else if (ev.type === 'POWERUP_USED') {
        if (ev.powerUp === 'HEALTH_PACK') {
          pushPopup(ev.playerId, '+1 HP', 'heal');
        } else if (ev.powerUp === 'ADD_BULLET') {
          pushPopup(ev.playerId, '+1 BULLET', 'special');
        } else if (ev.powerUp === 'DEATH_WISH') {
          nextPoses[ev.playerId] = 'deathWish';
          pushPopup(ev.playerId, '☠ ARMED', 'special');
        } else if (ev.powerUp === 'LUCKY_DRAW') {
          burst = 'lucky-draw';
          pushPopup(ev.playerId, '♦ LUCKY DRAW', 'special');
        }
      } else if (ev.type === 'SHOT_SKIPPED') {
        pushPopup(ev.playerId, 'SHOT SKIPPED', 'safe');
      } else if (ev.type === 'DEATH_WISH_BACKFIRED') {
        nextPoses[ev.playerId] = 'hit';
        burst = 'bang';
      }
    }

    if (Object.keys(nextPoses).length > 0) {
      setTransientPoses((prev) => ({ ...prev, ...nextPoses }));
      const affected = Object.keys(nextPoses);
      schedule(() => {
        setTransientPoses((prev) => {
          const copy = { ...prev };
          for (const pid of affected) delete copy[pid];
          return copy;
        });
      }, 2700);
    }

    if (newPopups.length > 0) {
      setPopups((prev) => [...prev, ...newPopups]);
      const ids = new Set(newPopups.map((p) => p.id));
      schedule(() => {
        setPopups((prev) => prev.filter((p) => !ids.has(p.id)));
      }, 2200);
    }

    if (burst !== 'none') {
      setArenaBurst(burst);
      schedule(() => setArenaBurst('none'), 900);
    }

    if (shotActorId) {
      const held = shotActorId;
      setSpotlightHoldId(held);
      schedule(() => {
        setSpotlightHoldId((cur) => (cur === held ? null : cur));
      }, 1250);
    }
  }, []);

  return {
    transientPoses,
    popups,
    arenaBurst,
    spotlightHoldId,
    triggerEvents,
    resetReactions,
  };
}
