# PLAN-AC — the effects of the 3D board reworked: cards that act, magic of matter and light (2026-12-29)

## Context

The three arenas had been rebuilt (PLAN-Z, PLAN-AA, PLAN-AB); what happened on their tables had not changed since PLAN-W. The user asked for all the effects of the 3D mode to be reviewed (cards entering the battlefield, spells…) so that they match an advanced 3D scene: pretty, impressive, giving the game some drive.

What the committed version showed, filmed in the application:
- **Cards without weight:** a permanent slid to its place on a spring; a fighter never moved towards what it struck; a dead creature vanished at once.
- **Magic hard to see:** a spell cast was two thin rings under the cards, a hit of 5 followed by a death a small glow and thirty dots; every color had the same shape.
- **Nothing between the places:** nothing flew from the stack to a target, from the lands to a spell, from a dying creature to its graveyard.
- **Not told at all:** exile, return to a hand, attackers declared, life lost, counterspells, transformations, Equipment, poison, the end of the game.

## Design

- **The cards act** (`fx/moves.ts`, pure). An act is a motion on top of a card's place, a function of the time since it began: a permanent leaves the stack, turns its face to the viewer and slams down with its weight (cost, strength, legend); an enchantment floats down, a planeswalker comes from above, a land is put down; an attacker rears up and stays a little raised; a fighter draws back, lunges at what it strikes and goes home; what is hit reels the way of the blow; a token takes shape; a card that transforms turns over in the air and shows its back.
- **Each color has its matter** (`fx/magic.ts`): white is beams, rays and feathers; blue is water, ripples and shards; black is smoke and shadow; red is fire, sparks and cracks that cool; green is vines, stems and leaves; colorless is lightning over lit cells. The same table gives a spell its circle, its flight, its blow and the mark it leaves, and a permanent its landing.
- **A spell is a story:** its circle writes itself on its caster's side, the lands it is paid with send it their mana, its magic gathers around it on the stack, flies to each target and strikes as the update shows. Without a target, it bursts where it is; countered, it breaks like glass.
- **A death burns** (`fx/burn.ts`): the card is held on the table while it burns from a point outwards, in the color of what killed it, then its last light goes to the graveyard, where it only shows then.
- **The picture takes the blow** (`fx/lens.ts`): a shake of the view, the same for the canvas and the DOM laid over it, and with the arenas' image a wave that bends it; the edges of the screen turn red or green when the viewer is struck or healed.
- **Sound, numbers and pictures together** (`board/beats.ts`, pure): a card is heard as it lands, a blow and its number come as the fighter strikes. The DOM board has no beats: nothing changes there.
- **Everything from fixed reserves:** 4,096 sprites, 32 marks on the table and 64 trails, one draw call and one shader each, moved in the vertex shader from the time since they were thrown; three lights, as before. Nothing is made and no shader is compiled during a game.

| | High | Medium | Low |
|---|---|---|---|
| Sprites thrown, of those asked for | all | 65% | 40% |
| Light of the effects | full | full | three quarters, sprites at half (no bloom to calm them) |
| The wave through the picture | yes | yes | none |

## Results

GPU time of a picture at 1920 × 1080, at rest, then under a storm of effects (a circle, a bolt, a blow, and a lunge or a death, every 0.35 s for 5 s):

| | At rest | Under the storm |
|---|---|---|
| Shrine, High, AMD Radeon 780M | 9.5 ms | 11.4 ms |
| Tavern, High, AMD Radeon 780M | 7.4 ms | 9.8 ms |
| Neon city, Low, AMD Radeon 780M | 3.9 ms | 4.2 ms |
| Shrine, High, RTX 4080 | 3.5 ms | 4.2 ms |
| Tavern, High, RTX 4080 | 2.1 ms | 3.5 ms |
| Neon city, High, RTX 4080 | 3.4 ms | 4.1 ms |

- The number of compiled shaders is the same before and after the storm, on both chips.
- Films in the application: `test-results/fx-before-*.jpg`, `test-results/fx-after-*.jpg` (outside Git).

## Found on the way

- **A clock that goes back to 0:** when nothing plays, the effects' clock starts again (after hours, a shader would lose its precision). Whatever keeps a time must be cleared then: a card due in its graveyard at 1.3 s was hidden for good, and marks already over kept the board drawing. `fx.test.ts` and `board3d-smoke` check it.
- **One size for every screen:** a card is 1.6 units wide on a computer and 0.6 on a phone in landscape, where effects told in the table's units covered the whole game. They have their own unit (`Stage.unit`).
- **More pictures, more light:** a sprite thrown at each picture adds up on a fast screen (a white blob at 160 pictures a second). What a moving thing sheds is counted by the second.

- **A clock left behind:** the effects' clock stands where the last picture left it, up to 50 ms ago at rest (20 pictures a second in Low), half a second on a still table. An effect asked for then played that much too early: a bolt was over a tenth of a second before its blow. Found by recording the sound of a real game next to its pictures; `scene.play` now counts the time since (`behind`).

## Sounds

The user then asked for the sounds to match. Until then they were read from the events apart from the pictures: one hit for every blow, one cue for every death, nothing for a bolt, a lunge, a card that burns.

- **One list for both** (`audio/fxSounds.ts`): each effect that plays has its sound, with its color, strength, length, moment and side. Those no effect shows (a shuffle, the end of the game) stay read from the events. The DOM board and reduced motion keep the sounds they had.
- **Matter** (`audio/matter.ts`, `audio/scenes.ts`): two seconds each of fire, water, shadow, light, leaves, electricity, rubble and glass, computed once behind the loading screen (some 200 ms in all, by slices), played at any pitch, length and place. 29 scenes, all in D like the rest of the game's sounds; no file added.
- **Rooms:** each arena answers in its own way (the tavern short and warm, the shrine long and clear, the neon city with echoes between its towers).
- **Balance:** measured, not heard: peak, loudness (A-weighted), length, side of each, rendered in a browser. One limiter for all the effects, recorded samples included.
- **In step:** in a real game in the tavern, each sound starts within 40 ms of its picture; starting one costs 0.1 to 1 ms.
- **Listening:** the ♪ panel has a section for them, with the color and the strength.

## Tracking

- [x] AC0: films of the effects as they were; what the engine tells and the table did not show
- [x] AC1: beats shared by sounds, numbers and pictures; events → effects (`fxmap.ts`)
- [x] AC2: the reserves (sprites, marks, trails), the burning of a face, the lens
- [x] AC3: the cards' acts, the stage and its scenes
- [x] AC4: films in the three arenas, at three players, on a phone's screen; both chips timed
- [x] AC5: tests, documents
- [x] AC6: the sounds of the effects, from the same list as the pictures; a real game recorded, each sound set against its picture
