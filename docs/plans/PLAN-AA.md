# PLAN-AA — the neon city rebuilt: rooms, baked light, smog, wet glass (2026-12-22)

## Context

After the shrine (PLAN-Z), the user asked for "the same thing with neon city": richer to look at, and cheaper. Their earlier wishes for this arena (PLAN-Y, Y0 to Y5) still hold: always in movement, many lights that light what is around them, invented ads whose light moves with what they show, real and diverse windows, rain in a gusting wind, a realistic wet ground, the maglev painted and lighting the battlefield, searchlights on the buildings, nothing raised on the near side, readable cards. One is kept only in part: that lights in general cast shadows (Y2, Y3). Two lights and the train's windows do; the others no longer: the old city drew up to ten shadow maps again at every frame ("Real shadows from two lights" below).

What the committed version showed, measured in the lab (a page that draws the scene alone, from a recorded game):
- **Flat:** the battlefields two plain blue rectangles; windows painted on the walls, all alike from the table; the canyons ending in bare magenta or cyan roofs; the screens small and seen askew.
- **Its lights dear:** 37 lights of three.js, up to ten of them casting shadows, each costing on every pixel of every lit material.
- **Heavy for what it showed:** about 610 draw calls in High; 18 to 22 ms a frame on the laptop's AMD chip: no way to reach 60 frames a second there.
- **Two noises computed from a hash of floats** (the puddles, the beams): the kind that broke the shrine's old mist into blocks with some graphics drivers.

## Design

- **Units of its own** (as the shrine): laid out in the plan's units (one is about five meters) and scaled to the table; the same proportions on a phone and on a wide screen. The plan stays pure, tested on five table shapes.
- **Composed for the camera,** which looks down and never moves: on the left the avenue opens wide, crossed by the maglev and the flying cars, and ends on a wall of signs; at the far left corner the dragon's tower; at the far right one the tower of the great screens, turned to face us; on the right a rooftop bar below ours (a pool and its carp, a dance floor, umbrellas, garlands, people dancing). Beyond the far edge the towers stand across an avenue: only a few of their floors are on screen, the wet deck mirrors the rest, up to the clouds and an airship.
- **The walls are a shader** (`facades.ts`): 82 buildings in one mesh of under a thousand triangles. Behind each lit window, a room in its own perspective (ceiling lamp, furniture, blinds, someone passing, a television), computed for the pixel; the openings are set back, their light spills on the reveals, the wet glass mirrors the lights across the street.
- **The light that does not move is baked** (`glow.ts`): the signs, the roofs' lamps, the bar's and the streets' glow are gathered once in a coarse volume; a wall, a drop of rain, the smog read there in one lookup what reaches their place. One more sign costs nothing.
- **The light that moves is lamps** (`common/lamps.ts`, the shrine's): the screens (their ad's color), the cars that pass near our roof, the train's headlamp, the drones, the searchlights' feet, the dragon and the carp, the beacons, one of our signs; 33 in High on a laptop's table, none a three.js light. The lines of light around the table (`sheen.ts`), the searchlights and the drones' beams (`air.ts`) and the train's windows (`surface.ts`: each throws its patch across the deck, cut by its pillars and the rail's posts) are solved exactly.
- **Real shadows from two lights,** the ones the scene already had: the great screen at the far right corner, of its ad's color, and the pad's magenta sign, which hums and drops out. Both in High, the sign alone in Medium, none in Low.
- **The smog is a volume** (`smog.ts`): marched through at half resolution, thick on the streets, clear at our roof. It has no color of its own: at each step it takes the city's light there, so every sign and street has its halo; the searchlights cross it, the lamps glow in it.
- **A wet roof** (`deck.ts`): asphalt with worn markings, puddles that mirror sharply, the rest drawn out towards the viewer as wet ground does. **Black glass** under the cards (`panels.ts`): hexagons slightly out of line with each other, beads of rain, a line of light in the player's color; dark under the cards, so they stand out. One mirror, blurred by its own smaller copies, serves both.
- **Everything that flies follows a way** (`paths.ts`): six lanes of cars, the dragon's round, the carp's; bent in the vertex shader from a small table that the processor reads too, for the lamps that follow.
- **Neon drawn as tubes** (`tubes.ts`, `glyphs.ts`): each letter a few strokes, katakana included, so they show without a Japanese font. The ads (`ads.ts`): eight invented brands, each in a wide and a tall shape.
- **No noise from a hash of floats:** random values are read from a small texture by whole numbers (the dice), the noises from textures computed on the CPU.
- **The HUD over it** (`board3d.css`, the three arenas): the turn, the phases and the players' counters are lighter words on darker chips; a neon sign or a lit window behind them had made the small ones hard to read.

