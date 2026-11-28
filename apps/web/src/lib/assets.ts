import type { CharacterId, PowerUpId } from '@rr/engine';

export type CharacterPose =
  | 'idle'
  | 'drawing'
  | 'aiming'
  | 'relieved'
  | 'hit'
  | 'eliminated'
  | 'deathWish';

export const CHARACTER_AVATAR: Record<CharacterId, string> = {
  MEDIC: '/assets/characters/medic/nurse_avatar.jpg',
  GUNSMITH: '/assets/characters/gunsmith/gunsmith_avatar.jpg',
  DAREDEVIL: '/assets/characters/daredevil/daredevil_avatar.jpg',
  GAMBLER: '/assets/characters/gambler/gambler_avatar.jpg',
};

export const CHARACTER_POWERUP_ART: Record<CharacterId, string> = {
  MEDIC: '/assets/characters/medic/nurse_drawing_powerups.jpg',
  GUNSMITH: '/assets/characters/gunsmith/gunsmith_drawing_powerups.jpg',
  DAREDEVIL: '/assets/characters/daredevil/daredevil_drawing_powerups.jpg',
  GAMBLER: '/assets/characters/gambler/gambler_drawing_powerups.jpg',
};

const CHAR_FOLDER: Record<CharacterId, string> = {
  MEDIC: 'medic',
  GUNSMITH: 'gunsmith',
  DAREDEVIL: 'daredevil',
  GAMBLER: 'gambler',
};

export function getCharacterPoseUrl(character: CharacterId, pose: CharacterPose): string {
  if (pose === 'idle') return CHARACTER_AVATAR[character];
  if (pose === 'drawing') return CHARACTER_POWERUP_ART[character];
  const folder = CHAR_FOLDER[character];
  const fileMap: Record<Exclude<CharacterPose, 'idle' | 'drawing'>, string> = {
    aiming: 'aiming.jpg',
    relieved: 'relieved.jpg',
    hit: 'hit.jpg',
    eliminated: 'eliminated.jpg',
    deathWish: 'death_wish.jpg',
  };
  return `/assets/characters/${folder}/${fileMap[pose]}`;
}

export const CHARACTER_META: Record<
  CharacterId,
  { accent: string; passiveLabel: string; passiveDetail: string }
> = {
  MEDIC: {
    accent: '#2dd4bf',
    passiveLabel: '6 Max HP',
    passiveDetail: 'Can heal up to 6 HP instead of 5.',
  },
  GUNSMITH: {
    accent: '#f59e0b',
    passiveLabel: 'Safety Skip',
    passiveDetail: 'Skips own shot in any round they use Add Bullet.',
  },
  DAREDEVIL: {
    accent: '#f43f5e',
    passiveLabel: '2x Death Wish',
    passiveDetail: 'Triggered Death Wish deals 2 HP to every opponent.',
  },
  GAMBLER: {
    accent: '#a855f7',
    passiveLabel: 'Lucky Draw',
    passiveDetail: 'Starts with a 1-time guaranteed −1 HP to a random enemy.',
  },
};

export const POWERUP_META: Record<
  PowerUpId,
  { icon: string; shortLabel: string; color: string; cardArt: string; tagline: string }
> = {
  HEALTH_PACK: {
    icon: '✚',
    shortLabel: 'Health Pack',
    color: '#2dd4bf',
    cardArt: '/assets/powerups/health_pack.jpg',
    tagline: 'Restore +1 HP immediately',
  },
  ADD_BULLET: {
    icon: '●',
    shortLabel: 'Add Bullet',
    color: '#f59e0b',
    cardArt: '/assets/powerups/add_bullet.jpg',
    tagline: 'Load +1 live round into cylinder',
  },
  DEATH_WISH: {
    icon: '☠',
    shortLabel: 'Death Wish',
    color: '#f43f5e',
    cardArt: '/assets/powerups/death_wish.jpg',
    tagline: 'Secretly reverse a fatal shot',
  },
  LUCKY_DRAW: {
    icon: '♦',
    shortLabel: 'Lucky Draw',
    color: '#a855f7',
    cardArt: '/assets/powerups/lucky_draw.jpg',
    tagline: 'Deal 1 guaranteed damage to a random foe',
  },
};

export const CARD_BACK_ART = '/assets/powerups/hidden_card.jpg';
