// The rivals' own minds: their asks (asks.ts), research by liking, and the threats and wars of Old Fava (ai.ts).
import { describe, expect, it } from 'vitest';
import { army, chooseResearch, hungry, LIKES, rivalsAct, sense, threatHolds } from '../src/rules/ai';
import { answerAsk, ASK_GAP, ASK_IDS, ASK_N, ASKS, checkPromise, forests, LIMA_COLDEST, makeAsk, type Sense } from '../src/rules/asks';
import { landOwners } from '../src/rules/borders';
import { makeDeal, makePact, makePeace, declareWar, PEACE_CALM, stance } from '../src/rules/diplomacy';
import { addUnit, canStand, CITY_GAP, foundCity, migrate, newGame, type TurnEvent } from '../src/rules/game';
import { tileDist, within } from '../src/rules/hex';
import type { AskId, City, GameState, Level } from '../src/rules/state';
import { available, TECH_IDS, type TechId } from '../src/rules/techs';

const LIMA = 1, FAVA = 2;

/** A game with your first city, every people met, at turn 50. */
function world(level: Level = 'normal', seed = 2026): GameState {
  const s = newGame(seed, { leader: 'T', color: 0x4cc9f0 }, level);
  foundCity(s, s.units.find((u) => u.owner === 0 && u.kind === 'seeder')!);
  for (const p of s.players) p.seen.fill(1);
  s.turn = 50;
  return s;
}

const capital = (s: GameState, owner: number): City => s.cities.find((c) => c.owner === owner)!;
const home = (s: GameState): City => capital(s, 0);

/** A new city of yours `d` steps from a rival's capital (outside its land). */
function cityNear(s: GameState, r: number, d = 3): City {
  const cap = capital(s, r), land = landOwners(s);
  const at = within(cap.at, d, s.w, s.h).find((j) => tileDist(j, cap.at, s.w) === d && canStand(s, j) && s.tiles[j].t !== 'marsh' && land[j] < 0 &&
    !s.cities.some((c) => tileDist(c.at, j, s.w) < CITY_GAP) && !s.units.some((u) => u.at === j));
  if (at === undefined) throw new Error('no place near the rival');
  return foundCity(s, addUnit(s, 0, 'seeder', at))!;
}

/** Only this ask can be made now: every other ask counts as made long ago. */
function only(s: GameState, r: number, id: AskId): void {
  const d = stance(s, r);
  for (const k of ASK_IDS) if (k !== id) d.asks[k] = -99;
  delete d.asks[id];
}

const calmSense: Sense = { army: 0, guard: null, hungry: false };

/** Asks one ask and answers it. */
function ask(s: GameState, r: number, id: AskId, yes: boolean, k: Sense = calmSense) {
  only(s, r, id);
  const a = makeAsk(s, r, k);
  expect(a?.id).toBe(id);
  return answerAsk(s, r, yes)!;
}

/** Your fighters are gone; a rival gets `n` Bronze guards in its capital. */
function strongRival(s: GameState, r: number, n: number): void {
  s.units = s.units.filter((u) => u.owner !== 0 || u.kind === 'scout' || u.kind === 'seeder');
  for (let k = 0; k < n; k++) addUnit(s, r, 'guard', capital(s, r).at).fortified = true;
}

/** Turns of the rivals' thinking (no cities growing), with the events of each turn. */
function turns(s: GameState, n: number, each?: (ev: TurnEvent[]) => void): TurnEvent[] {
  const all: TurnEvent[] = [];
  for (let k = 0; k < n; k++) {
    const ev = rivalsAct(s);
    each?.(ev);
    all.push(...ev.map((e) => ({ ...e, at: s.turn })));
    s.turn++;
  }
  return all;
}

