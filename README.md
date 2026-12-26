# Chalked

A pool roguelike deckbuilder that runs in the browser. Pot balls to beat the score, play cards to bend the rules of each shot, and buy relics that break the game.

**[Play it here](https://chalked-game.vercel.app)**, on a computer or a phone.

![A bank shot off the break scoring 1,425](docs/shot.webp)

| Pick a game | The shop between racks | The Devil's deal |
| --- | --- | --- |
| ![Three posters: Chalked, Devil's Dealing and Classic](docs/modes.webp) | ![Cards, relics and ball upgrades for sale](docs/shop.webp) | ![Blood Money: $16 now, one shot fewer this rack](docs/deal.webp) |

## Set it up

You need [Node.js](https://nodejs.org) 22.12 or newer.

```bash
git clone https://github.com/RafiPibe/chalked.git
cd chalked
npm install
npm run dev
```

Open the address it prints, usually http://localhost:5173. There is no account: your run is saved in the browser's `localStorage`. **Save and quit** in the menu goes back to the title screen, where **Continue** picks the run up again. There is one save, shared by all four modes. Matches against a friend are not saved.

Other commands:

```bash
npm test           # rules, scoring, physics and viewport tests
npm run build      # type check, then build to dist/
npm run preview    # serve the built version
npm run balance    # a bot plays full runs and prints win rates (options in scripts/balance.ts)
```

The game deploys to Vercel as a static Vite site.

### Playing a friend locally

Online matches need the room server in `server/`. Run it in a second terminal, next to `npm run dev`:

```bash
cd server
npm install
npm run dev        # http://localhost:8787, where the game looks for it by default
npm test           # plays whole matches against the running server
```

Open the game in two browser windows. No Cloudflare account is needed for this.

### Deploying the room server

It is a Cloudflare Worker with one Durable Object per room, and fits the free plan.

1. In the Cloudflare account that has the domain, go to **Workers & Pages**, **Create application**, **GitHub**, and pick this repo. Name it `chalked-room`, with root directory `server`, no build command, and `npx wrangler deploy` to deploy. Every push to `main` then deploys it. Under **Build watch paths**, `server/*` and `src/game/*` are enough.
2. In Vercel, set `VITE_PVP_URL` to `https://room.faraihanrafia.com` and deploy the game again, as the address is built in. Without it, **Play a friend** stays hidden.

The domain is set in `server/wrangler.jsonc`. It is not a free `workers.dev` address because some networks in Indonesia block those.

The server only lets in the address in `GAME` in `server/wrangler.jsonc`, and localhost. Vercel's preview links cannot connect. Raise `PROTOCOL` in `src/game/pvp.ts` when a change to the messages would break older pages: they are then asked to refresh.

## How the game works

### Four modes

- **Chalked**: the main game. Reach the target score on every rack.
- **Devil's Dealing**: the same run against the Devil. You each get 5 shots a rack and the higher score takes it. Choose Chalked rules (one shot each, every ball pays) or Classic rules (solids or stripes, pot your own to shoot again). Then choose what he brings: just a cue, a loaded deck of his own cards, or cards and a dirty deal for you before every rack. Last, Easy, Normal or Hard sets how well he aims and thinks.
- **Classic**: plain 8-ball against a bot, with no cards. Easy, Normal or Hard.
- **Wuxia**: pool with eight kung fu moves, paid for with Qi. No cards, relics or shop.
  - **Solo trial**: eight tables, each laid out in its own shape. Clear every ball before your shots run out. Every 2 balls give 1 Qi, unless a move potted them, and each table teaches a new move.
  - **Master duel**: you and a rival bring three moves each. First to pot 8 balls takes the round, best of 3. Every ball gives 1 Qi, unless a move potted it.
  - **Play a friend**: an online match by room code or link.
    1. You each ban one of the eight moves in secret. If you differ, a coin picks which ban counts.
    2. You take turns picking moves until you both have three. A move goes to one player only, and whoever picks second shoots first.
    3. You have 20 health each and get one shot a turn, pot or not. Every ball deals 1 damage, at most 8 a turn, and 2 from turn 21. Pot the cue ball and the balls from that shot hurt you instead.
    4. When the clock runs out, your shot goes off by itself. Lose the connection and you have 60 seconds to come back.

### A Chalked run

1. A run is 4 venues with 3 racks each. You get a free break and 7 shots to reach the rack's target score.
2. Before each shot you draw up to 5 cards and get 3 Chalk to play them with.
3. Beat the target and you are paid chips, with more for shots left over.
4. Spend chips in the shop on cards, relics and ball upgrades, then go to the next rack.
5. The last rack of each venue has a boss with a nasty rule, such as sealed pockets or slippery felt.

Run out of shots below the target and the run is over. Win all 12 racks and you can carry on in Endless.

### Scoring

Each shot scores **base × mult**. A ball is worth 50 base plus 10 times its number, so the 7 is worth 120. Stripes have the bigger numbers, so every solid also adds +1× mult. These add more:

| Combo | How | Pays |
| --- | --- | --- |
| Clean pocket | Pot a ball without a cushion | +25 base |
| Bank shot | Off a cushion and in | +1.5× |
| Combination | One ball knocks in the next, not on the break | +1× per link |
| Multi-pot | Each extra ball in one shot | +0.5× |
| Run | Pot the next number up (3, 4, 5) | +1.5×, then +3×, +4.5×… |
| Flush | Pot solids or stripes in a row, even over a miss | +0.5×, then +1×, +1.5×… |
| Pair | Pot the same number twice in a rack | +1.5×, and more for a third |
| Finish on an 8 | Win the rack with an 8 | Double chips |
| Clear the table | If you are still short of the target | +500 × rack number |

A miss ends your Run. Pot the cue ball and the shot scores nothing and pays nothing. Pot the 8 while other balls are still on the table and the shot is void, plus you lose an extra shot, unless you played Early Eight.

### Building your run

- **Cards** last for one shot, then go to the discard pile. Some change a ball's number or suit for the rest of the run, which is how you set up Runs and Pairs.
- **Relics** always work. You can hold 5. From rack 6 on, every shop has a stronger one on the shelf, such as Trophy Shelf (more relic slots) or Encore (an extra shot every rack).
- **Ball upgrades** make a ball Gold, Bouncy, Volatile or Glass.
- **Finishes** are rare versions of cards and relics: Foil adds base, Shiny doubles the mult, and Shadow makes a card cheaper or a relic bring its own slot.

## Controls

| | Mouse | Touch |
| --- | --- | --- |
| Aim | Move the mouse | Drag on the table, or tap where to point |
| Shoot | Hold, pull back, release | Pull the bar on the left, release |
| Move the cue ball on the break | Drag it along the line | Drag it along the line |
| Cancel a shot | Right-click or `Esc` | Let go near the top of the bar |
| Play a card | Double-click it, or click it for options | Tap it for options |
| Undo cards | **Take cards back** | **Take cards back** |
| Spin | Click the cue ball at the bottom right | Tap the cue ball, then set the mark |
| Read a card in the shop | Click it to enlarge | Tap it to enlarge |
| Skip a score count or boss intro | Click the table | Tap the table |

Hover over a ball, or hold it on touch, to see what it does. **Combos** shows the scoring list during a game. **Index** on the title screen lists every ball, card and relic. **How to play** is on the title screen, in the pause menu and behind the **?** in the top bar, and your first game walks you through the screen one part at a time, and your first shop does the same. **Start tutorial** on the How to play page runs both again.

## Code layout

| Path | What |
| --- | --- |
| `src/game/config.ts` | Table size, physics constants, target score curve, prices, ball colours |
| `src/game/content.ts` | 29 cards, 24 relics, 3 card and relic finishes, 4 ball modifiers, 4 boss twists |
| `src/game/physics.ts` | Fixed-step (60 Hz × 10) circle physics, telemetry, aim raycast, rack layout |
| `src/game/scoring.ts` | Pure shot scoring + Run Streak progression |
| `src/game/transforms.ts` | Pure ball transform helpers (skip-8 math, twins, previews) |
| `src/game/engine.ts` | rAF loop, input, canvas rendering, scoring playback |
| `src/game/render.ts` | Canvas drawing for table, balls, cue |
| `src/game/classic.ts` | Rules of 8-ball: fouls, groups, who shoots next |
| `src/game/wuxia.ts` | Wuxia's moves, Qi, table shapes and rules |
| `src/game/wuxiaShow.ts` | Canvas drawing for the moves |
| `src/game/pvp.ts` | Rules and messages of a match against a friend, shared by the game and the server |
| `src/net/pvp.ts`, `src/store/pvpStore.ts` | The connection to the room, and what the game knows about it |
| `src/components/Pvp.tsx` | Room, ban, draft and result screens |
| `server/` | The room server |
| `src/game/bot.ts` | Picks shots for the Devil, the Classic bot and the Wuxia rival |
| `src/game/audio.ts` | Sound effects and music |
| `src/store/gameStore.ts` | Zustand run state, card plays + undo snapshot, shop, persistence |
| `src/components/` | React UI (HUD, dock, tooltip, shop, inspector, overlays) |
| `scripts/balance.ts` | Bot that plays full runs on the real store and physics; used to set target scores and item strength |

## Art and sound still to make

Matches against a friend use stand-ins for these:

| What | Now | Where |
| --- | --- | --- |
| Ban stamp, and the marks on picked moves | CSS | `.move-mark` in `src/index.css` |
| Coin, both faces | CSS | `.coin` in `src/index.css` |
| Health bar | CSS | `.health` in `src/index.css` |
| Hit effect when a player takes damage | Only the bar moves | `Health` in `src/components/Pvp.tsx` |
| Tick for the last 5 seconds | The clock changes colour, with no sound | `PvpScore` in `src/components/Pvp.tsx` |
| Sound when your friend joins the room | None | `Lobby` in `src/components/Pvp.tsx` |

## Credits

Relic and boss icons are from [game-icons.net](https://game-icons.net) under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/): crossed chains, poker hand, laser and horned skull by Lorc; chameleon by DarkZaitzev; the rest by Delapouite. The cue is from [UIX Icons](https://github.com/mdrakibshekh/uix-icons) (MIT). Icons were recoloured.

Shop music is "Buy something!" by CleytonKauffman, from [OpenGameArt](https://opengameart.org/content/shop-theme) (CC0).

Table music is "Icy Cold Blues" by Julie Damsgaard (Spring Spring), from [OpenGameArt](https://opengameart.org/content/icy-cold-blues) (CC0). The organ and piano versions are joined into one loop.

Card sounds are from [Casino Audio](https://opengameart.org/content/54-casino-sound-effects-cards-dice-chips) by Kenney (CC0). The ka-ching, aww, boom, gunshot, beep, chime and demon laugh are from [Myinstants](https://www.myinstants.com).

Wuxia's chants, gong and tune are cut from Chinese pool game adverts and a dodge steps video on YouTube. Its monkey, whip, cow and bone snap are from [Myinstants](https://www.myinstants.com). These belong to their makers and have no open licence. The brush letters are a small cut of [Ma Shan Zheng](https://fonts.google.com/specimen/Ma+Shan+Zheng) (SIL Open Font License).
