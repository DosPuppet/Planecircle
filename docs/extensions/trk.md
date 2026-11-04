# Star Trek (TRK, 296 cards) ✅ 296 / 296

Mechanics and details of the lots.

Set requested by the user on 2026-11-04, once its spoilers were complete on Scryfall, with its reprint set Stardates
(SDS, `docs/extensions/reprints.md`). Released on 2026-11-13; Standard-legal (Wizards release notes). 311 cards on
Scryfall (main set 1 to 326, the variants beyond), of which 15 already in the app (basic lands, shock lands): 296 new
cards. The set follows the integration rules of CLAUDE.md (debt, R1, R7). Split: lot 0 (core and mechanics), then one
sublot and one commit per color for lot A, then the unique cards.

| Mechanic | Lot |
|---|---|
| Core: registry, data, tokens, mechanics (face a dilemma, beam me up, strange new worlds, federation, total power 8) | 0 |
| Cards doable with the engine, by color | A1 to A7 |
| Legendary and unique cards | C and following |

The scripts are in `packages/cards/src/trk/`: `white`, `blue`, `black`, `red`, `green`, `multi` and `artifacts`
(colorless and lands). The helpers and tokens are in `trk/common.ts` (on top of `eoe/common.ts`: Station, Spacecraft,
Planets). Rules tests: `packages/engine/test/trk.test.ts`; smoke test: `packages/ai/test/smoke/trk.test.ts`.

## Before the release

- **Legality:** Scryfall marks the new cards "not legal" in Standard until 2026-11-13, but "legal" in `future`: the
  import counts them legal (`standardLegality`, `tools/import-scryfall.ts`), and the weekly legality check doesn't take
  them for a rotation (`tools/check-legality.ts`).
- **French:** no French printing on Scryfall yet: names, texts and images in English. Reimport after the release
  (`npm run import-cards -- trk`, then `npm run import-printings`) and check the French names in the deck builder; the
  ability labels are already translated (`cards/locales/fr/trk.json`).

## Lot 0: core ✅ (rules 213)

- **Registry:** `TRK` after FIN (`setRegistry.ts`, `mainMax` 326), its data (`data/trk.json`), its scripts, its French
  catalog, its smoke test, its place in the nightly fuzz rotation (`ci.yml`); its tokens imported after the other sets
  (`tools/import-tokens.ts`). The token import now also looks elsewhere for a script's token whose name the Standard
  token sets have but not with its P/T and colors (Star Trek's 3/3 colorless Illusion displaced the blue Illusions of
  other cards).
