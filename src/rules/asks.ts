// The rivals' asks (docs/design.md, "Asks"): now and then a leader asks you for something, once a game for each ask
// and only when it makes sense. You answer yes or no, and each answer has a plain consequence: a gift, a promise to
// keep, a trade, or a threat. Lady Lima asks for care and for trade; she can turn cold, but never goes to war over an
// ask. Old Fava asks for work, land, and races; saying no to him can lead to a threat, and a threat to a war.
// ai.ts calls makeAsk and checkPromise each turn; the game (and tests) call answerAsk.

import { landOwners } from './borders';
import { sendHome } from './combat';
import { addMood, remember, stance } from './diplomacy';
import { tileDist } from './hex';
import type { AskCtx, AskId, AskPromise, City, GameState, Stance, ThreatWhy } from './state';
import { available, TECHS, type TechId } from './techs';
import { UNITS } from './units';

/** What a rival makes of you this turn (ai.ts works it out). */
export interface Sense {
  /** Its fighters' strength (attack and defence of each). */
  army: number;
  /** Your strength near its border (2 for each of your cities there, and your fighters around them), or null when
   * none of your cities is near it. */
  guard: number | null;
  /** It wants more cities and knows no place left to settle. */
  hungry: boolean;
  /** Your beanstalk is in the clouds and higher than its own (Old Fava minds). */
  stalk?: boolean | undefined;
}

/** The first turn a rival asks anything, and the turns between two asks of the same rival. */
export const ASK_START = 20;
export const ASK_GAP = 15;
/** Lady Lima's mood never falls below this because of an ask: she turns cold, never angry enough for war. */
export const LIMA_COLDEST = -4;

/** The amounts the asks are about: ideas or work given, food or work asked for. */
export const ASK_N: Partial<Record<AskId, number>> = { forest: 25, quiet: 30, library: 30, harvest: 15, teach: 15, tribute: 20, race: 30, arms: 30 };

/** How a promise ended: kept (or a race won), broken (or lost), or void (nobody won). */
export type Ending = 'kept' | 'broken' | 'void';

interface AskDef {
  /** The rival that asks it (1: Lady Lima, 2: Old Fava). */
  who: number;
  /** When the ask makes sense: what it is about (a city, a tech, an amount), or null. */
  when(s: GameState, r: number, k: Sense): Omit<AskCtx, 'id' | 'turn'> | null;
  yes(s: GameState, r: number, a: AskCtx): void;
  no(s: GameState, r: number, a: AskCtx): void;
  /** For a promise: how it ended, or null while it still runs (checked every turn). */
  check?(s: GameState, r: number, p: AskPromise): Ending | null;
  /** What happens when a promise ends. */
  end?(s: GameState, r: number, p: AskPromise, how: Ending): void;
}

// ---------------------------------------------------------------- small helpers

const mine = (s: GameState, owner: number): City[] => s.cities.filter((c) => c.owner === owner);
const knows = (s: GameState, p: number, tech: TechId): boolean => s.players[p].known.includes(tech);
const capitalOf = (s: GameState, owner: number): City | undefined => mine(s, owner).find((c) => c.capital && c.orig === owner) ?? mine(s, owner)[0];
export const cityById = (s: GameState, id: number | undefined): City | undefined => s.cities.find((c) => c.id === id);

/** Forest tiles in a people's land. */
export function forests(s: GameState, owner: number): number {
  const land = landOwners(s);
  let n = 0;
  for (let i = 0; i < s.tiles.length; i++) if (land[i] === owner && s.tiles[i].t === 'forest') n++;
  return n;
}

/** A people's cities with a Factory. */
export const factories = (s: GameState, owner: number): number => mine(s, owner).filter((c) => c.blds.includes('factory')).length;

/** Your cities within `d` tiles of one of a rival's cities. */
const citiesNear = (s: GameState, r: number, d: number): City[] =>
  mine(s, 0).filter((c) => mine(s, r).some((o) => tileDist(o.at, c.at, s.w) <= d));

/** Mood from an ask: Lady Lima turns cold, but never below LIMA_COLDEST. */
function moodBy(s: GameState, r: number, n: number): void {
  const d = stance(s, r);
  if (r === 1 && n < 0) d.mood = Math.min(d.mood, Math.max(LIMA_COLDEST, d.mood + n));
  else addMood(s, r, n);
}

/** Would saying no to this rival bring a threat? Never on Easy, nor under a Green Pact. */
export const threatens = (s: GameState, r: number): boolean => s.level !== 'easy' && !stance(s, r).pact;