describe('asks: Lady Lima', () => {
  it('plant a forest: a promise, kept with 25 ideas', () => {
    const s = world();
    s.health = 100;
    only(s, LIMA, 'forest');
    expect(makeAsk(s, LIMA, calmSense)).toBeNull(); // the planet is fresh: no need
    s.health = 90;
    s.players[0].known.push('farming');
    const land = landOwners(s);
    const tile = s.tiles.findIndex((_, i) => land[i] === 0 && i !== home(s).at);
    s.tiles[tile].t = 'plains';
    const ideas = s.players[0].ideas;
    ask(s, LIMA, 'forest', true);
    expect(stance(s, LIMA).promise?.id).toBe('forest');
    expect(checkPromise(s, LIMA)).toBeNull(); // still running
    // a forest is planted in your land
    const before = forests(s, 0);
    s.tiles[tile].t = 'forest';
    expect(forests(s, 0)).toBe(before + 1);
    expect(checkPromise(s, LIMA)).toEqual({ id: 'forest', how: 'kept' });
    expect(s.players[0].ideas).toBe(ideas + ASK_N.forest!);
    expect(stance(s, LIMA).promise).toBeNull();
  });

  it('a forest never planted is a broken promise, and she cools, never below cold', () => {
    const s = world();
    s.health = 90;
    s.players[0].known.push('farming');
    ask(s, LIMA, 'forest', true);
    stance(s, LIMA).mood = LIMA_COLDEST + 1;
    s.turn += 25;
    expect(checkPromise(s, LIMA)?.how).toBe('broken');
    expect(stance(s, LIMA).mood).toBeGreaterThanOrEqual(LIMA_COLDEST);
    expect(stance(s, LIMA).notes.at(-1)?.key).toBe('promiseBroken');
  });

  it('no new Factory for 20 turns: kept brings work, broken ends the trade deal', () => {
    for (const keep of [true, false]) {
      const s = world();
      s.players[0].known.push('factories');
      makeDeal(s, LIMA);
      only(s, LIMA, 'quiet');
      makePact(s, LIMA);
      expect(makeAsk(s, LIMA, calmSense)).toBeNull(); // a Green Pact already says it
      stance(s, LIMA).pact = false;
      ask(s, LIMA, 'quiet', true);
      const work = home(s).work;
      if (keep) {
        s.turn += 20;
        expect(checkPromise(s, LIMA)?.how).toBe('kept');
        expect(home(s).work).toBe(work + ASK_N.quiet!);
        expect(stance(s, LIMA).deal).toBe(true);
      } else {
        home(s).blds.push('factory');
        expect(checkPromise(s, LIMA)?.how).toBe('broken');
        expect(stance(s, LIMA).deal).toBe(false);
      }
    }
  });

  it('share the libraries: ideas for both', () => {
    const s = world();
    only(s, LIMA, 'library');
    s.players[LIMA].known.push('fire', 'clay', 'letters');
    home(s).blds.push('library');
    capital(s, LIMA).blds.push('library');
    stance(s, LIMA).mood = 0;
    expect(makeAsk(s, LIMA, calmSense)).toBeNull(); // not friends enough yet
    stance(s, LIMA).mood = 1;
    const mine = s.players[0].ideas, hers = s.players[LIMA].ideas;
    ask(s, LIMA, 'library', true);
    expect(s.players[0].ideas).toBe(mine + ASK_N.library!);
    expect(s.players[LIMA].ideas).toBe(hers + ASK_N.library!);
    expect(stance(s, LIMA).mood).toBe(2);
  });

  it('food in the dry years: your city gives 15, her capital gets it', () => {
    const s = world();
    only(s, LIMA, 'harvest');
    home(s).food = 20;
    s.health = 80;
    expect(makeAsk(s, LIMA, calmSense)).toBeNull(); // no dry years yet
    s.health = 60;
    const hers = capital(s, LIMA).food;
    const a = ask(s, LIMA, 'harvest', true);
    expect(a.city).toBe(home(s).id);
    expect(home(s).food).toBe(5);
    expect(capital(s, LIMA).food).toBe(hers + 15);
  });

  it('teach her a tech: she learns it and sends ideas back; saying no only cools her', () => {
    const s = world();
    only(s, LIMA, 'teach');
    s.players[0].known.push('fire');
    s.players[LIMA].known = ['gathering'];
    const a = ask(s, LIMA, 'teach', true);
    expect(a.tech).toBe('fire');
    expect(s.players[LIMA].known).toContain('fire');
    const t = world();
    t.players[0].known.push('fire');
    t.players[LIMA].known = ['gathering'];
    const mood = stance(t, LIMA).mood;
    const no = ask(t, LIMA, 'teach', false);
    expect(no.threat).toBe(false);
    expect(stance(t, LIMA).mood).toBe(mood - 1);
    expect(stance(t, LIMA).threat).toBeNull();
  });

  it('saying no to all of her asks never brings a threat or a war', () => {
    const s = world();
    s.health = 60;
    s.players[0].known.push('farming', 'fire', 'clay', 'letters', 'factories');
    s.players[LIMA].known.push('fire', 'clay', 'letters');
    home(s).food = 30;
    home(s).blds.push('library');
    capital(s, LIMA).blds.push('library');
    let asked = 0;
    for (let k = 0; k < 120; k++) {
      stance(s, LIMA).mood = Math.max(stance(s, LIMA).mood, 1); // she keeps asking
      const ev = rivalsAct(s);
      if (ev.some((x) => x.owner === LIMA && x.kind === 'ask')) {
        asked++;
        answerAsk(s, LIMA, false);
      }
      expect(ev.some((e) => e.owner === LIMA && (e.kind === 'war' || e.kind === 'threat'))).toBe(false);
      s.turn++;
    }
    expect(asked).toBeGreaterThanOrEqual(4);
    expect(stance(s, LIMA).war).toBe(false);
  });
});

