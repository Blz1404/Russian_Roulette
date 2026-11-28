# Russian Roulette Online

**Play Live:** https://russianroulette-nu.vercel.app

A character-based, turn-based Russian Roulette game for 2–4 players, with power-ups. The full design is in the tech plan.

## Project layout

```
apps/
  web/public/assets/ Static game art, audio, fonts + manifest.json
docs/
  SUPABASE_SETUP.md  Step-by-step Supabase setup guide
packages/
  engine/            Pure rules engine (no I/O). Shared later by server + web client.
    src/
      types.ts       State, actions, events, errors
      ruleset.ts     Characters, power-ups, default rules (tunable)
      engine.ts      createGame() + applyAction(state, action, rng) reducer
      legal.ts       getLegalActions(), canUsePowerUp()
      visibility.ts  viewFor() / filterEventsFor(): hide inventories + Death Wish
      rng.ts         Seeded, crypto and scripted RNGs
      bots.ts        Random + heuristic bots
      simulation.ts  runMatch(): full bot-vs-bot games
    test/            Vitest unit tests
    sim/cli.ts       Balance simulator
supabase/
  schema.sql         PostgreSQL schema + RLS policies for Supabase
```

Planned next: `apps/web` (React local prototype → online client) and `apps/server` (Socket.IO + Supabase + Redis).

## Commands

```bash
npm install
npm run dev:server       # start Socket.IO multiplayer server on http://localhost:3001
npm run dev              # start React web app on http://localhost:5173
npm run build            # production build of apps/web
npm test                 # run engine tests
npm run typecheck        # strict TypeScript check across engine, web, and server
npm run sim -- --games 20000 --players 4       # character win rates, random lineups
npm run sim -- --matrix --games 5000           # 2-player head-to-head grid
npm run sim -- --characters MEDIC,GAMBLER      # a fixed lineup
```

## Using the engine

```ts
import { createGame, applyAction, createCryptoRng, viewFor, filterEventsFor } from '@rr/engine';

let state = createGame({ players: [{ id: 'u1', name: 'Ana' }, { id: 'u2', name: 'Ben' }] });
const res = applyAction(state, { type: 'SELECT_CHARACTER', playerId: 'u1', character: 'MEDIC' }, createCryptoRng());
if (res.ok) {
  state = res.state;
  // Per player: send viewFor(state, playerId) and filterEventsFor(res.events, playerId)
}
```

## Rules implemented

- 3 starting HP. Max HP is 5 (6 for The Medic). The 6-chamber gun starts with 1 bullet and is re-spun before every shot.
- Any hit resets the gun to 1 bullet. Add Bullet stacks up to 6/6. You can't use a Health Pack at max HP or Add Bullet at 6/6.
- **Character passives:**
  - **The Medic:** Max HP cap is 6 instead of 5.
  - **The Gunsmith:** Skips their own shot in any round they use Add Bullet.
  - **The Daredevil:** Successful Death Wish deals 2 HP damage to every other survivor (instead of 1).
  - **The Gambler:** Starts with a unique 1-time power-up, **Lucky Draw** (guaranteed −1 HP to a random surviving opponent).
- Death Wish is hidden from opponents; to them it looks identical to skipping. If you are shot while it's active, every other survivor loses 1 HP instead of you. If you aren't shot, you lose 2 HP at round end. Stacked Death Wishes resolve independently.
- Players at 0 HP are out immediately and skip any shot they had left. The game ends the moment 1 player remains. If the last players die together, it's a draw.
- At the start of rounds 3, 6, 9… every survivor gets 1 random power-up. Inventories are capped at 6; a player with a full inventory gets nothing.
- The starting player rotates clockwise each round, skipping eliminated seats.
- `TIMEOUT` (sent by the server) picks a random character, skips the power-up turn, or pulls the trigger, depending on the phase. `LEAVE` eliminates the player.
