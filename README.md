# Chalked

A single-player 8-ball pool roguelike deckbuilder. Stack the deck. Bend the felt.

4 venues × 3 racks, 7 shots per rack. Pot balls in number order for Run Streak mult, pot the same number twice in a rack for a pair, play cards onto each shot, and permanently repaint your 15-ball roster as the run goes on. Everything runs in the browser; progress lives in `localStorage`.

## Run it

```bash
npm install
npm run dev        # local dev server
npm test           # scoring, streak, transforms, physics, undo, early-8 checks
npm run balance    # a bot plays 200 full runs and prints win rates (options in scripts/balance.ts)
npm run build      # tsc --noEmit + vite build → dist/
```

Deploys to Vercel as a static Vite site with no extra config (build `npm run build`, output `dist`).

## Controls

- Move the mouse to aim. Press and pull back to set power, release to shoot. Aim locks while you hold the button; the gauge on the left shows power from green (soft) to red (100%).
- Right-click or `Esc` cancels a pull or a card's targeting.
- Click a card to play it. Click a played card's chip to unplay it, or **Clear Selected Cards** to undo every play this shot.
- Spin: click the cue-ball widget (bottom right). Double-click to centre.

## Layout

| Path | What |
| --- | --- |
| `src/game/config.ts` | Table size, physics constants, target score curve, prices, ball colours |
| `src/game/content.ts` | 22 cards, 13 relics, 3 card and relic finishes, 4 ball modifiers, 4 boss twists |
| `src/game/physics.ts` | Fixed-step (60 Hz × 10) circle physics, telemetry, aim raycast, rack layout |
| `src/game/scoring.ts` | Pure shot scoring + Run Streak progression |
| `src/game/transforms.ts` | Pure ball transform helpers (skip-8 math, twins, previews) |
| `src/game/engine.ts` | rAF loop, input, canvas rendering, scoring playback |
| `src/game/render.ts` | Canvas drawing for table, balls, cue |
| `src/game/audio.ts` | Procedural Web Audio SFX |
| `src/store/gameStore.ts` | Zustand run state, card plays + undo snapshot, shop, persistence |
| `src/components/` | React UI (HUD, dock, tooltip, shop, inspector, overlays) |
| `scripts/balance.ts` | Bot that plays full runs on the real store and physics; used to set target scores and item strength |

## Credits

Relic and boss icons are from [game-icons.net](https://game-icons.net) under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/): crossed chains, poker hand, laser and horned skull by Lorc; chameleon by DarkZaitzev; the rest by Delapouite. The cue is from [UIX Icons](https://github.com/mdrakibshekh/uix-icons) (MIT). Icons were recoloured.

Shop music is "Buy something!" by CleytonKauffman, from [OpenGameArt](https://opengameart.org/content/shop-theme) (CC0).

Table music is "Icy Cold Blues" by Julie Damsgaard (Spring Spring), from [OpenGameArt](https://opengameart.org/content/icy-cold-blues) (CC0). The organ and piano versions are joined into one loop.
