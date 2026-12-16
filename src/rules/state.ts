// The whole game in one plain object: it is saved as JSON and loaded back as is.

import type { BuildingKind } from './buildings';
import type { TechId } from './techs';
import type { Tile } from './terrain';
import type { Unit, UnitKind } from './units';

/** What a city can build: a unit or a building. */
export type BuildId = UnitKind | BuildingKind;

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
}

export interface GameState {
  v: 2;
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
}
