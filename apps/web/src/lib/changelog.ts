export interface PatchNote {
  version: string;
  date: string;
  title: string;
  highlights: string[];
}

export const GAME_VERSION = 'v1.2.1';

export const PATCH_NOTES: readonly PatchNote[] = [
  {
    version: 'v1.2.1',
    date: 'Dec 1, 2026',
    title: 'Featured Turn Stage & Rising Tension',
    highlights: [
      'Featured Turn Showcase: Whoever is taking their turn now commands a large widescreen hero panel (with a 1.2s shot-reaction hold), while waiting players sit in a compact side roster.',
      'Rising Tension (Round 13+): Any bloodless round from Round 13 onward automatically loads +1 live bullet into the cylinder.',
      'Added version badge and in-game Update News log.',
    ],
  },
  {
    version: 'v1.1.0',
    date: 'Nov 29, 2026',
    title: 'Death Wish Rework & Mobile Polish',
    highlights: [
      'Round Ends on BANG: Whenever a live bullet fires, the round ends immediately and resets to 1/6 for the next round.',
      'Death Wish Counterplay: Players behind a BANG whose shot was skipped now have their armed Death Wish voided with 0 HP penalty.',
      'Mobile Layout: Compact 2×2 player grid, touch-friendly 2-column Power-Up card sheet, and iOS Safari fixes.',
    ],
  },
  {
    version: 'v1.0.0',
    date: 'Nov 28, 2026',
    title: 'Online Launch',
    highlights: [
      'Private 2–4 player online rooms with 4-letter codes, AI bots, turn timers, reconnects, and lobby chat.',
      '4 playable characters with unique passives: The Medic (6 Max HP), The Gunsmith (Safety Skip), The Daredevil (2× Death Wish), and The Gambler (Lucky Draw).',
      'Full graphic-novel character reaction poses, interactive Power-Up card hand, custom SFX/music, and Supabase profiles & leaderboards.',
    ],
  },
];
