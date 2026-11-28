# Game Assets Guide

Place all static game art, audio, and fonts inside `apps/web/public/assets/`.
Vite serves everything in `apps/web/public/` at the root URL, so `apps/web/public/assets/revolver/bullet.png` is loaded in the browser as `/assets/revolver/bullet.png`.

All paths are registered in [`manifest.json`](./manifest.json). As long as you match the filenames in `manifest.json` (or update the paths there), swapping placeholder art for final art requires zero code changes.

## Folder Structure

```
apps/web/public/assets/
├── manifest.json             # Asset path registry
├── characters/
│   ├── medic/                # portrait.png, icon.png, idle.png, aiming.png, relieved.png, hit.png, eliminated.png, death_wish.png
│   ├── gunsmith/             # same 8 files
│   ├── daredevil/            # same 8 files
│   └── gambler/              # same 8 files
├── revolver/                 # revolver.png, cylinder.png, bullet.png, muzzle_flash.png, smoke.png
├── table/                    # background.png, table_surface.png
├── powerups/                 # health_pack.png, add_bullet.png, death_wish.png, hidden_card.png
├── ui/                       # hp_full.png, hp_empty.png, logo.png, death_wish_aura.png, death_wish_blast.png
├── audio/
│   ├── sfx/                  # cylinder_spin.mp3, click.mp3, bang.mp3, heal.mp3, ...
│   └── music/                # menu_loop.mp3, game_tension.mp3, victory.mp3, defeat.mp3
└── fonts/                    # Custom .woff2 display/UI fonts (optional if using Google Fonts)
```

## Recommended Formats & Sizes
- **Images:** `.webp` or `.png` with transparent backgrounds (except `table/background.png`). Keep portraits ~512×512px and icons ~128×128px.
- **Audio:** `.mp3` or `.ogg` (keep SFX under 100 KB so they preload instantly).
- **Placeholders:** You don't need any real files to run Milestones 2–3; the UI will render styled fallback icons/colors whenever an asset file is missing.
