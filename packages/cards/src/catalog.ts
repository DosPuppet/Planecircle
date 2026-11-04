/**
 * Card catalog of the native client (Planecircle Native): what its deck builder reads, as plain JSON (no scripts, no
 * functions). Written by the native host (`catalog` request) and served by the game server (`GET /native/catalog.json`)
 * from this one function, so that a native player builds decks with the cards of the server they play on.
 */
import {
  type CardDef,
  type CardType,
  type Color,
  CREATURE_TYPES,
  colorIdentity,
  type Keyword,
  type MultiFaceLayout,
  manaValue,
  type NameCatalog,
  type PrepareFace,
} from "@mtgx/engine";
import { canBeCommander, isGameChanger, legalityIssue } from "./decklist";
import { DECKS, type DeckList } from "./decks";
import { CARDS, nameCatalog } from "./index";
import { SETS } from "./sets";
import { TOKEN_ARTS, type TokenArt } from "./tokenImages";

/** Version of the catalog's shape: advanced on any incompatible change. */
export const CATALOG_VERSION = 1;

/** One face of a multi-faced card (split, adventure, double-faced…). */
export interface CatalogFace {
  name: string;
  typeLine: string;
  manaCost: string;
  text: string;
  power?: number;
  toughness?: number;
  fr?: { name?: string; typeLine?: string; text?: string; image?: string };
  image?: string;
}

export interface CatalogCard {
  /** Definition id (`defId` of the views). */
  id: string;
  /** English name: the key of a deck line. */
  name: string;
  typeLine: string;
  /** Mana cost as text (`{2}{W}`). */
  manaCost: string;
  manaValue: number;
  colors: Color[];
  /** Color identity (Commander). */
  identity: Color[];
  supertypes: string[];
  types: CardType[];
  subtypes: string[];
  power?: number;
  toughness?: number;
  loyalty?: number;
  keywords: Keyword[];
  /** English Oracle text. */
  text: string;
  fr?: { name?: string; typeLine?: string; text?: string; image?: string };
  /** Scryfall image (`normal`) and art crop. */
  image?: string;
  artCrop?: string;
  layout?: MultiFaceLayout;
  faces?: CatalogFace[];
  prepareFace?: PrepareFace;
  /** Every ability is handled by the engine (otherwise "coming soon" in the deck builder). */
  implemented: boolean;
  set?: string;
  number?: string;
  /** Original printing of a card imported for a Commander deck. */
  origin?: string;
  rarity?: string;
  /** Legal in each format (Unlimited accepts every card of the catalog). */
  legal: { standard: boolean; commander: boolean };
  /** Can be a commander. */
  commander?: true;
  /** On the Game Changers list (Commander brackets). */
  gameChanger?: true;
  /** Number of other printings the deck builder can choose (`printings.json`). */
  printings?: number;
}

export interface CatalogSet {
  code: string;
  name: string;
  nameFr: string;
  /** Reprint set (Special Guests, bonus sheets): outside Standard, playable in Unlimited. */
  reprint?: true;
}

export interface Catalog {
  version: number;
  cards: CatalogCard[];
  /** Precon decks (welcome, meta, Commander…). */
  decks: DeckList[];
  sets: CatalogSet[];
  /** Nameable names ("choose a card name") and creature types. */
  names: NameCatalog;
  creatureTypes: readonly string[];
  /** Scryfall token images, most recent sets first (the engine's tokens have none: `tokenImage` matches them). */
  tokens: TokenArt[];
}

function face(d: CardDef): CatalogFace {
  return {
    name: d.name,
    typeLine: d.typeLine,
    manaCost: d.manaCostText,
    text: d.text,
    ...(d.power !== undefined ? { power: d.power } : {}),
    ...(d.toughness !== undefined ? { toughness: d.toughness } : {}),
    ...(d.fr ? { fr: d.fr } : {}),
    ...(d.image ? { image: d.image } : {}),
  };
}

function entry(c: CardDef): CatalogCard {
  return {
    id: c.id,
    name: c.name,
    typeLine: c.typeLine,
    manaCost: c.manaCostText,
    manaValue: manaValue(c.manaCost),
    colors: c.colors,
    identity: colorIdentity(c),
    supertypes: c.supertypes,
    types: c.types,
    subtypes: c.subtypes,
    ...(c.power !== undefined ? { power: c.power } : {}),
    ...(c.toughness !== undefined ? { toughness: c.toughness } : {}),
    ...(c.loyalty !== undefined ? { loyalty: c.loyalty } : {}),
    keywords: c.keywords,
    text: c.text,
    ...(c.fr ? { fr: c.fr } : {}),
    ...(c.image ? { image: c.image } : {}),
    ...(c.artCrop ? { artCrop: c.artCrop } : {}),
    ...(c.layout ? { layout: c.layout } : {}),
    ...(c.faceDefs?.length ? { faces: c.faceDefs.map(face) } : {}),
    ...(c.prepareFace ? { prepareFace: c.prepareFace } : {}),
    implemented: c.implemented,
    ...(c.set ? { set: c.set } : {}),
    ...(c.number ? { number: c.number } : {}),
    ...(c.origin ? { origin: c.origin } : {}),
    ...(c.rarity ? { rarity: c.rarity } : {}),
    legal: { standard: !legalityIssue(c, "standard"), commander: !legalityIssue(c, "commander") },
    ...(canBeCommander(c) ? { commander: true as const } : {}),
    ...(isGameChanger(c) ? { gameChanger: true as const } : {}),
    ...(c.printings?.length ? { printings: c.printings.length } : {}),
  };
}

/** The whole catalog (about 6 MB of JSON): built on demand, not at import. */
export function buildCatalog(): Catalog {
  return {
    version: CATALOG_VERSION,
    cards: Object.values(CARDS)
      .filter((c) => !c.meldResult)
      .map(entry),
    decks: DECKS,
    sets: SETS.map((s) => ({ code: s.code, name: s.name, nameFr: s.nameFr, ...(s.reprint ? { reprint: true as const } : {}) })),
    names: nameCatalog(),
    creatureTypes: CREATURE_TYPES,
    tokens: TOKEN_ARTS,
  };
}