describe('asks: Old Fava', () => {
  const strong: Sense = { army: 30, guard: 10, hungry: false };

  it('20 work: yes buys peace for 30 turns; no brings a threat (not on Easy)', () => {
    const s = world();
    home(s).work = 25;
    only(s, FAVA, 'tribute');
    expect(makeAsk(s, FAVA, { ...strong, guard: null })).toBeNull(); // none of your cities is near him
    const his = capital(s, FAVA).work;
    ask(s, FAVA, 'tribute', true, strong);
    expect(home(s).work).toBe(5);
    expect(capital(s, FAVA).work).toBe(his + 20);
    expect(stance(s, FAVA).calm).toBe(s.turn + 30);
    for (const level of ['normal', 'easy'] as Level[]) {
      const t = world(level);
      home(t).work = 25;
      const no = ask(t, FAVA, 'tribute', false, strong);
      expect(no.threat).toBe(level !== 'easy');
      expect(stance(t, FAVA).threat?.why).toBe(level === 'easy' ? undefined : 'no');
    }
  });

  it('race to the Great Pod: the winner gets 30 work from the loser', () => {
    for (const winner of [0, FAVA, LIMA]) {
      const s = world();
      s.players[0].known.push('bronze');
      s.players[FAVA].known.push('bronze');
      ask(s, FAVA, 'race', true);
      const mine = home(s).work, his = capital(s, FAVA).work;
      home(s).work = 40;
      capital(s, winner).wonders.push('pod');
      const end = checkPromise(s, FAVA);
      if (winner === 0) {
        expect(end?.how).toBe('kept');
        expect(home(s).work).toBe(40 + ASK_N.race!);
      } else if (winner === FAVA) {
        expect(end?.how).toBe('broken');
        expect(home(s).work).toBe(40 - ASK_N.race!);
        expect(capital(s, FAVA).work).toBe(his + ASK_N.race!);
      } else {
        expect(end?.how).toBe('void');
        expect(home(s).work).toBe(40);
      }
      expect(mine).toBeGreaterThanOrEqual(0);
      // once the Pod stands, nobody asks for a race
      only(s, FAVA, 'race');
      expect(makeAsk(s, FAVA, calmSense)).toBeNull();
    }
  });

  it('a Seeder near his city: promise to keep away, broken by a new city near him', () => {
    const s = world();
    const cap = capital(s, FAVA);
    only(s, FAVA, 'border');
    expect(makeAsk(s, FAVA, calmSense)).toBeNull();
    const at = within(cap.at, 3, s.w, s.h).find((j) => tileDist(j, cap.at, s.w) === 3 && canStand(s, j))!;
    addUnit(s, 0, 'seeder', at);
    const a = ask(s, FAVA, 'border', true);
    expect(a.city).toBe(cap.id);
    s.units = s.units.filter((u) => !(u.owner === 0 && u.kind === 'seeder'));
    cityNear(s, FAVA, 3);
    expect(checkPromise(s, FAVA)?.how).toBe('broken');
    expect(stance(s, FAVA).threat?.why).toBe('no');
  });

  it('teach him a fighter tech: he learns it and pays 30 work', () => {
    const s = world();
    s.players[0].known.push('fire', 'stone', 'wheel', 'bronze');
    s.players[FAVA].known.push('fire', 'stone', 'wheel');
    s.turn = 50;
    const work = home(s).work;
    const a = ask(s, FAVA, 'arms', true);
    expect(a.tech).toBe('bronze');
    expect(s.players[FAVA].known).toContain('bronze');
    expect(home(s).work).toBe(work + ASK_N.arms!);
  });

  it('no land left: he asks for a small city near him; yes hands it over, no is a threat about land', () => {
    for (const yes of [true, false]) {
      const s = world();
      const small = cityNear(s, FAVA, 3);
      const guard = addUnit(s, 0, 'stick', small.at);
      only(s, FAVA, 'land');
      expect(makeAsk(s, FAVA, calmSense)).toBeNull(); // he still has room
      const a = ask(s, FAVA, 'land', yes, { army: 10, guard: 6, hungry: true });
      expect(a.city).toBe(small.id);
      if (yes) {
        expect(small.owner).toBe(FAVA);
        expect(guard.at).not.toBe(small.at); // your bean walked home
        expect(stance(s, FAVA).calm).toBe(s.turn + 50);
      } else {
        expect(small.owner).toBe(0);
        expect(stance(s, FAVA).threat?.why).toBe('land');
      }
    }
  });

  it('a city his people founded: he asks for it back', () => {
    const s = world();
    const his = s.cities.find((c) => c.owner === FAVA)!;
    only(s, FAVA, 'return');
    expect(makeAsk(s, FAVA, calmSense)).toBeNull();
    his.owner = 0;
    stance(s, FAVA).since = s.turn - 10;
    ask(s, FAVA, 'return', true);
    expect(his.owner).toBe(FAVA);
  });

  it('each ask comes once a game, and a rival waits between asks', () => {
    const s = world();
    s.players[0].known.push('fire', 'stone', 'wheel', 'bronze');
    s.players[FAVA].known.push('fire', 'stone', 'wheel', 'bronze');
    const a = makeAsk(s, FAVA, calmSense);
    expect(a).not.toBeNull();
    answerAsk(s, FAVA, false);
    s.turn += ASK_GAP - 1;
    expect(makeAsk(s, FAVA, calmSense)).toBeNull(); // too soon
    const seen = new Set<AskId>([a!.id]);
    for (let k = 0; k < 40; k++) {
      s.turn += ASK_GAP;
      const b = makeAsk(s, FAVA, calmSense);
      if (!b) continue;
      expect(seen.has(b.id)).toBe(false);
      seen.add(b.id);
      answerAsk(s, FAVA, true);
      stance(s, FAVA).promise = null;
    }
  });

  it('every ask belongs to one leader and has a trigger', () => {
    expect(ASK_IDS.filter((id) => ASKS[id].who === LIMA).length).toBe(5);
    expect(ASK_IDS.filter((id) => ASKS[id].who === FAVA).length).toBe(6);
  });
});