- **Tokens (`trk/common.ts`):** Officer (1/1 red), Borg (1/1 colorless artifact creature), Romulan (2/2 black),
  Klingon Warrior (2/1 red, haste), Illusion (3/3 colorless artifact creature), Worm (2/2 red and green, can't block),
  Porthos, Murf, New Planet (Planet land, any color, created tapped), Neuroflux Heirloom (Equipment +1/+1, equip {2}).
- **Creature types:** the 37 Star Trek types join the official list (`CREATURE_TYPES`, `names.ts`): Borg, Vulcan,
  Klingon, Romulan, Ferengi, Officer, Android… (type-changing effects and changelings read them).
- **Face a dilemma** (release notes): a player faces a dilemma as they choose one or more modes for a spell or ability:
  a modal spell as it's cast (`isModalSpell`: "choose one / two / up to…", spree), a modal triggered ability as it's put
  on the stack (603.3c), one of the modal activated abilities that the scripts write one ability per mode
  (`ActivatedAbilityDef.modal`, `activated({ modal: true })`: Phoenix Down, Insidious Fungus, Umezawa's Jitte, Lost
  Jitte, Three Bowls of Porridge, Tea, Earl Grey, Hot). One dilemma whatever the number of modes; none for a copy (its
  modes are copied) nor without a mode chosen. It goes into the turn log and fires the action event `dilemma`
  (`faceDilemma`, `triggers.ts`): `when.faceDilemma`, `cond.facedDilemma`, `DILEMMAS_THIS_TURN`.
- **Beam me up:** read from the text ("Beam me up {cost}", `castOptionsOf`, `scryfall.ts`): the `flashback` cast option
  for that cost, with the extra cost "return a creature you control to its owner's hand" (`BEAM_ME_UP_RETURN`, chosen by
  the player); the card is exiled as it leaves the stack. "Can't be beamed up" is the restriction `cantBeBeamedUp`
  (Marooned).
- **Strange new worlds:** `STRANGE_NEW_WORLDS`, the number of differently named lands you control
  (`amount.distinctNames`).
- **Federation:** `FEDERATION`, the number of creature types among non-Borg creatures you control: the aggregate property
  `creatureType` (`amount.creatureTypesAmong`; a changeling has every type, and is therefore a Borg, not counted).
- **"Whenever you attack while creatures you control have total power 8 or greater":** `whenYouAttackWithPower8`,
  `when.attackWith(1)` with a trigger condition (the total read as the attackers are declared, release notes; the
  creatures that don't attack count).
- **Station:** a bare "Station" keyword (without its reminder text: H.M.S. Bounty, Romulan Bird-of-Prey, Borg Cube,
  U.S.S. Discovery) is read; the Spacecraft becomes a creature at its last threshold when it has a power and toughness.
- **"Can't attack alone"** (Pet Sehlat): `block.notAttackAlone` (`BlockRule.notAlone: "attack"`); the AI's declaration
  repair (`repairAttacks`) no longer sends alone a creature that can't attack alone (Toby's Beasts: an illegal random
  AI decision of the strict fuzz).
- **Fuzz:** a duel has 8,000 decisions per player (5,000 before): hundreds of Troubling Tribbles copying themselves at
  each upkeep reach the cap on objects, and the game, which isn't stuck, ends at about 12,700 decisions.
- **Tests:** 6 rules tests ("Star Trek: mechanics").

## Sublot A1: white cards ✅ (45 / 296)

- **Cards (42):** 70,000 Light-Years from Home, Andromedan Automatons, Antagonist Incorporator, Assembly Specialist, Brad
  Boimler, Eager Ensign, Captain Benjamin Sisko, Captain Jean-Luc Picard, Command Decision, Command Subadjunct, Conquest
  Mission, Deanna Troi, Psychic Counsel, DOT-7 Repair Squad, Emergency Medical Hologram, Excalbian Gamemaster, Federation
  Field Medic, Federation Resupply, Free Borg Revolutionaries, Ghost of Illyria, Hologram Janeway, Malfunctioning
  Holodeck, The Measure of a Man, Miles O'Brien, Transporter Ops, The Needs of the Many, Oberth-Class Starship, Pet
  Sehlat, Picard, Leading by Example, Primary Unimatrix Adjunct, Pure Energy, Rutherford, Upgraded Ensign, Saavik, Stoic
  Student, Set Phasers to . . ., Shields Up!, Shuttle Ace, Sulu, Space Swashbuckler, Tactical Officer, Test of
  Conviction, There's Coffee in that Nebula, Troubling Tribbles, Una Chin-Riley, Number One, U.S.S. Enterprise-A, Free
  Spirit, U.S.S. Excelsior, Cutting Edge, Vexing Drone.
- **Left for later:** Dr. Beverly Crusher (life gain triggers twice), Dr. McCoy, Surly Surgeon (a destruction replaced
  by removing +1/+1 counters and healing), Peace in Our Time ("that player can't attack this turn").
- **Tests:** 13 rules tests ("Star Trek: white").

## Sublot A2: blue cards ✅ (83 / 296)

- **Cards (38):** Anthropological Mission, The Caretaker, Cetacean Ops, Cloak and Phaser, Cloistered Telepath, Consider
  the Prime Directive, Data, New Life, Deep Space Scan, Emergency Holographic Crew, Energize, Enterprise NX-01,
  Federation Probe, Guidance Failure, Highly Illogical, Hoshi Sato, Exolinguist, Interstellar Effigy, Jett Reno, Problem
  Solver, Kobayashi Maru Scenario, Lieutenant Commander Data, Lt. Cmdr. Geordi La Forge, Make It So, Marooned, Melkotian
  Adjudicator, Mr. Spock, Science Officer, Nyota Uhura, Communications, Open Communications, Romulan Bird-of-Prey, Rules
  of Acquisition, Seven of Nine, Unassimilated, Starfleet Spanner Jockey, Subcommander T'Pol, Suurok-Class Science
  Vessel, Suus Mahna Practitioner, Test of Priorities, Those Old Scientists, V'Ger, the Intruder, Wesley Crusher,
  Starfleet Cadet, Zefram Cochrane, Warp Pioneer.
- **Helpers:** `chooseTwo` (`trk/common.ts`: the pairs of `oneOrMore`, Wesley Crusher).
- **Left for later:** Dominion Saboteur (a copy that enters with all the kinds of counters of its model), Ensign Pavel
  Chekov (a land card of each opponent's exiled cards, playable), Gwyndala, the Progeny (Equipment tokens that become
  copies), H.M.S. Bounty ("if you haven't begun an extra turn this game"), Scotty, Miracle Worker (granted beam me up),
  Vulcan Mind-Meld (cards exiled face down by each player, playable by whoever exiled them).
- **Tests:** 15 rules tests ("Star Trek: blue").

## Sublot A3: black cards ✅ (127 / 296)

- **Cards (44):** Armus, Skin of Evil, Assault Drone, Automated Warfare System, Bat'leth, Battle-Scarred Survivalist,
  Blastoneuron, Cha'DIch Investigator, Collation Trimatrix, Collective Drone, Commander Raffi Musiker, D'Ghor
  Bloodletter, Death Is Irrelevant, The Destruction of Praxis, De-evolve, Eject the Warp Core, Elim Garak, Simple Tailor,
  Fugitive Listener, Gabriel Lorca, Mirror Menace, General Chang, Cold Warrior, Georgiou, Terran Emperor, A Good Day to
  Die, Grand Nagus Zek, Gul Dukat, Colonial Prefect, He's Dead, Jim, Hive Mind Coprocessor, Impossible Choice, In the Pale
  Moonlight, Obsidian Order Operative, Organic Avulsion Unit, Overflow Submatrix, Pattern Buffer Preservation, Relentless
  Drednok, Resistance Is Futile, Rogue Artificial Intelligence, Salt Vampire, Sela, Tal Shiar Paradox, Storied Veteran,
  Stray from History, Tal Shiar Operative, Tell Me What You See, Tenacious Drone, Test of Loyalty, U.S.S. Reliant, From
  Hell's Heart, Vengeance Mission.
- **Assimilate** (`assimilate`, `trk/common.ts`): the card enters under your control with a +1/+1 counter, an artifact
  creature whose creature types are replaced by Borg (`MoveSpec.setSubtypes`: its other subtypes stay).
- **Fix:** "artifact creatures you control" is `ARTIFACT_CREATURE` (`types: ["Artifact"]` and `anyOf` Creature):
  `types` alone means one of the types, and the white Borg cards of lot A1 (Antagonist Incorporator, Command
  Subadjunct, Primary Unimatrix Adjunct) also affected the other creatures.
- **Left for later:** Kai Winn, Faithless Leader (an opponent activating an ability of a source with the chosen name),
  Khan, Vengeful Heart ("you may cast this card from exile").
- **Tests:** 13 rules tests ("Star Trek: black").

## Sublot A4: red cards ✅ (168 / 296)

- **Cards (41):** Academy Instructor, Beckett Mariner, Impetuous Ensign, Boarding Action, Cantankerous Captain, Captain
  James T. Kirk, Captain Michael Burnham, Captain's Tutelage, D-7 Battle Cruiser, Dahar Master, Dominion Infiltration,
  Encounter the Unknown, Erica Ortegas, Plucky Pilot, Exploratory Mission, Genesis Effect, Infinite Diversity,
  Khaaaaaaaaaaaannn!, Khan, Despot by Design, La'An Noonien-Singh, Security, Munitions Enthusiast, The Naked Time,
  Pah-Wraith, Perils of the Past, Planetary Bombardment, Planetary Patrol, Plasma Cascade, Quark, Humble Proprietor,
  Ravenous Cosmozoan, Reckless Impulse, Red Alert!, Sarcophagus, Ship of the Dead, Savvy Profiteer, Silicate Surveyor,
  Starfleet Security, Tal Shiar Analyst, Targ Wrangler, Tasha Yar, Out of Time, Test of Identity, Transporter
  Malfunction, Will Riker, First in the Field, Worf, Intelligence Contractor, The Wrath of Khan.
- **Forms:** Captain James T. Kirk's "choose one; with no cards in hand, one or more" (the combinations of `oneOrMore`
  allowed by `cond.handAtMost`); The Naked Time II (an emblem for the turn); Infinite Diversity (`fx.repeat` of
  `castCopiesFree`, X copies); counters "promotion" and "peace" named (`counterLabels.ts`).
