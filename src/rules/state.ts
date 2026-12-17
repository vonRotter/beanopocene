// The whole game in one plain object: it is saved as JSON and loaded back as is.

import type { BuildingKind } from './buildings';
import type { ProjectKind } from './projects';
import type { TechId } from './techs';
import type { Tile } from './terrain';
import type { Unit, UnitKind } from './units';
import type { Victory, WonderKind } from './wonders';

/** What a city can build: a unit, a building, a wonder, or a planet project. */
export type BuildId = UnitKind | BuildingKind | WonderKind | ProjectKind;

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
}