describe('research by liking', () => {
  /** The whole order a rival would learn the techs in, from the start of a game. */
  function order(seed: number, r: number): TechId[] {
    const s = newGame(seed, { leader: 'T', color: 0 });
    const p = s.players[r];
    while (available(p.known).length) {
      const t = chooseResearch(s, r)!;
      expect(available(p.known)).toContain(t);
      p.known.push(t);
    }
    return p.known.slice(1);
  }
  const before = (o: TechId[], a: TechId, b: TechId) => o.indexOf(a) < o.indexOf(b);

  it('Lady Lima goes for books and medicine, Old Fava for bronze and steam', () => {
    const seeds = Array.from({ length: 20 }, (_, k) => k + 1);
    const lima = seeds.map((x) => order(x, LIMA)), fava = seeds.map((x) => order(x, FAVA));
    for (const o of [...lima, ...fava]) expect(new Set(o).size).toBe(TECH_IDS.length - 1);
    const share = (os: TechId[][], f: (o: TechId[]) => boolean) => os.filter(f).length / os.length;
    expect(share(lima, (o) => before(o, 'letters', 'bronze'))).toBeGreaterThanOrEqual(0.8);
    expect(share(lima, (o) => before(o, 'medicine', 'steam'))).toBeGreaterThanOrEqual(0.8);
    expect(share(fava, (o) => before(o, 'bronze', 'letters'))).toBeGreaterThanOrEqual(0.8);
    expect(share(fava, (o) => before(o, 'steam', 'medicine'))).toBeGreaterThanOrEqual(0.8);
    expect(share(fava, (o) => before(o, 'factories', 'medicine'))).toBeGreaterThanOrEqual(0.8);
    expect(LIKES[LIMA].letters).toBeGreaterThan(0);
  });

  it('games differ (the choice is seeded), and the same seed gives the same order', () => {
    const os = Array.from({ length: 10 }, (_, k) => order(k + 1, LIMA).join());
    expect(new Set(os).size).toBeGreaterThanOrEqual(5);
    expect(order(3, FAVA)).toEqual(order(3, FAVA));
  });

  it('the rivals choose their research when they act', () => {
    const s = world();
    for (const r of [LIMA, FAVA]) s.players[r].research = null;
    rivalsAct(s);
    for (const r of [LIMA, FAVA]) expect(s.players[r].research).not.toBeNull();
  });
});