- **Approximation:** The Wrath of Khan's chapter I takes control as it resolves (`docs/approximations.md`).
- **Left for later:** Brazen Bluff (an opponent may exile their spell), Lwaxana Troi (another creature's triggers twice
  while she stays tapped), Q, Stacking the Deck (a card in exile gains an ability that copies it).
- **Tests:** 12 rules tests ("Star Trek: red").

## Sublot A5: green cards ✅ (208 / 296)

- **Cards (40):** Adversary by Algorithm, Amok Time, Astute Terraformer, Branching Timeline, Captain Jonathan Archer,
  Captain Kathryn Janeway, Captain Pike, Fullness of Time, Cold-Blooded Crew, Common Goal, Culber and Stamets,
  Star-Crossed, Dathon and Picard at El-Adrel, David and Carol Marcus, Creators, Dominion Assault Force, Dominion
  Supervisor, Dr. Joseph M'Benga, Dr. Leonard "Bones" McCoy, Final Frontier, Genesis Device, Holo-Engineer, Hologram
  Stalker, I'm a Doctor, Not a . . ., Jadzia Dax, Living Legacy, Jake Sisko, War Correspondent, MACO Strike Team, Moopsy,
  Neelix, Moral Support, Photosynthetic Physician, Rok-Tahk, Budding Scientist, Saru, Unthreatened, Saurian Explorer,
  Species 8472, Stable Wormhole, Support Mission, Syndicate Liquidators, Temporal Conqueror, Test of Courage, U.S.S.
  Discovery, at Black Alert, U.S.S. Voyager, Lone Wanderer, Warp Speed, Xindi Surveyors.
