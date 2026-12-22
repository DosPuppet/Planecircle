# PLAN-AB — the tavern rebuilt: a great hall, a hearth of flame, every shadow baked (2026-12-22)

## Context

After the shrine (PLAN-Z) and the neon city (PLAN-AA), the user asked for the same with the tavern, the arena every player starts with. Their earlier wishes for it (PLAN-W, W7b) still hold: a fireplace whose light casts shadows across the table, lights that cast shadows in general, shadows under the cards, objects at one scale, readable cards. So do those of the two other arenas: mist, light on objects, textures, always something moving, diverse details, nothing raised on the near side.

What the committed version showed, measured in the lab (a page that draws the scene alone, from a recorded game):
- **Empty:** seven props around a brown table; the fireplace, its main light, was never on screen, only its glow coming from the left.
- **Dear for what it showed:** six shadow maps for the fire and six for each of three flames; 311 draw calls, 280k triangles, 19 ms a frame in High on the laptop's AMD chip, the slowest of the three arenas.
- **Still,** but for the light that wavered.

## Design

- **A great hall seen as a doll's house.** The table is as large as a stage, the hall stands around it at one scale of its own, a step lower. The camera looks down and never moves: it shows a wedge on each side, wide at the far corners, and a strip beyond the far edge. The hearth fills the far left corner, turned towards us, the bar the far right one; before the fire a dragon no larger than a plough horse sleeps on its rug, an old mage smokes in an armchair; on the right a party of adventurers plays cards, a bard sings; at the far edge regulars lean on the table and watch the game, two long tables have supper behind them. Laid out in units of its own, scaled to the table, like the two others.
- **Every flame's shadows are baked** (`shadows.ts`). When the hall is built, what stands is flattened onto the table and onto the floor from each flame, several times from places next to each other, so a shadow softens as it lengthens. Two textures keep the result: what the table and the floor see of the hearth's three places, and the share of the candles' light left there. A frame costs one lookup whatever the number of flames, and the hearth's shadows still dance, because its three places brighten and dim in turn.
- **The hearth is a light of its own** in the shaders (`room.ts`), not one of three.js. **Its fire is a volume** (`fire.ts`): six tongues torn by a noise carried upwards, marched through in their own box, in front of the logs, the fire dogs and the cauldron.
- **Candles, lanterns, candelabra** are lamps of the shared field (28 of the 64, none a three.js light), each with a flame that wavers by itself.
- **The moon** comes through five tall windows glazed in lozenges, off screen: their light lies across the table, clouds pass in it. It is the scene's own light; its shadow map is drawn once.
- **The smoke is a volume** (`smoke.ts`), marched at half resolution: it takes the hearth's light where nothing hides it, the moon's through the panes, each candle's halo; it is thin over the cards.
- **Leather under the cards** (`mats.ts`, `ornament.ts`): one dye per player, a border tooled in gold (a plait of three strands, a knot in each corner, scrolls), saddle stitches, a great tree pressed in the middle; the gold is worn, stands in relief and catches every light. The leather itself stays dark and dull, so the cards stand out.
- **The folk** (`folk.ts`): 39 people, each built from how they look and what their hands do. They live in the vertex shader: they drink, talk, look around, strum, wipe a tankard, sway to the song.
- **What flies and drifts** (`wonders.ts`): a pixie on her rounds, whose light goes with her and who never passes before a card; a young mage's spell over the round table; the smoke of a pipe and of the dragon's nose; dust in the moonlight.
- **The hall takes the game** (`mood.ts`, through a new `react` of the dioramas): a good blow is cheered and the fire leaps, a great one makes the dragon open an eye, a spell bursts over the young mage's table in its own colors and stirs the candles. It has moments of its own too: a log settles, a draught lays the flames down.
- **Seasons** (`seasons.ts`), from the real date as the shrine: a fir tree with candles, holly and gifts; blossom; sunflowers and pennants; wheat, leaves and lit pumpkins.

| | High | Medium | Low |
|---|---|---|---|
| Pictures a second between moves | 60 | 30 | 20 |
| The fire's steps, its sparks | 34, 46 | 20, 26 | 14, 14 |
| Smoke, halos, bloom | 16 steps, shade where things meet | 8 steps | none |
| Shadows of the flames (texels a unit, places tried in the hearth) | 56, 48 | 40, 36 | 28, 18 |
| Shadows of the moon | yes | yes | no |