/** The rival threatens you: a war may follow 8 to 20 turns later (ai.ts). */
export function threaten(s: GameState, r: number, why: ThreatWhy): boolean {
  if (!threatens(s, r)) return false;
  stance(s, r).threat = { turn: s.turn, why };
  remember(s, r, why === 'weak' ? 'threat' : why === 'land' ? 'threatLand' : 'threatNo');
  return true;
}

/** A city changes hands in peace: your beans in it walk home. */
function handOver(s: GameState, c: City, to: number): void {
  c.owner = to;
  c.build = null;
  for (const u of s.units.filter((x) => x.at === c.at && x.owner !== to)) sendHome(s, u, c.id);
}

/** Learns a tech (it stops researching it if it was). */
function learn(s: GameState, p: number, tech: TechId): void {
  const pl = s.players[p];
  if (pl.known.includes(tech)) return;
  pl.known.push(tech);
  if (pl.research === tech) pl.research = null;
}

const giveWork = (c: City | undefined, n: number): void => {
  if (c) c.work += n;
};
const takeWork = (c: City | undefined, n: number): number => {
  if (!c) return 0;
  const k = Math.min(c.work, n);
  c.work -= k;
  return k;
};

/** The cheapest tech you know that the rival could learn next, among those `ok` allows. */
function techToShare(s: GameState, r: number, ok: (t: TechId) => boolean): TechId | null {
  return available(s.players[r].known).filter((t) => knows(s, 0, t) && ok(t)).sort((a, b) => TECHS[a].cost - TECHS[b].cost)[0] ?? null;
}

/** A tech that opens a fighter. */
const warTech = (t: TechId): boolean => !!TECHS[t].units?.some((u) => !UNITS[u].civil);

/** Who holds the Great Pod, or -1. */
const podOwner = (s: GameState): number => s.cities.find((c) => c.wonders.includes('pod'))?.owner ?? -1;

// ---------------------------------------------------------------- the asks