describe('Old Fava\'s threats and wars', () => {
  it('his strength is weighed against your fighters near his border, not your whole people', () => {
    const s = world();
    strongRival(s, FAVA, 3);
    const far = sense(s, FAVA);
    const near = cityNear(s, FAVA, 3);
    const k = sense(s, FAVA);
    expect(k.guard).toBe(2 + (far.guard ?? 0));
    expect(k.army).toBe(army(s, FAVA));
    addUnit(s, 0, 'rifle', near.at);
    expect(sense(s, FAVA).guard).toBe(k.guard! + 12);
    expect(threatHolds({ army: 30, guard: 20, hungry: false }, 'weak')).toBe(true);
    expect(threatHolds({ army: 29, guard: 20, hungry: false }, 'weak')).toBe(false);
    expect(threatHolds({ army: 30, guard: null, hungry: true }, 'land')).toBe(false);
    expect(threatHolds({ army: 30, guard: 20, hungry: false }, 'land')).toBe(false);
    expect(threatHolds({ army: 30, guard: 20, hungry: true }, 'land')).toBe(true);
  });

  it('a weak border: a threat first, then war at least 8 turns later', () => {
    const s = world();
    cityNear(s, FAVA, 3);
    strongRival(s, FAVA, 4);
    const ev = turns(s, 120);
    const threat = ev.find((e) => e.owner === FAVA && e.kind === 'threat');
    const war = ev.find((e) => e.owner === FAVA && e.kind === 'war');
    expect(threat?.why).toBe('weak');
    expect(war).toBeTruthy();
    expect(war!.why).toBe('weak');
    expect(war!.at! - threat!.at!).toBeGreaterThanOrEqual(8);
  });

  it('guard your border after a threat, and he backs down', () => {
    const s = world();
    const near = cityNear(s, FAVA, 3);
    strongRival(s, FAVA, 4);
    let guarded = false;
    const ev = turns(s, 120, (e) => {
      if (!guarded && e.some((x) => x.owner === FAVA && x.kind === 'threat')) {
        guarded = true;
        for (let k = 0; k < 4; k++) addUnit(s, 0, 'rifle', near.at).fortified = true;
      }
    });
    expect(guarded).toBe(true);
    expect(ev.some((e) => e.owner === FAVA && e.kind === 'war')).toBe(false);
    expect(ev.some((e) => e.owner === FAVA && e.kind === 'backDown')).toBe(true);
  });

  it('no land left to settle is a reason of its own', () => {
    const s = world();
    cityNear(s, FAVA, 3);
    strongRival(s, FAVA, 2);
    // he has seen nothing but your cities: no place left to settle
    const look = () => {
      const seen = s.players[FAVA].seen;
      seen.fill(0);
      for (const c of s.cities) seen[c.at] = 1;
      s.units = s.units.filter((u) => !(u.owner === FAVA && (u.kind === 'seeder' || u.kind === 'scout')));
    };
    look();
    expect(hungry(s, FAVA)).toBe(true);
    stance(s, FAVA).asks.land = -99; // he threatens without asking first
    const ev = turns(s, 120, look);
    const threat = ev.find((e) => e.owner === FAVA && e.kind === 'threat');
    expect(threat?.why).toBe('land');
    expect(ev.find((e) => e.owner === FAVA && e.kind === 'war')?.why).toBe('land');
  });

  it('saying no to him is a threat, and a war follows when your border is weak', () => {
    const s = world();
    const near = cityNear(s, FAVA, 3);
    strongRival(s, FAVA, 3);
    near.work = 30;
    const k = sense(s, FAVA);
    expect(k.army).toBeGreaterThanOrEqual(k.guard!);
    ask(s, FAVA, 'tribute', false, k);
    stance(s, FAVA).calm = s.turn + 100; // no other threats
    const ev = turns(s, 25);
    const war = ev.find((e) => e.owner === FAVA && e.kind === 'war');
    expect(war?.why).toBe('no');
  });

  it('Easy: never a threat or a war, whatever the border and the answers', () => {
    const s = world('easy');
    const near = cityNear(s, FAVA, 3);
    strongRival(s, FAVA, 6);
    near.work = 30;
    ask(s, FAVA, 'tribute', false, sense(s, FAVA));
    const ev = turns(s, 150, () => { stance(s, FAVA).mood = Math.min(stance(s, FAVA).mood, -2); });
    expect(ev.some((e) => e.kind === 'threat' || e.kind === 'war')).toBe(false);
    expect(s.players.some((p) => p.dip?.war)).toBe(false);
  });

  it('Lady Lima never threatens for strength', () => {
    const s = world();
    cityNear(s, LIMA, 3);
    strongRival(s, LIMA, 6);
    const ev = turns(s, 120);
    expect(ev.some((e) => e.owner === LIMA && (e.kind === 'threat' || e.kind === 'war'))).toBe(false);
  });

  it('after a peace, no new threats for a while', () => {
    const s = world();
    cityNear(s, FAVA, 3);
    strongRival(s, FAVA, 4);
    declareWar(s, FAVA, false);
    s.turn += 10;
    makePeace(s, FAVA);
    const ev = turns(s, PEACE_CALM);
    expect(ev.some((e) => e.owner === FAVA && e.kind === 'threat')).toBe(false);
  });
});