- **Engine:** the differently named lands as a power and toughness defined by an ability (`aggregate:distinct:name`,
  `cdaValue`: Captain Pike, The Traveler); `legalActions` offers a land on top of the library that may be played
  (Captain Pike; Bolas's Citadel's lands were accepted but not offered: the AI never played them).
- **Approximation:** Species 8472's targeting restriction is hexproof from opposing artifacts (`docs/approximations.md`).
- **Bundle:** the application chunk's budget goes from 2,450 to 2,550 KB (2,453 KB with 208 Star Trek cards).
- **Left for later:** First Contact ("if this spell is the first spell you've cast this game"), Sylvia Tilly, Joy of
  Discovery ("you may pay {1} and exile a card from your graveyard").
- **Tests:** 12 rules tests ("Star Trek: green").

## Sublot A6: multicolored cards ✅ (236 / 296)

- **Cards (28):** Borg Cube, Cleveland Booker, Empath, Constable Odo, Dal R'El, Augment Orphan, Daniels, Temporal Agent,
  The Doctor, EMH, The Duras Sisters, D'Vana Tendi, Optimistic Ensign, Gowron, Eager for Battle, Gray and Adira, Forever
  Joined, Hemmer, Fixing What Is Broken, Hit It!, The Inner Light, Kirk, Commanding Officer, Live Long and Prosper,
  Locutus, the One Who Speaks, Lore, Positronic Provocateur, L'Rell, Fierce Visionary, Mirror Universe Intrusion, Phlox,
  Unorthodox Doctor, Sarek, Federation Ambassador, Seven of Nine, Spock, Always Your Friend, The Traveler, Vash,
  Freelance Archaeologist, Worf, Honor-Bound Warrior, Year of Hell, Zero, Incorporeal Sensate.
- **Borg Cube:** affinity for artifact creatures (`costReduction`), the creature it exiles is linked to it and
  assimilated the next time it enters or attacks.
- **Left for later:** All Good Things... (chapter IV: "if all cards exiled with this Saga share a card type"), The City
  on the Edge of Forever ("permanents can't phase in"), Dathon, His Heart Open ("choose a counter, put another of that
  kind"), Kira Nerys, Firebrand (creatures entering tapped and attacking while you attack), Nog, Ambitious Cadet (a
  creature that changes its types and gains abilities).
- **Tests:** 10 rules tests ("Star Trek: multicolored").

## Sublot A7: colorless cards and lands ✅ (273 / 296)

- **Artifacts (15):** Class-F Shuttlecraft, Combadge, Crystalline Entity, Cybernetic Specialist, Deep Space 9,
  Engineered Explosives, Isolinear Processor, Replicator, Sickbay, Tea, Earl Grey, Hot, Tricorder, Type-2 Phaser, U.S.S.
  Cerritos, Following Up, U.S.S. Enterprise-D, Galaxy-Class, Warp Core.
- **Lands (22):** the ten Planets (`planet`: tapped, 1 life, two colors: Andoria, Bajor, Cardassia Prime, Earth, Sector
  001, Ferenginar, Orion, Qo'noS, Risa, Romulus, Vulcan), the five outposts (`outpost`: tapped unless two other lands,
  a mode as they enter untapped: Federation Outpost, Ni'Var Science Academy, Q Continuum, Quark's Bar, The Unicomplex),
  the five anomalies (`anomaly`: sacrificed for an effect and a New Planet: Artificial, Gaseous, Spatial, Subspace and
  Temporal Anomaly), Unexplored Territory, Starfleet Academy.