export const ASKS: Record<AskId, AskDef> = {
  // ------------------------------------------------ Lady Lima: care, books, and trade
  /** Plant a forest in your land within 25 turns: she sends 25 ideas. */
  forest: {
    who: 1,
    when: (s, r) => (s.health < 97 && knows(s, 0, 'farming') && stance(s, r).mood >= 0 ? {} : null),
    yes: (s, r) => {
      stance(s, r).promise = { id: 'forest', until: s.turn + 25, n: forests(s, 0) };
      moodBy(s, r, 1);
    },
    no: (s, r) => moodBy(s, r, -1),
    check: (s, _r, p) => (forests(s, 0) > p.n ? 'kept' : s.turn >= p.until ? 'broken' : null),
    end: (s, r, _p, how) => {
      if (how === 'kept') {
        moodBy(s, r, 2);
        s.players[0].ideas += ASK_N.forest!;
      } else moodBy(s, r, -1);
    },
  },
  /** No new Factory for 20 turns: she sends 30 work to your capital. */
  quiet: {
    who: 1,
    when: (s, r) => {
      const d = stance(s, r);
      return knows(s, 0, 'factories') && !d.pact && d.mood >= -2 && factories(s, 0) < mine(s, 0).length ? {} : null;
    },
    yes: (s, r) => {
      stance(s, r).promise = { id: 'quiet', until: s.turn + 20, n: factories(s, 0) };
      moodBy(s, r, 1);
    },
    no: (s, r) => moodBy(s, r, -1),
    check: (s, _r, p) => (factories(s, 0) > p.n ? 'broken' : s.turn >= p.until ? 'kept' : null),
    end: (s, r, _p, how) => {
      if (how === 'kept') {
        moodBy(s, r, 2);
        giveWork(capitalOf(s, 0), ASK_N.quiet!);
      } else {
        // she turns cold: no more trade for now
        moodBy(s, r, -3);
        stance(s, r).deal = false;
      }
    },
  },
  /** Your Leaf Libraries share their books: 30 ideas for you, and for her. */
  library: {
    who: 1,
    when: (s, r) => {
      const has = (p: number) => mine(s, p).some((c) => c.blds.includes('library'));
      return knows(s, r, 'letters') && has(0) && has(r) && stance(s, r).mood >= 1 ? {} : null;
    },
    yes: (s, r) => {
      s.players[0].ideas += ASK_N.library!;
      s.players[r].ideas += ASK_N.library!;
      moodBy(s, r, 1);
    },
    no: (s, r) => moodBy(s, r, -1),
  },
  /** In the dry years: your city with the most food sends her 15. */
  harvest: {
    who: 1,
    when: (s, r) => {
      if (s.health >= 70 || stance(s, r).mood < -2) return null;
      const c = mine(s, 0).filter((x) => x.food >= ASK_N.harvest!).sort((a, b) => b.food - a.food)[0];
      return c ? { city: c.id } : null;
    },
    yes: (s, r, a) => {
      const c = cityById(s, a.city);
      if (c?.owner !== 0) return;
      const n = Math.min(c.food, ASK_N.harvest!);
      c.food -= n;
      const home = capitalOf(s, r);
      if (home) home.food += n;
      moodBy(s, r, 2);
    },
    no: (s, r) => moodBy(s, r, -1),
  },
  /** Teach her a tech you know: she sends 15 ideas back. */
  teach: {
    who: 1,
    when: (s, r) => {
      if (s.turn < 25 || stance(s, r).mood < 0) return null;
      const tech = techToShare(s, r, () => true);
      return tech ? { tech } : null;
    },
    yes: (s, r, a) => {
      if (a.tech) learn(s, r, a.tech);
      s.players[0].ideas += ASK_N.teach!;
      moodBy(s, r, 2);
    },
    no: (s, r) => moodBy(s, r, -1),
  },

  // ------------------------------------------------ Old Fava: work, land, and races
  /** 20 work from your city with the most: he leaves you in peace for 30 turns. Saying no is a threat. */
  tribute: {
    who: 2,
    when: (s, r, k) => {
      const d = stance(s, r);
      if (s.turn < 30 || s.turn < d.calm || k.guard === null || k.army < k.guard || d.mood < -3 || d.mood > 3) return null;
      const c = mine(s, 0).filter((x) => x.work >= ASK_N.tribute!).sort((a, b) => b.work - a.work)[0];
      return c ? { city: c.id } : null;
    },
    yes: (s, r, a) => {
      const c = cityById(s, a.city);
      giveWork(capitalOf(s, r), takeWork(c?.owner === 0 ? c : undefined, ASK_N.tribute!));
      const d = stance(s, r);
      d.calm = s.turn + 30;
      d.threat = null;
      moodBy(s, r, 2);
    },
    no: (s, r) => {
      moodBy(s, r, -2);
      threaten(s, r, 'no');
    },
  },
  /** A race to the Great Pod: the loser gives the winner 30 work. */
  race: {
    who: 2,
    when: (s, r) => (knows(s, 0, 'bronze') && knows(s, r, 'bronze') && podOwner(s) < 0 ? {} : null),
    yes: (s, r) => {
      stance(s, r).promise = { id: 'race', until: s.turn + 80, n: ASK_N.race! };
      moodBy(s, r, 1);
    },
    no: (s, r) => moodBy(s, r, -1),
    check: (s, r, p) => {
      const o = podOwner(s);
      return o === 0 ? 'kept' : o === r ? 'broken' : o >= 0 || s.turn >= p.until ? 'void' : null;
    },
    end: (s, r, p, how) => {
      if (how === 'kept') {
        giveWork(s.cities.find((c) => c.owner === 0 && c.wonders.includes('pod')) ?? capitalOf(s, 0), p.n);
        moodBy(s, r, 2);
      } else if (how === 'broken') {
        giveWork(capitalOf(s, r), takeWork(capitalOf(s, 0), p.n));
        moodBy(s, r, 1);
      }
    },
  },
  /** Your Seeder walks near his cities: found no city within 5 tiles of his for 30 turns. */
  border: {
    who: 2,
    when: (s, r) => {
      const near = s.units.filter((u) => u.owner === 0 && u.kind === 'seeder')
        .map((u) => mine(s, r).find((c) => tileDist(c.at, u.at, s.w) <= 4)).find((c) => c);
      return near ? { city: near.id } : null;
    },
    yes: (s, r) => {
      stance(s, r).promise = { id: 'border', until: s.turn + 30, n: citiesNear(s, r, 5).length };
      moodBy(s, r, 1);
    },
    no: (s, r) => moodBy(s, r, -2),
    check: (s, r, p) => (citiesNear(s, r, 5).length > p.n ? 'broken' : s.turn >= p.until ? 'kept' : null),
    end: (s, r, _p, how) => {
      if (how === 'kept') moodBy(s, r, 2);
      else {
        moodBy(s, r, -3);
        threaten(s, r, 'no');
      }
    },
  },
  /** Teach him a tech that makes fighters: he pays 30 work. */
  arms: {
    who: 2,
    when: (s, r) => {
      if (s.turn < 30) return null;
      const tech = techToShare(s, r, warTech);
      return tech ? { tech } : null;
    },
    yes: (s, r, a) => {
      if (a.tech) learn(s, r, a.tech);
      giveWork(capitalOf(s, 0), ASK_N.arms!);
      moodBy(s, r, 2);
    },
    no: (s, r) => moodBy(s, r, -1),
  },
  /** He has no land left to settle: give him a small city of yours near him. Saying no is a threat. */
  land: {
    who: 2,
    when: (s, r, k) => {
      if (!k.hungry || s.turn < 40) return null;
      const c = citiesNear(s, r, 6).filter((x) => x.orig === 0 && !x.capital && x.size <= 4 && !x.wonders.length)
        .sort((a, b) => a.size - b.size || a.id - b.id)[0];
      return c ? { city: c.id } : null;
    },
    yes: (s, r, a) => {
      const c = cityById(s, a.city);
      if (c?.owner === 0 && mine(s, 0).length > 1) handOver(s, c, r);
      const d = stance(s, r);
      d.calm = s.turn + 50;
      d.threat = null;
      moodBy(s, r, 4);
    },
    no: (s, r) => {
      moodBy(s, r, -2);
      threaten(s, r, 'land');
    },
  },
  /** You hold a city his people founded: give it back. Saying no is a threat. */
  return: {
    who: 2,
    when: (s, r) => {
      const d = stance(s, r);
      if (s.turn - d.since < 5 || mine(s, 0).length < 2) return null;
      const c = mine(s, 0).find((x) => x.orig === r);
      return c ? { city: c.id } : null;
    },
    yes: (s, r, a) => {
      const c = cityById(s, a.city);
      if (c?.owner === 0 && mine(s, 0).length > 1) handOver(s, c, r);
      const d = stance(s, r);
      d.calm = s.turn + 50;
      d.threat = null;
      moodBy(s, r, 4);
    },
    no: (s, r) => {
      moodBy(s, r, -2);
      threaten(s, r, 'no');
    },
  },
};

