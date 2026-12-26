# Wuxia: design

Status: approved and built, not committed.

What changed after playing it. This list wins over anything below that says otherwise:

- Every move is far stronger. A ball a move takes flies straight into a pocket and nothing stops it.
  - Flash Step swallows every ball within 13 cm of the line between its holes. It uses no shot, and is good for one a shot.
  - Its show runs 2.6 s after the name: night falls, the hole tears across the table in six jumps while a giant monk leaves copies of himself, then it bursts, throws the cue ball up at the lamp and drops it. Reduced motion keeps the plain hole.
  - Scorpion takes every ball within 80 cm of its pocket, rolling or still, never the cue ball. It costs 2 Qi.
  - Cow pots every ball in a wide cone behind the first one, and the cow is 78 cm wide.
  - Shake the Head costs 3 Qi, tilts harder, lasts 6 s and the pockets are a little wider while it lasts.
  - Its show: the cloth is a sea in a storm that piles up on the low side, a monk rides the cue ball, and lions come out of the pockets to bite the balls. Lightning brings 4 more lions at 1.9 s and a parade of 18 at 3.8 s, and a great wave breaks at 5.3 s. The picture tilts, rolls and doubles. Reduced motion keeps the two lions and the dial.
  - Monkey and Prodigal Kick pot what the cue ball touches. The kicked ball is 7 times its size for about 4 s, never rolls slower than 400 cm/s, and pots about 7 balls in 10.
  - Bear pots about half the balls.
- Table 8 teaches an eighth move, 北方盘龙 Coiling Dragon of the North: 3 Qi, a table move, uses no shot.
  - A dragon comes out of the cue ball and chases the pearl you hold for 8 s. It eats every ball within 8 cm of its nose, about 33 of the 45 with an ordinary hand, grows 8 cm with each, and lands early when the table is empty. A mouse leads it without a press, a finger has to be held down.
  - Its show: northern lights and snow, lanterns and firecrackers on the rails, monks who carry it, a count on the cloth, and at the end it coils up over the whole table.
  - 1.3 s later it blows the table apart. The table breaks into 28 pieces and slams back together, and every ball left, the cue ball too, is thrown outwards at 280 to 620 cm/s. This is part of the shot: what drops counts. The cue ball cannot drop.
  - It is not in the duel, where one of them could win a round **(my call)**.
  - It is saved and replayed like Shake the Head, as the way it was led 10 times a second.
- The dragon after a win is the same dragon, not a still picture: 4.7 s, looping across the table from the right, swallowing what is left, and off on the left.
- Monkey, Scorpion, Cow, Kick and Bear have shows of their own. They change nothing about the shot. Reduced motion keeps the plain look.
  - Monkey: the cloth is a turning flower, the thread is rainbow silk that blooms, each potted ball adds a monkey to the parade, and it rains bananas.
  - Scorpion: a desert spirals into the pocket, small scorpions carry the balls in, and the big one gets fatter with each ball until it burps.
  - Cow: the mountain splits, a herd of 22 stampedes, and the cow flies past the moon and lands on its back in milk.
  - Prodigal Kick: a football pitch with monks in the stands, a boot on an endless leg, and a burning cue ball with an angry face.
  - Bear: lava, a bear the size of the table with laser eyes, three slams that split the table, then small bears from the sky.
  - The shot is over only when the finale is: 1.5 s after the move ends, or 3.6 s after the cow takes off. A tap speeds it up.
- In the trial 1 Qi takes 2 balls, not 3. Balls potted by a move give no Qi in either game.
- Tables have 27 to 45 balls and give 5 to 10 shots. Stars are for 0, 1 and 3 shots left.
- In the trial a full-power shot hits up to 3 times as hard and the pockets reach 2.5 cm further.

Lines marked **(my call)** were not asked for or confirmed. They are the ones to check first.

## What it is

A fourth poster on the title wall. Pool with absurd kung fu ultimates, taken from the Chinese pool game ads and the "dodge steps" video. No cards, relics, chalk or shop: you have shots, Qi and moves.

Picking the poster asks which game:

1. **Solo trial**, the main one. Clear the whole table before your shots run out.
2. **Master duel**. You against a rival who has moves too.

Not included: moves in the other modes, online play, an endless ladder.

## Solo trial

- Eight tables, each with 27 to 45 balls laid out in a shape and 5 to 10 shots.
- Clear every ball to win the table. Run out of shots and you retry the same table; nothing else is lost **(my call)**.
- Every 2 balls potted without a move give 1 Qi. You hold at most 3.
- Each table starts you with enough Qi to use its new move once; table 8 starts full **(my call)**.
- Potting the cue ball: the shot is spent, that shot earns no Qi, and you place the cue ball anywhere **(my call)**.
- Stars: 1 for clearing, 2 with one or more shots left, 3 with three or more left **(my call)**. Best stars per table are kept, and any table you have reached can be replayed.

