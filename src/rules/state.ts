// The whole game in one plain object: it is saved as JSON and loaded back as is.

import type { BuildingKind } from './buildings';
import type { ProjectKind } from './projects';
import type { TechId } from './techs';
import type { Tile } from './terrain';
import type { Unit, UnitKind } from './units';
import type { Victory, WonderKind } from './wonders';
import type { FolkId, WorldId } from './worlds';

/** What a city can build: a unit, a building, a wonder, or a planet project. */
export type BuildId = UnitKind | BuildingKind | WonderKind | ProjectKind | 'stalk';

/** How hard the rivals are (docs/design.md, "Help for new players"). */
export type Level = 'easy' | 'normal' | 'hard';

export interface Player {
  id: number;
  /** The people's name ("The Bean Folk"). */
  people: string;
  /** The leader's name (the Couch profile's name for the player). */
  leader: string;
  /** Colour on the board (hex). */
  color: number;
  human: boolean;
  /** Tiles this people has seen: 1 = seen. */
  seen: number[];
  /** Index into the city-name list. */
  nextName: number;
  /** Still in the game (has a city or a seeder). */
  alive: boolean;
  known: TechId[];
  /** The tech being researched, or null. */
  research: TechId | null;
  /** Ideas stored toward it. */
  ideas: number;
  /** A rival's stance toward you (rivals only; rivals keep the peace with each other). */
  dip?: Stance;
  /** Planet projects this people has finished (each once; see projects.ts). */
  projects: ProjectKind[];
}

/** What a rival thinks of you, and what it remembers. */
export interface Stance {
  war: boolean;
  /** Turn the war or the peace began. */
  since: number;
  /** -10 (furious) to +10 (best friends). */
  mood: number;
  /** A trade deal with you. */
  deal: boolean;
  /** Things it remembers (newest last), as string keys. */
  notes: { turn: number; key: string }[];
  /** Last turn it warned you about soldiers in its land. */
  warned: number;
  /** Last turn it offered or was asked for peace or a deal (it waits a while before the next). */
  asked: number;
  /** A Green Pact with you: neither builds new Factories. */
  pact: boolean;
  /** Asks it has made of you (ask → the turn), each at most once a game (asks.ts). */
  asks: Partial<Record<AskId, number>>;
  /** An ask waiting for your answer, or null. */
  open: AskCtx | null;
  /** A promise you made to one of its asks, checked every turn until it is kept or broken. */
  promise: AskPromise | null;
  /** It makes no threats before this turn (it got what it asked for). */
  calm: number;
  /** A threat it made (war may follow 8 to 20 turns later, if the reason still holds), or null. */
  threat: { turn: number; why: ThreatWhy } | null;
}

/** Why a rival threatens you: it is much stronger than your fighters near its border, it has no land left to settle,
 * you said no to one of its asks, or your beanstalk is in the clouds and its own is not. */
export type ThreatWhy = 'weak' | 'land' | 'no' | 'stalk';

/** A rival's ask (Lady Lima's first, then Old Fava's). */
export type AskId =
  | 'forest' | 'quiet' | 'library' | 'harvest' | 'teach'
  | 'tribute' | 'race' | 'border' | 'arms' | 'land' | 'return';

/** An ask as it was made: the city, the tech, or the amount it is about. */
export interface AskCtx {
  id: AskId;
  turn: number;
  city?: number;
  tech?: TechId;
  n?: number;
}

/** A promise: what it is about, until when, and a count taken when it was made (forests, Factories, cities). */
export interface AskPromise {
  id: AskId;
  until: number;
  n: number;
}

export interface City {
  id: number;
  owner: number;
  name: string;
  at: number;
  size: number;
  /** Food stored toward the next size. */
  food: number;
  /** Work stored toward what is being built. */
  work: number;
  build: BuildId | null;
  founded: number;
  capital: boolean;
  blds: BuildingKind[];
  /** Wonders finished here (they go with the city when it is taken). */
  wonders: WonderKind[];
  /** The people that founded it (a capital stays the capital of its founders' people, for conquest). */
  orig: number;
  /** Its Factory was retired: it stands quiet (no smoke, no extra work) and cannot start again. */
  retired: boolean;
}

export interface GameState {
  v: 7;
  /** The rivals' level: easy rivals are slower and never start a war; hard rivals get a head start and go faster. */
  level: Level;
  /** The kind of world, and the people you lead (worlds.ts). Not in older saves: the Garden, and the Bean Folk. */
  world?: WorldId;
  folk?: FolkId;
  /** Sprout's step-by-step help: the step shown now, or -1 when it is done or skipped (src/help.ts). */
  help: number;
  /** The planet's health, 100 (fresh) to 0 (see planet.ts). */
  health: number;
  /** The last health stage announced (0 to 3). */
  stage: number;
  /** The random generator's state (fights and the rivals' choices), saved with the game. */
  rng: number;
  seed: number;
  w: number;
  h: number;
  turn: number;
  tiles: Tile[];
  players: Player[];
  units: Unit[];
  cities: City[];
  nextId: number;
  /** Start tile of each people (by player id). */
  starts: number[];
  /** Set once someone has won (the game can go on after it). */
  over: { player: number; how: Victory } | null;
  /** Old places and great places (finds.ts). Not in saves from before they came. */
  finds?: import('./finds').Find[];
  sights?: import('./finds').Sight[];
  /** The Scattered Isles only (sea.ts): the places at sea, and the sea routes. Not in saves from before they came. */
  sea?: import('./sea').SeaPlace[];
  routes?: import('./sea').Route[];
  /** The Great Beanstalks (stalk.ts), at most one for each people. Not in saves from before they came. */
  stalks?: import('./stalk').Stalk[];
}