**Shared code:** what the two dioramas have in common moved out of the shrine to `board3d/common/` (units, geometry, tiled materials, noise, lamps, the image chain with a volume of air). The shrine draws the same picture as before (the old and the new version differ less than two shots of the same one), and nothing changes for the tavern. An option no diorama used any more (`liveShadows`, shadow maps drawn again every frame) is gone.

## Tracking

| Lot | State | Commit |
|---|---|---|
| AA0 | Done: all of the above; three materials the scene no longer uses dropped from the arena (its download goes from 8.2 to 4.7 MB); the city's unit tests rewritten (19); documentation | (this commit) |

## Summary

Costs at 1920×1080, the same recorded board, the machine on mains power, the two versions measured in turn, two rounds each, before → after.

On the laptop's AMD Radeon 780M (headless Chrome on Windows, Direct3D 11):

| Quality | Graphics chip | Script | Draw calls | Triangles |
|---|---|---|---|---|
| High | 17.8 to 21.6 → 7.4 ms | 7.7 to 10.3 → 2.6 to 2.9 ms | 606 → 143 | 130k → 202k |
| Medium | 12.4 to 12.6 → 3.8 to 5.4 ms | 5.3 to 5.5 → 1.9 to 3.2 ms | 440 → 143 | 83k → 178k |
| Low | 8.0 → 2.7 ms | 2.9 → 1.5 ms | 235 → 116 | 29k → 91k |

On the RTX 4080 (through WSL):

| Quality | Graphics card | Script |
|---|---|---|
| High | 4.0 to 4.5 → 1.5 to 1.6 ms | 5.6 to 5.7 → 1.5 to 1.7 ms |
| Medium | 2.0 to 3.1 → 1.0 to 1.9 ms (the card lowers its clocks: noisy) | 3.5 to 3.8 → 1.5 ms |

- **Loading:** the scene takes longer to build (0.7 s of script instead of 0.35) but is ready sooner in the lab (6.1 s instead of 7.1 to 8.7): fewer files, fewer shaders.
- **Endurance:** three rounds of the three qualities and of four window sizes, then two rounds of the three arenas mounted and released: the geometries and textures held by the graphics card do not grow; a released city leaves none of its own.
- **Bundle:** the lazy `neon` chunk 120 KB, the shrine's 102 KB, the 21 KB they share loaded with either. Both dioramas now have a budget (`tools/bundle-size.ts`).
- **Cards:** about a quarter brighter than in the old city (mean luminance 0.217 against 0.169; the tavern 0.157, the shrine 0.169), the same in the three qualities.
- **Checks:** 19 unit tests (below); no broken or negative number in the picture or the smog (45 moments, High and Medium); on the AMD chip the same look as on the RTX 4080, no blocks, no shader error; the material that reads the most textures, the deck's, reads 15 in High (many devices stop at 16).

The unit tests build the whole city without a canvas, on five table shapes (a laptop, a phone, an ultra-wide screen, 32:9, a phone held upright), and measure on its real triangles that nothing stands over the table or rises on the near side, that every flying car keeps a quarter of a unit (over a meter) from every wall and the dragon more than a third, that the lamps fit their arrays, that every letter of the signs has its strokes.

Fixed on the way:
- Cars entering buildings, two lanes crossing a pillar of the maglev, the dragon swimming through a sign and the rail: found by the tests once they measured the least distance to every triangle rather than a margin to boxes. The lanes, the dragon's round and the pillars were laid again.
- Cards almost twice as bright as before at first: the environment map lit them, not the scene's lights; lowered.
- A glow that burnt the lower part of the great ads (a screen's halo treated as a point), and the cars' halos hanging under them like balls: a wide source now glows evenly, a carrier's lamp hangs behind it along the viewer's sight.
- Negative light in the rain at the very end of a drop.
- The copies of the arena's textures (both dioramas) outlived their material until the page let go of the canvas.

The verification (`verify --set META --ui`): every step passed but two, which failed under its load and passed when run alone: a server test already known for it (`ai-seats`, a room closing after a concession) and `mobile-smoke`, a tap in the lobby that timed out while the 3D test held the processor. Run again on the last changes (the HUD's chips), `board3d-smoke` found a picture drawn too many in Low: it gave the table ten seconds to settle, and in software drawing the animation of the AI's first spell takes longer (a frame of this city takes 0.9 to 1.4 s there, four or five times the shrine's: its walls read a volume of light, which a processor does slowly and a graphics chip fast). The test now waits until the game waits for the player and nothing moves; it still demands no picture after that.

Not done: see `docs/backlog.md` ("PLAN-AA: not done").