| Table | Shape | New move |
|---|---|---|
| 1 | Ring | Flash Step |
| 2 | 人 person | Wave to the Scorpion |
| 3 | 山 mountain | Hit the Cow Across the Mountain |
| 4 | 中 middle | Shake the Head |
| 5 | 川 river | Monkey Weaves the Thread |
| 6 | 力 strength | Prodigal Kick |
| 7 | 王 king | Bear Shakes its Fur |
| 8 | 龙 dragon | Coiling Dragon of the North |

The shapes are **my call**, picked to suit the move: the thread weaves between the three strokes of 川, and the cow is hit across 山. All trial balls are solids, coloured by stroke so the character reads. There is no 8-ball.

## Master duel

- 15 balls in the usual triangle, all fair game. First to pot 8 wins the round, best of 3.
- A pot earns another shot. A miss or a scratch passes the table.
- On a scratch the other side places the cue ball and gets the balls that shot potted **(my call)**. All 15 balls therefore always count for someone, so every round has a winner.
- +1 Qi per ball potted, and +1 when the rival uses a move on you. You hold at most 3. Balls potted with a move score but give no Qi, or a Bear could pay for the next Bear **(my call)**.
- You pick 3 of the 7 moves, the rival gets 3 at random. All seven are open here from the start **(my call)**.
- The rival has the same three levels as the Classic bot.

## The seven moves

Qi costs are first guesses for the balance bot to correct.

| Move | Qi | What you do | What happens |
|---|---|---|---|
| 闪身步 Flash Step | 1 | choose a spot | the cue ball drops into a black hole and comes out there, then you shoot |
| 跟蝎子招手 Wave to the Scorpion | 1 | choose a pocket, then shoot | a scorpion behind it pulls in balls rolling near it |
| 隔山打牛 Hit the Cow Across the Mountain | 1 | shoot | the first ball hit stays put and the ball behind it takes the full force |
| 摇头晃脑 Shake the Head | 3 | drag to steer for 6 seconds | lion heads on the rails, the table tilts, every ball rolls downhill |
| 猴子绕花线 Monkey Weaves the Thread | 2 | draw a line from the cue ball | the cue ball follows the line and knocks away what it meets |
| 浪子踢球 Prodigal Kick | 3 | aim | a foot boots the cue ball, it grows huge and rolls through the rack |
| 狗熊哆嗦毛 Bear Shakes its Fur | 3 | nothing | three shakes, the table cracks, every ball is thrown around |

Rules they share **(my calls)**:

- Shake the Head and Bear are **table moves**: they play by themselves and do not use up a shot. The other five are **shot moves**: one per shot.
- Choosing a move costs nothing until it is used, and choosing it again cancels it.
- The cue ball cannot be potted while a table move plays or while it is giant.
- Cow with nothing behind the first ball is an ordinary shot, and the aim line says so before you shoot.

### How an ultimate plays

About 3 seconds: the screen dims, the calligraphy name slams in, the table itself changes, balls fly with gold trails, rings open at the pockets they drop in. A tap skips the show, never the result.

**Dragon finish:** plays when you win a duel match, taking the balls that are left, and when you clear table 8. It is only a show and changes no score.

With reduced motion on: the name appears without the slam, there is no shake or trail, and the balls move exactly the same.

## Sound

The clips are in `wuxia-assets/sounds`. Every move has its own chant, cut from a different part of the video.

| Move | Clips in order |
|---|---|
| Flash Step | gong, name-flash, chant-flash, claw |
| Hit the Cow | gong, chant-cow, boom, moo |
| Scorpion | gong, whip, chant-scorpion |
| Shake the Head | gong, name-sway, chant-sway |
| Monkey | gong, monkey, chant-monkey |
| Prodigal Kick | gong, name-kick, chant-kick, boom |
| Bear | gong, name-bear, chant-bear, snap, boom |
| Coiling Dragon | gong, shout, chant-rival (else only heard in duels) |
| Dragon finish | shout, boom-tail |
| Rival walks on (duel) | chant-rival |
| Wuxia menu music | tune |

- Scorpion, Monkey and Cow have no spoken name: the video does not say them.
- The mixes run 3 to 6 seconds, so the end plays on while the balls roll. Skipping fades it out.
- They load when Wuxia is picked, not on the title screen, and get a `wuxia-` prefix because a `boom` already exists.
- They follow the existing mute and volume settings.

## Art

The two rounds already shown: poster, seven move panels, dragon finish, and the Bear and Kick table views. Source is `wuxia-assets/build.mjs`, the page is `wuxia-assets/wuxia-art.html`. The game uses the same flat inks as the other posters.

Bebas Neue has no Chinese letters, so the names use a small cut of Ma Shan Zheng (24 KB, open licence).

## Screens