- **Forms:** sunburst (Engineered Explosives) is `entersWith` with `amount.colorsSpent` charge counters; Tea, Earl Grey,
  Hot's modal ability is `modal: true` (a dilemma).
- **Approximation:** Combadge reads "another creature with a Communicator attached" as "another equipped creature".
- **Left for later:** The Holodeck (a permanent card from outside the game).
- **Tests:** 10 rules tests ("Star Trek: colorless cards and lands").

## Lot C1: unique cards ✅ (284 / 296, rules 214)

- **Cards (11):** All Good Things..., Brazen Bluff, Dathon, His Heart Open, Dr. Beverly Crusher, Ensign Pavel Chekov,
  Gwyndala, the Progeny, Kai Winn, Faithless Leader, Lwaxana Troi, Charming Guest, Nog, Ambitious Cadet, Sylvia Tilly,
  Joy of Discovery, Xenobotanist.
- **Engine:** an "activates an ability" trigger watches who activates it (`by`: you, an opponent or any player; its
  event player is the activating player: Kai Winn); `TriggerMod.on: "lifeGain"` (a trigger caused by your life gain
  triggers twice: Dr. Beverly Crusher); Lwaxana Troi grants her target "its triggered abilities trigger an additional
  time" (`triggerMod` with `sources: { self: true }`) for as long as she remains tapped (`modifyWhileTapped`).
- **Forms:** All Good Things...'s chapter IV compares, for each card type, the cards exiled with it and those of that
  type (`amountGreater`); Nog's two transformations are permanent modifications (subtypes, base P/T, abilities);
  Sylvia Tilly pays {1}, then exiles a card from her graveyard (asked only with a card there).
- **Fix:** the face-up pile of Riddles in the Dark (HOB) is revealed (game log; the hidden-information audit took its
  cards, named in the opponent's choice, for a leak).
- **Approximations:** Brazen Bluff (the spell exiled like a counterspell that exiles), Dathon's counter (one of each
  kind), `docs/approximations.md`.
- **Tests:** 9 rules tests ("Star Trek: unique cards").

## Lot C2: the last unique cards ✅ (296 / 296, rules 215)

- **Cards (12):** The City on the Edge of Forever, Dominion Saboteur, Dr. McCoy, Surly Surgeon, First Contact, H.M.S.
  Bounty, Unlikely Timeship, The Holodeck, Khan, Vengeful Heart, Kira Nerys, Firebrand, Peace in Our Time, Q, Stacking the
  Deck, Scotty, Miracle Worker, Vulcan Mind-Meld.
- **Engine:**
  - a destruction replacement (`eventReplacement` event `destroy`, `instead.removeCountersAndHeal`: Dr. McCoy, Surly
    Surgeon), applied by `destroy` (an effect or the state-based actions) before regeneration;
  - "instead it enters tapped and attacking" (`entersWith({ affects, attacking })`, `entersAttacking`: Kira Nerys);
  - "permanents can't phase in" (player static `noPhasingIn`, `affects: "each"`, read by `phaseIn`: the City's Human);
  - "enters as a copy … with additional counters equal to the same number and kinds of counters" (`chooseCopy` with
    `copyCounters`: Dominion Saboteur);
  - "you may cast this card from exile" (cast option `exile`: Khan, Vengeful Heart);
  - a granted flashback with costs of its own (`PlayFromZone.extra`, read by `additionalCostOf`: Scotty grants beam me
    up, whose creature returned can't be Scotty);
  - game-long tallies (`PlayerState.gameStats`: spells cast, extra turns begun; `amount.gameStat`: First Contact,
    H.M.S. Bounty).
- **Forms:** Peace in Our Time's "they can't attack this turn" is a player effect "only creatures that match nothing
  can attack"; Vulcan Mind-Meld's opponent exiles your card face down under their control (`MoveSpec.controller`: they
  look at it) and may play it (`grantPlay` for the other players).
- **Approximations** (`docs/approximations.md`): The Holodeck (not from outside the game), Q (an emblem linked to the
  exiled card, the card from your hand exiled on resolution), Vulcan Mind-Meld (multiplayer), Kira Nerys (the defender).
- **Tests:** 13 rules tests ("Star Trek: unique cards (engine)", "Star Trek: last unique cards").