export const ASK_IDS = Object.keys(ASKS) as AskId[];

// ---------------------------------------------------------------- asking, answering, promises

/** Can this rival ask anything now? At peace, met, nothing open or promised, and some turns after its last ask. */
export function mayAsk(s: GameState, r: number): boolean {
  const d: Stance = stance(s, r);
  if (d.war || d.open || d.promise || s.turn < ASK_START || !s.players[0].alive) return false;
  const last = Math.max(-99, ...Object.values(d.asks).map((t) => t ?? -99));
  return s.turn - last >= ASK_GAP;
}

/** The rival asks the first of its asks that makes sense now (each once a game). Returns it, or null. */
export function makeAsk(s: GameState, r: number, k: Sense): AskCtx | null {
  if (!mayAsk(s, r)) return null;
  const d = stance(s, r);
  for (const id of ASK_IDS) {
    if (ASKS[id].who !== r || d.asks[id] !== undefined) continue;
    const ctx = ASKS[id].when(s, r, k);
    if (!ctx) continue;
    const a: AskCtx = { id, turn: s.turn, n: ASK_N[id], ...ctx };
    d.asks[id] = s.turn;
    d.open = a;
    return a;
  }
  return null;
}

/** You answer the rival's open ask. Returns what was asked (with `threat` when the answer brought a threat), or null
 * when nothing was open. */
export function answerAsk(s: GameState, r: number, yes: boolean): (AskCtx & { threat: boolean }) | null {
  const d = stance(s, r);
  const a = d.open;
  if (!a) return null;
  d.open = null;
  const before = d.threat;
  if (yes) ASKS[a.id].yes(s, r, a);
  else ASKS[a.id].no(s, r, a);
  remember(s, r, yes ? 'askYes' : 'askNo');
  return { ...a, threat: !!d.threat && d.threat !== before };
}

/** Checks your promise to this rival: how it ended (and what follows), or null while it still runs. */
export function checkPromise(s: GameState, r: number): { id: AskId; how: Ending } | null {
  const d = stance(s, r);
  const p = d.promise;
  if (!p) return null;
  // a war ends every promise: nobody wins or loses it
  const check = ASKS[p.id].check;
  const how: Ending | null = d.war || !check ? 'void' : check(s, r, p);
  if (!how) return null;
  d.promise = null;
  if (how !== 'void') {
    ASKS[p.id].end?.(s, r, p, how);
    // a race lost is not a broken promise
    if (p.id !== 'race') remember(s, r, how === 'kept' ? 'promiseKept' : 'promiseBroken');
  }
  return { id: p.id, how };
}