describe('saves', () => {
  it('a save from before the asks loads with empty asks, and keeps a recent threat', () => {
    const s = world();
    const old = JSON.parse(JSON.stringify(s));
    for (const p of old.players) {
      if (!p.dip) continue;
      for (const k of ['asks', 'open', 'promise', 'calm', 'threat']) delete p.dip[k];
    }
    old.players[FAVA].dip.notes.push({ turn: s.turn - 5, key: 'threat' });
    old.players[LIMA].dip.notes.push({ turn: s.turn - 40, key: 'threat' });
    const m = migrate(old)!;
    expect(m.v).toBe(7);
    expect(m.players[LIMA].dip).toMatchObject({ asks: {}, open: null, promise: null, threat: null });
    expect(m.players[FAVA].dip!.threat).toEqual({ turn: s.turn - 5, why: 'weak' });
    // and the game goes on
    expect(() => rivalsAct(m)).not.toThrow();
  });

  it('an older save (version 6) still loads all the way', () => {
    const s = world();
    const old = JSON.parse(JSON.stringify(s));
    old.v = 6;
    delete old.level;
    delete old.help;
    for (const p of old.players) if (p.dip) for (const k of ['asks', 'open', 'promise', 'calm', 'threat']) delete p.dip[k];
    const m = migrate(old)!;
    expect(m.level).toBe('normal');
    expect(m.players[FAVA].dip!.asks).toEqual({});
  });
});