1. **Title wall:** a fourth poster. The row shrinks to fit; it must not scroll sideways on a laptop or a phone.
2. **Which game:** Solo trial first and larger, Master duel beside it.
3. **Trial ladder:** eight tables with their shape, stars and a lock on those not reached.
4. **Duel setup:** rival level, then pick 3 moves.
5. **Dock under the table:** three Qi orbs and one tile per move you know, with name, cost and what it does. A tile you cannot afford is dimmed. On a phone the tile is the icon and cost; hold it to read the rest.
6. **Top bar:** trial shows balls left and shots left. Duel shows both ball counts, rounds won and the rival's Qi.
7. **End of a table:** stars, the move you just learned with its panel, then Next table, Again or Menu.

## How it fits the code

| File | Change |
|---|---|
| `src/game/wuxia.ts` (new) | moves, shapes, Qi and scoring rules as plain functions, so they can be tested without a screen |
| `src/game/wuxiaShow.ts` (new) | drawing the ultimates on the table canvas |
| `src/game/physics.ts` | a radius per ball, plus tilt, pass-through hit, path following and seeded shakes |
| `src/game/engine.ts` | playing a move, choosing a spot, pocket, line or tilt, and the rival's turn |
| `src/game/bot.ts` | the rival choosing moves |
| `src/store/gameStore.ts` | mode `wuxia`, its state, and one function that judges a settled shot, modelled on `resolveClassic` |
| `src/components/` | the poster, the setup tickets, `WuxiaDock`, the top bar and the end screens |

Details that matter:

- **Reuse:** Flash Step is the existing cue ball placement. Scorpion is the existing Magnetic Pocket pull. The rival's plain shots are `choosePot`.
- **Giant ball:** every ball shares one size today. Hits, cushions and drawing must read the ball's own radius. The other modes must play exactly as before.
- **36 balls:** more pairs to check per step, which has to hold 60 frames a second on a phone. The ball tray holds about 15, so in the trial it shows the last 15 potted.
- **Every place that checks the mode** (`classic`, `devil`, `chalked`) needs a decision for `wuxia`. Missing one is the likeliest bug.

### Reloading in the middle of a move

A reload must not undo or change a shot. The game already saves the shot and plays it again from the same table. A move adds what it needs to that saved shot:

| Move | Saved with the shot |
|---|---|
| Flash Step | nothing: the new cue ball position is saved like any placement, at the moment the Qi is spent |
| Scorpion | the pocket |
| Cow, Kick | the move name |
| Monkey | the drawn line, at most 48 points |
| Shake the Head | the steering so far, 5 samples a second; after a reload those replay and you steer on from there |
| Bear | the seed for its shakes |

Qi is taken in the same write that saves the shot. Trial stars are kept outside the current run, so starting another mode does not erase them. Older saves load with an empty ladder.

### The rival's moves

The rival tries each move it can pay for on a copy of the table and counts the balls it would pot. It uses the move if that beats its plain shot. Easy tries few options, Hard tries many. For Bear it tries other seeds than the real one, so it cannot know the result.

## Checking it

**Tests** (`npm test`):

- Qi: every 3 balls in the trial, every ball in the duel, the cap of 3, no Qi from a duel move or a trial scratch.
- Duel: scratch balls go to the other side, 8 wins the round, 2 rounds win the match.
- Trial: stars, unlocking, retry, last ball on the last shot wins.
- Each move does what its row says on a small set table, and gives the same result when replayed from a save.
- Each shape has no overlapping balls and none in a pocket.
- With normal-sized balls and no move, a fixed set of shots ends exactly as it does today.

**Balance** (`npm run balance -- trial` and `-- wuxia-duel`), first targets **(my call)**, at the "decent" aim of 0.6 degrees:

- Trial: about 70% of tries clear table 1, falling to about 25% on table 8.
- Duel: you win about 70% against Easy, 50% against Normal, 35% against Hard.
- No move is worth less than an ordinary shot, and none wins a table alone.

Measured: tables 1 to 8 are cleared 73, 88, 48, 82, 85, 95, 83 and 58% of the time (60 tries each). The duel is won 90% against Easy, 73% against Normal and 57% against Hard (60 matches each).

**By hand:** all seven moves with mouse and touch, skip, reload during each move, reduced motion, mute, phone and laptop sizes.

## Build order

Each step ends with something playable.

1. The poster, Solo trial with plain shots, eight shapes, stars and saving.
2. The dock, Qi, and Flash Step, Scorpion and Cow.
3. Shake the Head, Monkey, Kick and Bear.
4. The show: names, table art, trails, sounds, dragon.
5. Master duel and the rival's moves.
6. Balance, phone layout, How to play, README and credits.

## Before building

- 19 files have uncommitted work from before Wuxia, and most of them are ones this touches. Commit those first so the two can be told apart.
- The voices and music come from other people's videos. They will be credited in the README next to the existing sounds. Credit is not permission, so decide whether that is fine before a public release.
