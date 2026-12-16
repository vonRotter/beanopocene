// The whole game in one plain object: it is saved as JSON and loaded back as is.

import type { Tile } from './terrain';
import type { Unit, UnitKind } from './units';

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
  build: UnitKind | null;
  founded: number;
  capital: boolean;
}

export interface GameState {
  v: 1;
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