**Shared code:**
- **Every arena is a diorama now.** The props, their flames and the fireplace are gone from `scene.ts` (about 200 lines), from `arena.ts` and from the assets' manifest.
- **The image chain keeps its light in 32 bits a pixel** instead of 64 (`common/imaging.ts`, a packed float without alpha). On the AMD chip, which shares the computer's memory, the tavern's frame in High goes from 9.5 to 8.1 ms. The three arenas have it; the pictures differ by 0.2 to 0.4 level out of 255 on average.
- **The texture decoder** and its workers are released once an arena is loaded, instead of staying for the whole game.
- **The three arenas live in every quality** (the user, on trying Medium and Low: "the animations should be running even in low"). Low kept still since PLAN-X, to spare a modest device; it draws 20 pictures a second between moves now, with its share of what falls and shines (snow, petals, rain, sparks), and the city's wet floor follows the traffic there too. Medium draws the 30 it was meant to: its timer rang just after a refresh of the screen and lost the next one, which made 20. Still: with reduced motion, and in Low where the processor draws.
- **An arena's clock counts the time between two pictures,** and stops with them. Where the board rested, the clock ran on, and at the next move the whole arena jumped to where it would have been (after six seconds of rest, 14% of the shrine's picture changed at once, 11% of the city's, 2% of the tavern's). An arena that keeps still does not react to the game either.

## Tracking

| Lot | State | Commit |
|---|---|---|
| AB0 | Done: all of the above; new materials (oak planks, flagstones, masonry, leather), the seven models dropped; the arena's tests rewritten (18), the arenas' rates and their clock tested (4); documentation | (this commit) |

## Summary

Costs at 1920×1080, the same recorded board, the machine on mains power, before → after.

On the laptop's AMD Radeon 780M (headless Chrome on Windows, Direct3D 11):

| Quality | Graphics chip | Script | Draw calls | Triangles |
|---|---|---|---|---|
| High | 19.0 → 8.1 ms | 3.2 → 2.0 ms | 311 → 140 | 280k → 147k |
| Medium | 11.6 → 4.4 to 5.2 ms | 5.2 → 1.8 ms | | |
| Low | 9.7 → 4.2 ms | 6.0 → 1.8 ms | | |

On the RTX 4080 (through WSL): High 6.5 → 1.6 to 2.1 ms, script 3.1 → 1.4 to 1.7 ms. In Medium and Low the card lowers its clocks and the figures say little (3.5 and 2.7 ms measured, 5.3 and 4.2 before).

- **At rest:** the old tavern drew 20 pictures a second between moves in High and Medium, none in Low. It is now 60 in High, as in the two other arenas (about a quarter more work a second for the AMD chip), 30 in Medium (about a third less) and 20 in Low (8% of the AMD chip's time; the shrine 11%, the city 6%).
- **Loading:** 7.9 MB to download instead of 10.6; the hall is built in 0.8 to 0.9 s, behind the loading screen.
- **Endurance:** two rounds of the three qualities and of four window sizes, then two boards mounted and released: what the graphics card holds does not grow.
- **Bundle:** the lazy `tavern` chunk 113 KB, with a budget; `Board3D` 52 KB.
- **Cards:** shown at the brightness of their own art (mean luminance 0.26; it was 0.157, about two thirds of it). Their size: the hall asks for the room around the table that the shrine and the city do; a card keeps its size within 2 % on a large screen, a tablet or a phone, and yours are 9 % smaller on a 1536×864 screen.
- **Checks:** no broken or negative number in the picture or the smoke (24 moments); the same look on the AMD chip and on the RTX 4080; the real application in a duel, with four players and on a phone held sideways; the shrine and the neon city draw the same pictures as before.

The unit tests build the hall without a canvas on six screens (a laptop, a phone held both ways, two ultra-wide screens, a table for four) and check on its real triangles, from where the camera is, that nothing hides a card, that nothing rises on the near side, that no one stands in the table, that the lamps fit their arrays in every season; that the pixie never passes before a card, round after round; that the hall comes back to rest.

Fixed on the way:
- The dragon's rug was not drawn: its faces looked down, and only its shadow and its fringe showed. It is woven in the floor's shader now, and takes the fire's shadows.
- Normals of no length on the dragon's wings (a shader that normalizes one may spread black over the picture): found by the tests.
- On a 32:9 screen the candelabra's shadows were missing: the reach of what casts them was written by hand, it is now measured on the shapes.
- The moon lit the floor under the table.
- The bar's beam hid its bottles, the mage turned his back to us, the pixie crossed half the hall in a second.

Not done: see `docs/backlog.md` ("PLAN-AB: not done").
