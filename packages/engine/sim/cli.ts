/**
 * Balance simulator. Plays many bot games and reports win rates.
 *
 *   npm run sim -- --games 20000 --players 4
 *   npm run sim -- --matrix --games 5000            (2-player head-to-head grid)
 *   npm run sim -- --characters MEDIC,GAMBLER --games 10000
 *   Options: --bot heuristic|random   --seed <string>
 */
import {
  CHARACTER_IDS,
  CHARACTERS,
  createSeededRng,
  heuristicBot,
  randomBot,
  runMatch,
  type Bot,
  type CharacterId,
  type Rng,
} from '../src/index';

function parseArgs(argv: string[]) {
  const args: Record<string, string | true> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (!a.startsWith('--')) continue;
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith('--')) {
      args[a.slice(2)] = next;
      i++;
    } else args[a.slice(2)] = true;
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
const games = Number(args.games ?? 10000);
const seed = String(args.seed ?? 'balance');
const bot: Bot = args.bot === 'random' ? randomBot : heuristicBot;
const rng: Rng = createSeededRng(seed);

const pct = (x: number) => `${(x * 100).toFixed(1)}%`.padStart(7);
const pad = (s: string | number, n: number) => String(s).padEnd(n);

function pickRandomLineup(n: number): CharacterId[] {
  return Array.from({ length: n }, () => CHARACTER_IDS[rng.int(CHARACTER_IDS.length)]!);
}

function runLineupStats(n: number, fixed?: CharacterId[]) {
  const appear: Record<string, number> = {};
  const wins: Record<string, number> = {};
  const seatWins = Array(n).fill(0) as number[];
  let draws = 0;
  let totalRounds = 0;
  let maxRounds = 0;

  for (let g = 0; g < games; g++) {
    const lineup = fixed ?? pickRandomLineup(n);
    const res = runMatch({ bots: Array(n).fill(bot), rng, characters: lineup });
    totalRounds += res.rounds;
    maxRounds = Math.max(maxRounds, res.rounds);
    for (const c of res.characters) appear[c] = (appear[c] ?? 0) + 1;
    if (res.winnerSeat === null) draws++;
    else {
      seatWins[res.winnerSeat]!++;
      const c = res.characters[res.winnerSeat]!;
      wins[c] = (wins[c] ?? 0) + 1;
    }
  }

  console.log(`\n${games} games · ${n} players · bot=${args.bot ?? 'heuristic'} · seed=${seed}`);
  console.log(`Lineup: ${fixed ? fixed.join(' vs ') : 'random per seat'}`);
  console.log(`Avg rounds: ${(totalRounds / games).toFixed(2)}   Max rounds: ${maxRounds}   Draws: ${pct(draws / games).trim()}`);

  console.log(`\n${pad('Character', 16)}${pad('Games', 9)}Win rate (per appearance; fair ≈ ${pct(1 / n).trim()})`);
  for (const c of CHARACTER_IDS) {
    if (!appear[c]) continue;
    console.log(`${pad(CHARACTERS[c].name, 16)}${pad(appear[c]!, 9)}${pct((wins[c] ?? 0) / appear[c]!)}`);
  }

  console.log(`\n${pad('Seat', 16)}Win rate (seat 1 starts round 1)`);
  seatWins.forEach((w, i) => console.log(`${pad(`Seat ${i + 1}`, 16)}${pct(w / games)}`));
}

function runMatrix() {
  console.log(`\n2-player head-to-head · ${games} games per pairing · bot=${args.bot ?? 'heuristic'} · seed=${seed}`);
  console.log('Row character win rate vs column character (seats alternate; draws excluded)\n');
  const colW = 12;
  console.log(pad('', 16) + CHARACTER_IDS.map((c) => pad(c, colW)).join(''));
  for (const a of CHARACTER_IDS) {
    let row = pad(a, 16);
    for (const b of CHARACTER_IDS) {
      let aWins = 0;
      let decisive = 0;
      for (let g = 0; g < games; g++) {
        const aSeat = g % 2;
        const lineup: CharacterId[] = aSeat === 0 ? [a, b] : [b, a];
        const res = runMatch({ bots: [bot, bot], rng, characters: lineup });
        if (res.winnerSeat === null) continue;
        decisive++;
        if (res.winnerSeat === aSeat) aWins++;
      }
      row += pad(pct(aWins / Math.max(1, decisive)).trim(), colW);
    }
    console.log(row);
  }
}

const started = Date.now();
if (args.matrix) {
  runMatrix();
} else if (typeof args.characters === 'string') {
  const lineup = args.characters.split(',').map((c) => c.trim().toUpperCase()) as CharacterId[];
  for (const c of lineup) {
    if (!CHARACTER_IDS.includes(c)) throw new Error(`Unknown character ${c}. Use: ${CHARACTER_IDS.join(', ')}`);
  }
  runLineupStats(lineup.length, lineup);
} else {
  runLineupStats(Number(args.players ?? 4));
}
console.log(`\nDone in ${((Date.now() - started) / 1000).toFixed(1)}s`);
