# PLAN-Z — the shrine rebuilt: volume, mist, light (2026-12-21)

## Context

The user asked to rework the shrine arena (PLAN-X) into "something more impressive": a real boost in the 3D representation, the mist, the light on objects and the textures, with what three.js can do. A laptop RTX 4080 was available for the tests; the blocky mist the user knew shows mostly on their AMD chipset.

What the committed version showed, measured in the lab (a page that draws the scene alone, from a recorded game):
- **Flat:** the lanterns lit nothing around them (two real lights, the rest sprites and decals on the deck); no shade where things meet; the mats one plain rectangle each.
- **The mist:** flat sheets, their noise a hash of floats computed in the shader. With some drivers neighboring cells no longer agree on their shared corners, and the noise breaks into rectangles: plain on the RTX 4080 through WSL's driver. The user sees them with the AMD chipset; they did not show there in a headless Chrome on Windows (Direct3D 11), so the exact condition on that chipset is not known.
- **The landmarks badly seen:** the torii edge-on beside the stage, the hall out of the picture, the pagoda from above.
- **Heavy for what it showed:** 659 draw calls and 1.76 million triangles in High; built twice at each load.

## Design

- **Units of its own:** the scenery is laid out in diorama units and scaled to the table (`plan.unit`): the same proportions on a phone and on a wide screen. The plan stays pure and tested on three table shapes.
- **Composed for the camera:** the great torii in the far left corner, turned to face us, the fire basket before it; the pagoda's lit stories in the far right one, its island and bridge; a headland with a garden pine on the left; islets with stone lanterns on the far bay. The hall is gone (never on screen).
- **Every lantern a light** (`lamps.ts`): 64 lamps at most in two uniform arrays, no three.js light for them (one more scene light costs on every pixel). The ground is cut into cells; a small texture, written again each frame, lists for each cell the lamps that matter to solid things, to the water, to the mist. A pixel reads a few lamps instead of sixty.
- **One patch for the materials** (`surface.ts`): the lamps' light, the moon through the clouds and the boughs, snow on what faces the sky (its edge broken, sparkling), stones wet above the water, leaves in the wind and the light through them.
- **The mist is a volume** (`haze.ts`): a bank on the bay, thick at the water, spilling over the stage's edge as a thin veil; marched through at half resolution with the scene's depth, so it stops at what stands in it. It takes the moonlight that the clouds, the boughs and (High) the shadow maps let through, and glows around each lamp (solved exactly: no steps). Every noise is a texture computed on the CPU from integers (`noise.ts`): no driver's rounding in it.
- **The image** (`haze.ts`): shade where things meet (High), a wide bloom, the tone mapping, the grade and the vignette in one last pass, in place of the plain post-processing.
- **The water a dark mirror** (`water.ts`): each lamp's light drawn out on it, the moon's path, rings around the posts, and by the season ice, petals or leaves gathered along the shores.
- **Painted things in one mesh** (`kit.ts`, `Joinery`): color, gloss, metal and glow at each vertex, one material.
- **The mats:** Ryūkyū tatami laid as a checkerboard by their grain, an indigo brocade around them, black lacquer boards under the piles.
- **The user's rules of PLAN-X kept:** walking yokai never on the mats, flying ones rarely over the cards, a light veil, readable cards, nothing raised on the near side, a moving light, the season of the real date.

Shared code, the tavern and the neon city unchanged on screen: a diorama gets the mats' and piles' places (`layout(places)`), may draw its own mats (`ownMats`), light the cards (`dressCard`) and bring its own post-processing (`post`). Its room is set before it is built, so it is built once at load.

## Tracking

| Lot | State | Commit |
|---|---|---|
| Z0 | Done: all of the above; assets the scene no longer uses dropped (4 materials, 7 models: the shrine's download goes from 18 to 9 MB); the shrine's unit tests rewritten (23); documentation | (this commit) |

## Summary

Costs measured on the RTX 4080 (through WSL) at 1920×1080, winter, the same recorded board, before → after:

| Quality | Graphics card | Script | Draw calls | Triangles |
|---|---|---|---|---|
| High | 7.4 → 1.9 ms | 6.9 → 2.5 ms | 659 → 224 | 1,756k → 855k |
| Medium | 3.7 → 1.1 ms | 4.8 → 1.6 ms | 393 → 172 | → 423k |
| Low | not comparable (the card lowers its clocks) | 3.4 → 1.9 ms | 376 → 160 | → 412k |

On the laptop's AMD Radeon 780M (headless Chrome on Windows, Direct3D 11), same size and board, the two versions measured in turn, two rounds each, before → after:

| Quality | Graphics chip | Script |
|---|---|---|
| High | 13.6 to 13.8 → 10.8 to 10.9 ms | 7.2 to 8.2 → 3.3 to 3.4 ms |
| Medium | 5.6 to 6.4 → 5.6 to 5.8 ms | 2.8 to 5.5 → 1.8 to 1.9 ms |
| Low | 4.1 → 4.5 ms | 3.2 → 1.8 ms |

The gain is much smaller there than on the RTX 4080, and Low costs a little more on the chip. Its speed varies with the machine's state: an earlier session gave 14.1 ms for the new High. The mist is smooth in High and Medium, 15 minutes into the scene too (High); the shaders compile in 7.8 s (9.4 before, Medium).

- **Loading:** the scene built once instead of twice; in the development application, ready 14 s after a game's start instead of 24 (both under the load of another test).
- **Endurance:** two rounds of the three qualities, two of window sizes, then the three arenas in turn: the geometries and textures held by the graphics card do not grow.
- **Bundle:** the lazy `shrine` chunk 89 KB (33 KB compressed; 64 KB before), `Board3D` 56 KB, `three` 747 KB.
- **Cards:** compared with the committed version in four seasons and the three qualities: their bright levels are the same (95th percentile 188 to 199 before, 196 to 198 after, out of 255), their blacks deeper (the old veil lifted them).
- **Checks:** the plan, the lamps' lists against a brute-force count, the noises (no jump, no seam), the normals (23 tests); no pixel out of range in the image or the mist (eight moments, four seasons, three screen shapes); the tavern within 2 levels of the committed version and the neon city identical to the pixel.

Fixed on the way:
- A black patch spreading through the bloom: a lamp without a glow divided zero by zero in the mist; such lamps are in none of the mist's lists, and the bright pass clamps what it reads.
- A faint weave of dots in the mist: the order of the marching's starts did not cancel in the four taps of the smoothing; each row's and column's parity now holds the same sum.
- The pagoda's base over the water on a phone and on an ultra-wide screen (found by the new tests).

Not done: see `docs/backlog.md` ("PLAN-Z: not done").
