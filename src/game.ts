// The game on screen: the board and pieces in three.js, the HTML layer, and the player's input, around the rules in
// src/rules. Saves go to the Couch profile (src/couch.ts).

import * as THREE from 'three';
import { couch, couchProfile, PLAYER_COLORS, storeGet, storeSet } from './couch';
import { Board } from './render/board';
import { CityView, UnitView } from './render/pieces';
import {
  cityAt, cityWork, endTurn, findPath, foundCity, foundProblem, growNeed, met, newGame, pathTurns, reachable, surplus, turnsToBuild,
  turnsToGrow, unitsAt, waiting, walkToGoal, type TurnEvent,
} from './rules/game';
import { center, tileAt } from './rules/hex';
import type { City, GameState } from './rules/state';
import { tileYield, TERRAIN } from './rules/terrain';
import { BUILDABLE, UNITS, type Unit, type UnitKind } from './rules/units';
import { t, yieldText, type StringKey } from './strings';
import { css, Hud } from './ui/hud';

const SAVE = 'beanopocene.save';

type Sel = { kind: 'unit'; id: number } | { kind: 'city'; id: number } | { kind: 'tile'; at: number } | null;

export class Game {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(36, 1, 0.1, 200);
  private readonly hud: Hud;
  private readonly sun: THREE.DirectionalLight;
  private s: GameState | null = null;
  private board: Board | null = null;
  private readonly units = new Map<number, UnitView>();
  private readonly cities = new Map<number, CityView>();
  private readonly cityTags = new Map<number, HTMLElement>();
  private sel: Sel = null;
  private pending: { to: number; path: number[] } | null = null;
  private hover = -1;
  private known = new Set<number>();
  private time = 0;
  private last = performance.now();
  // camera: looks at target from the south, tilted down
  private readonly target = new THREE.Vector3();
  private readonly goal = new THREE.Vector3();
  private dist = 15;
  private distGoal = 15;
  private readonly pitch = 0.98;
  private readonly held = new Set<string>();
  private drag: { x: number; y: number; world: THREE.Vector3 | null; moved: boolean; button: number } | null = null;
  private mouse = { x: 0, y: 0, in: false };
  private autoNext = 0;
  /** The drifting world behind the title (not a game). */
  private demo = false;

  constructor(private readonly host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.append(this.renderer.domElement);
    this.scene.background = new THREE.Color(0x9fd8f5);
    this.scene.add(new THREE.HemisphereLight(0xd8ecff, 0x8a7a5a, 1.5));
    this.sun = new THREE.DirectionalLight(0xfff2dc, 2.2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -34; sc.right = 34; sc.top = 24; sc.bottom = -24; sc.near = 1; sc.far = 90;
    this.sun.shadow.bias = -0.0008;
    this.scene.add(this.sun, this.sun.target);
    this.hud = new Hud(host);
    this.hud.endBtn.addEventListener('click', () => this.endOrNext());
    this.bindInput();
    addEventListener('resize', () => this.resize());
    this.resize();
    this.showTitle();
    this.expose();
    requestAnimationFrame(() => this.frame());
  }

  // ================================================================ screens

  private showTitle(): void {
    // behind the title: a world seen from above, drifting slowly (or the game you came from, paused)
    if (!this.s || this.demo) this.showDemo();
    const saved = this.loadSave();
    const items = [];
    if (saved) items.push({ label: t('title.continue', { turn: saved.turn }), cls: 'primary', act: () => this.start(saved) });
    items.push({ label: t('title.new'), cls: saved ? '' : 'primary', act: () => (saved ? this.confirmNew() : this.start(null)) });
    if (couch?.back) items.push({ label: t('title.back'), cls: 'small', act: () => this.backToIsland() });
    this.hud.menu({ cls: 'title', title: t('title.name'), html: `<p class="tag">${t('title.tag')}</p><p class="early">${t('title.early')}</p>`, items });
  }

  private confirmNew(): void {
    this.hud.menu({
      title: t('title.new'), html: `<p>${t('title.newSure')}</p>`, back: () => this.showTitle(),
      items: [{ label: t('title.yes'), cls: 'primary', act: () => this.start(null) }, { label: t('title.no'), act: () => this.showTitle() }],
    });
  }

  private pause(): void {
    if (!this.s || this.demo) return;
    const items = [
      { label: t('pause.resume'), cls: 'primary', act: () => this.hud.closeMenu() },
      { label: t('pause.controls'), act: () => this.showControls(() => this.pause()) },
      { label: t('pause.title2'), act: () => { this.save(); this.showTitle(); } },
    ];
    if (couch?.back) items.push({ label: t('pause.back'), act: () => this.backToIsland() });
    this.hud.menu({ title: t('pause.title'), items, back: () => this.hud.closeMenu() });
  }

  private showControls(back: () => void): void {
    this.hud.menu({ title: t('controls.title'), html: t('controls.body'), items: [{ label: t('controls.close'), cls: 'primary', act: back }], back });
  }

  private backToIsland(): void {
    this.save();
    if (couch?.back) location.href = couch.back;
  }

  private loadSave(): GameState | null {
    const raw = storeGet(SAVE);
    if (!raw) return null;
    try {
      const s = JSON.parse(raw) as GameState;
      return s?.v === 1 && Array.isArray(s.tiles) ? s : null;
    } catch {
      return null;
    }
  }

  private save(): void {
    if (this.s && !this.demo) storeSet(SAVE, JSON.stringify(this.s));
  }

  private showDemo(): void {
    if (this.demo && this.s) return;
    const s = newGame(2026, { leader: '', color: 0xff8c42 });
    s.players[0].seen.fill(1);
    this.s = s;
    this.demo = true;
    this.build();
    this.lookAt(s.starts[0], true);
    this.distGoal = this.dist = 19;
    this.refresh();
  }

  /** Starts a saved game, or a new one (null). */
  start(saved: GameState | null, seed = Math.floor(Math.random() * 1e9)): void {
    this.hud.closeMenu();
    this.demo = false;
    this.distGoal = 15;
    const prof = couchProfile();
    const color = PLAYER_COLORS[prof?.colorIndex ?? 3] ?? 0x4cc9f0;
    this.s = saved ?? newGame(seed, { leader: prof?.name || couch?.name || '', color });
    this.build();
    this.known = new Set(met(this.s));
    this.save();
    const first = waiting(this.s)[0] ?? this.s.units.find((u) => u.owner === 0);
    const home = first?.at ?? this.s.cities.find((c) => c.owner === 0)?.at ?? this.s.starts[0];
    this.lookAt(home, true);
    if (first) this.selectUnit(first, false);
    this.refresh();
    if (!saved) this.hud.toast(t('controls.body'), 9);
  }

  /** (Re)builds the board and pieces for the current game. */
  private build(): void {
    if (this.board) this.scene.remove(this.board.group);
    for (const v of this.units.values()) this.scene.remove(v.group);
    for (const v of this.cities.values()) this.scene.remove(v.group);
    this.units.clear();
    this.cities.clear();
    this.hud.labels.innerHTML = '';
    this.cityTags.clear();
    const s = this.s!;
    this.board = new Board(s);
    this.scene.add(this.board.group);
    this.board.setSeen(s.players[0].seen, true);
    const mid = new THREE.Vector3(this.board.width / 2, 0, this.board.depth / 2);
    this.sun.position.set(mid.x - 14, 30, mid.z + 18);
    this.sun.target.position.copy(mid);
    this.sel = null;
    this.pending = null;
    this.sync(true);
  }

  // ================================================================ pieces

  /** Where a unit stands: the tile's top, moved aside when it shares the tile with others or a city. */
  private spot(u: Unit): THREE.Vector3 {
    const s = this.s!;
    const p = this.board!.top(u.at);
    const here = unitsAt(s, u.at).sort((a, b) => a.id - b.id);
    const k = here.indexOf(u);
    const inCity = !!cityAt(s, u.at);
    const offs = inCity ? [[0, 0.64], [0.56, 0.34], [-0.56, 0.34], [0.6, -0.3], [-0.6, -0.3]] : [[0, 0.05], [0.26, 0.22], [-0.26, 0.22], [0.26, -0.18], [-0.26, -0.18]];
    const [dx, dz] = offs[Math.min(k, offs.length - 1)];
    return p.add(new THREE.Vector3(dx, 0, dz));
  }

  /** Makes pieces match the state (new units and cities, gone ones, sizes, positions). */
  private sync(snap = false): void {
    const s = this.s!, seen = s.players[0].seen;
    for (const [id, v] of this.units) {
      if (!s.units.some((u) => u.id === id)) {
        this.scene.remove(v.group);
        this.units.delete(id);
      }
    }
    for (const u of s.units) {
      let v = this.units.get(u.id);
      if (!v) {
        v = new UnitView(u.id, u.kind, s.players[u.owner].color);
        this.units.set(u.id, v);
        this.scene.add(v.group);
        v.place(this.spot(u));
      } else if (snap && !v.moving) v.place(this.spot(u));
      v.group.visible = u.owner === 0 || !!seen[u.at];
    }
    for (const c of s.cities) {
      let v = this.cities.get(c.id);
      if (!v) {
        v = new CityView(c.id, s.players[c.owner].color, c.capital);
        v.group.position.copy(this.board!.top(c.at));
        this.cities.set(c.id, v);
        this.scene.add(v.group);
        const tag = document.createElement('div');
        tag.className = 'citytag';
        tag.addEventListener('click', () => this.clickTile(c.at));
        this.hud.labels.append(tag);
        this.cityTags.set(c.id, tag);
      }
      v.setSize(c.size);
      v.group.visible = !!seen[c.at];
      const tag = this.cityTags.get(c.id)!;
      const build = c.owner === 0 && c.build ? `<span class="tb">${t(`unit.${c.build}` as StringKey)} · ${this.turnsText(turnsToBuild(s, c))}</span>` : '';
      tag.innerHTML = `<span class="sz" style="background:${css(s.players[c.owner].color)}">${c.size}</span><span class="nm">${c.name}</span>${build}`;
      tag.classList.toggle('mine', c.owner === 0);
    }
    for (const [id, v] of this.cities) {
      if (!s.cities.some((c) => c.id === id)) {
        this.scene.remove(v.group);
        this.cities.delete(id);
        this.cityTags.get(id)?.remove();
        this.cityTags.delete(id);
      }
    }
  }

  // ================================================================ picking

  private unit(id: number): Unit | undefined {
    return this.s?.units.find((u) => u.id === id);
  }

  private selectUnit(u: Unit, pan = true): void {
    this.sel = { kind: 'unit', id: u.id };
    this.pending = null;
    if (pan) this.lookAt(u.at);
    this.refresh();
  }

  private selectCity(c: City): void {
    this.sel = { kind: 'city', id: c.id };
    this.pending = null;
    this.refresh();
  }

  private clearSel(): void {
    this.sel = null;
    this.pending = null;
    this.refresh();
  }

  /** A click on a tile (left button): pick what is there, or plan and confirm a move. */
  private clickTile(i: number): void {
    const s = this.s;
    if (!s || i < 0) return;
    const su = this.sel?.kind === 'unit' ? this.unit(this.sel.id) : undefined;
    const mine = unitsAt(s, i).filter((u) => u.owner === 0).sort((a, b) => a.id - b.id);
    const city = cityAt(s, i);
    // a second click on the planned tile goes
    if (su && this.pending?.to === i) return this.go(su, i);
    // own things on the tile: pick them (cycling through the units, then the city)
    if (mine.length || city?.owner === 0) {
      const order: Sel[] = [...mine.map((u) => ({ kind: 'unit', id: u.id }) as Sel), ...(city?.owner === 0 ? [{ kind: 'city', id: city.id } as Sel] : [])];
      const cur = order.findIndex((o) => o && this.sel && o.kind === this.sel.kind && 'id' in o && 'id' in this.sel && o.id === this.sel.id);
      // with a unit picked elsewhere, a click on another own tile plans a move there instead
      if (su && su.at !== i && cur < 0 && su.moves > 0 && !this.held.has('Shift')) {
        const path = findPath(s, su, i);
        if (path) return this.plan(su, i, path);
      }
      const next = order[(cur + 1) % order.length];
      if (next?.kind === 'unit') this.selectUnit(this.unit(next.id)!, false);
      else if (next?.kind === 'city') this.selectCity(s.cities.find((c) => c.id === next.id)!);
      return;
    }
    if (su && su.moves > 0 && s.players[0].seen[i]) {
      const path = findPath(s, su, i);
      if (path) return this.plan(su, i, path);
      this.hud.toast(t('toast.noPath'), 2);
      return;
    }
    // anything else: show what the tile is
    this.sel = { kind: 'tile', at: i };
    this.pending = null;
    this.refresh();
  }

  private plan(u: Unit, to: number, path: number[]): void {
    this.pending = { to, path };
    this.board!.showPath(path, pathTurns(this.s!, u, path));
    this.refresh(false);
  }

  /** Sends a unit to a tile (over several turns if need be). */
  private go(u: Unit, to: number): void {
    const s = this.s!;
    u.goal = to;
    const before = u.at;
    const steps = walkToGoal(s, u);
    this.pending = null;
    if (steps.length) this.animate(u, before, steps);
    this.afterMoves();
    if (u.moves <= 0 || u.goal >= 0) this.autoNext = 0.25 + steps.length * 0.24;
    this.refresh();
  }

  private animate(u: Unit, _from: number, steps: number[]): void {
    const v = this.units.get(u.id);
    if (!v) return;
    const pts = steps.map((i, k) => (k === steps.length - 1 ? this.spot(u) : this.board!.top(i)));
    v.hopTo(pts);
  }

  /** After units moved: lift clouds, meet peoples, re-place the pieces. */
  private afterMoves(): void {
    const s = this.s!;
    this.board!.setSeen(s.players[0].seen);
    for (const id of met(s)) {
      if (this.known.has(id)) continue;
      this.known.add(id);
      const p = s.players[id];
      this.hud.toast(`<b style="color:${css(p.color)}">●</b> ${t('toast.met', { people: p.people, leader: p.leader })}`, 6);
    }
    this.sync();
  }

  private found(): void {
    const s = this.s, u = this.sel?.kind === 'unit' ? this.unit(this.sel.id) : undefined;
    if (!s || !u || u.kind !== 'seeder') return;
    const why = foundProblem(s, u);
    if (why) {
      this.hud.toast(t(`why.${why}` as StringKey), 3);
      return;
    }
    const c = foundCity(s, u)!;
    this.sync();
    this.afterMoves();
    this.hud.toast(t('toast.founded', { name: c.name }), 4);
    this.save();
    this.selectCity(c);
  }

  private fortify(): void {
    const u = this.sel?.kind === 'unit' ? this.unit(this.sel.id) : undefined;
    if (!u) return;
    u.fortified = !u.fortified;
    u.goal = -1;
    if (u.fortified) this.nextUnit();
    else this.refresh();
  }

  private wait(): void {
    const u = this.sel?.kind === 'unit' ? this.unit(this.sel.id) : undefined;
    if (!u) return;
    u.skip = true;
    this.nextUnit();
  }

  private stopWalking(): void {
    const u = this.sel?.kind === 'unit' ? this.unit(this.sel.id) : undefined;
    if (!u) return;
    u.goal = -1;
    this.refresh();
  }

  /** Picks the next unit that wants orders (after the picked one), or clears the pick when none does. */
  private nextUnit(): void {
    const s = this.s!;
    const list = waiting(s).sort((a, b) => a.id - b.id);
    if (!list.length) return this.clearSel();
    const cur = this.sel?.kind === 'unit' ? this.sel.id : -1;
    const next = list.find((u) => u.id > cur) ?? list[0];
    this.selectUnit(next);
  }

  private endOrNext(): void {
    if (!this.s || this.demo || this.hud.menuOpen) return;
    if (waiting(this.s).length) this.nextUnit();
    else this.doEndTurn();
  }

  private doEndTurn(): void {
    const s = this.s!;
    this.pending = null;
    const ev = endTurn(s);
    this.sync();
    for (const e of ev) this.event(e);
    // units with somewhere to go walk on
    for (const u of s.units.filter((x) => x.owner === 0 && x.goal >= 0)) {
      const from = u.at;
      const steps = walkToGoal(s, u);
      if (steps.length) this.animate(u, from, steps);
    }
    this.afterMoves();
    this.save();
    this.hud.toast(`<b>${t('toast.turn', { turn: s.turn })}</b>`, 1.6);
    const next = waiting(s).sort((a, b) => a.id - b.id)[0];
    if (next) this.selectUnit(next);
    else this.clearSel();
  }

  private event(e: TurnEvent): void {
    const s = this.s!, c = s.cities.find((x) => x.id === e.city);
    if (!c || c.owner !== 0) return;
    const unit = e.unit ? t(`unit.${e.unit}` as StringKey) : '';
    if (e.kind === 'grew') this.hud.toast(t('toast.grew', { name: c.name, size: c.size }));
    else if (e.kind === 'starved') this.hud.toast(t('toast.starved', { name: c.name }));
    else if (e.kind === 'built') this.hud.toast(t('toast.built', { name: c.name, unit }));
    else if (e.kind === 'needSize') this.hud.toast(t('toast.needSize', { name: c.name, unit }));
  }

  private setBuild(c: City, kind: UnitKind): void {
    c.build = kind;
    this.sync();
    this.refresh();
  }

  // ================================================================ the HTML layer

  private turnsText(n: number): string {
    return n === Infinity ? t('city.never') : n === 1 ? t('city.turn1') : t('city.turns', { n });
  }

  /** Redraws the top bar, the panel, the markers, and the end-turn button. */
  private refresh(clearPath = true): void {
    const s = this.s, b = this.board;
    if (!s || !b) return;
    if (this.demo) {
      this.hud.top.innerHTML = '';
      this.hud.endBtn.textContent = '';
      this.hud.panel.hidden = true;
      return;
    }
    const me = s.players[0];
    const n = s.cities.filter((c) => c.owner === 0).length;
    this.hud.top.innerHTML =
      `<span class="people"><b style="background:${css(me.color)}"></b>${me.people}${me.leader && me.leader !== 'You' ? ` · ${me.leader}` : ''}</span>` +
      `<span class="turn">${t('top.turn', { turn: s.turn })}</span>` +
      `<span class="cities">${n === 1 ? t('top.city1') : t('top.cities', { n })}</span>` +
      `<button class="menu-btn" title="Esc">☰</button>`;
    this.hud.top.querySelector('.menu-btn')!.addEventListener('click', () => this.pause());

    const wait = waiting(s).length;
    this.hud.endBtn.textContent = wait ? t('end.next', { n: wait }) : t('end.turn');
    this.hud.endBtn.classList.toggle('ready', !wait);

    if (clearPath) b.showPath([]);
    b.showReach([]);
    b.showCityRange([]);
    b.setSelect(-1);
    const p = this.hud.panel;
    p.hidden = !this.sel;
    if (!this.sel) return;
    if (this.sel.kind === 'unit') {
      const u = this.unit(this.sel.id);
      if (!u) return this.clearSel();
      b.setSelect(u.at);
      if (u.moves > 0) b.showReach(reachable(s, u));
      if (u.goal >= 0 && !this.pending) {
        const path = findPath(s, u, u.goal);
        if (path) b.showPath(path, pathTurns(s, u, path));
      }
      const def = UNITS[u.kind];
      const why = u.kind === 'seeder' ? foundProblem(s, u) : null;
      const acts: string[] = [];
      if (u.kind === 'seeder') acts.push(`<button data-act="found" class="primary" ${why ? 'disabled' : ''}>${t('act.found')}</button>`);
      if (u.goal >= 0) acts.push(`<button data-act="stop">${t('act.stop')}</button>`);
      acts.push(`<button data-act="fortify">${u.fortified ? t('act.wake') : t('act.fortify')}</button>`);
      acts.push(`<button data-act="wait">${t('act.wait')}</button>`);
      let status = t('unit.moves', { left: u.moves, all: def.moves });
      if (u.fortified) status = t('unit.fortified');
      else if (u.goal >= 0) {
        const path = findPath(s, u, u.goal);
        if (path) status += ` · ${t('unit.going', { turns: pathTurns(s, u, path).at(-1)! })}`;
      }
      p.innerHTML =
        `<h2><b style="background:${css(me.color)}"></b>${t(`unit.${u.kind}` as StringKey)}</h2>` +
        `<p class="info">${t(`unitInfo.${u.kind}` as StringKey)}</p><p class="status">${status}</p>` +
        (why ? `<p class="why">${t(`why.${why}` as StringKey)}</p>` : '') +
        `<div class="acts">${acts.join('')}</div>`;
      p.querySelector('[data-act="found"]')?.addEventListener('click', () => this.found());
      p.querySelector('[data-act="fortify"]')?.addEventListener('click', () => this.fortify());
      p.querySelector('[data-act="wait"]')?.addEventListener('click', () => this.wait());
      p.querySelector('[data-act="stop"]')?.addEventListener('click', () => this.stopWalking());
    } else if (this.sel.kind === 'city') {
      const c = s.cities.find((x) => x.id === (this.sel as { id: number }).id);
      if (!c) return this.clearSel();
      b.setSelect(c.at);
      const work = cityWork(s, c);
      b.showCityRange(work.tiles);
      const f = surplus(s, c), grow = turnsToGrow(s, c);
      const growText = f < 0 ? t('city.hungry') : grow === Infinity ? t('city.noGrow') : grow === 1 ? t('city.grows1') : t('city.grows', { n: grow });
      const builds = BUILDABLE.map((k) => {
        const def = UNITS[k];
        const small = c.size < def.minSize ? ` · ${t('city.needSize', { n: def.minSize })}` : '';
        return `<button data-build="${k}" class="${c.build === k ? 'on' : ''}"><b>${t(`unit.${k}` as StringKey)}</b><span>${this.turnsText(turnsToBuild(s, c, k))}${small}</span></button>`;
      }).join('');
      const need = c.build ? UNITS[c.build].cost : 1;
      p.innerHTML =
        `<h2><b style="background:${css(me.color)}"></b>${c.name}${c.capital ? ` <small>${t('city.capital')}</small>` : ''}</h2>` +
        `<p class="status">${t('city.size', { size: c.size })} · ${growText}</p>` +
        `<div class="bar food"><i style="width:${Math.min(100, (c.food / growNeed(c.size)) * 100)}%"></i><span>${t('city.food', { food: c.food, need: growNeed(c.size) })}</span></div>` +
        `<p class="info">${t('city.yield', { yield: yieldText(work.total) })}</p>` +
        `<p class="sub">${t('city.building')}</p>` +
        `<div class="bar work"><i style="width:${Math.min(100, (c.work / need) * 100)}%"></i><span>${c.build ? `${c.work} / ${need}` : ''}</span></div>` +
        `<div class="builds">${builds}</div>`;
      p.querySelectorAll<HTMLButtonElement>('[data-build]').forEach((el) => el.addEventListener('click', () => this.setBuild(c, el.dataset.build as UnitKind)));
    } else {
      const i = this.sel.at;
      b.setSelect(i);
      p.innerHTML = this.tileHtml(i, true);
    }
  }

  private tileHtml(i: number, big = false): string {
    const s = this.s!;
    if (!s.players[0].seen[i]) return `<p class="info">${t('tile.cloud')}</p>`;
    const tile = s.tiles[i], y = tileYield(tile);
    const extras = [tile.river ? t('tile.river') : '', tile.bonus ? t(`bonus.${tile.bonus}` as StringKey) : ''].filter(Boolean).join(', ');
    const name = t(`terrain.${tile.t}` as StringKey) + (extras ? ` (${extras})` : '');
    const city = cityAt(s, i);
    const who = city && city.owner !== 0 ? `<p class="theirs"><b style="color:${css(s.players[city.owner].color)}">●</b> ${city.name}: ${s.players[city.owner].people}</p>` : '';
    const enter = TERRAIN[tile.t].land && TERRAIN[tile.t].move === 0 ? ` · ${t('tile.noEnter')}` : '';
    return `${big ? `<h2>${name}</h2>` : `<b>${name}</b>`}<p class="info">${t('tile.yield', { yield: yieldText(y) })}${enter}</p>${who}`;
  }

  // ================================================================ camera and input

  private lookAt(i: number, snap = false): void {
    const p = center(i, this.s!.w);
    this.goal.set(p.x, 0, p.z + 1.2);
    if (snap) this.target.copy(this.goal);
  }

  private resize(): void {
    const w = this.host.clientWidth || innerWidth, h = this.host.clientHeight || innerHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** The board point under a screen point (on the plane at tile height). */
  private boardPoint(x: number, y: number): THREE.Vector3 | null {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    const hit = new THREE.Vector3();
    return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.14), hit) ? hit : null;
  }

  private tileUnder(x: number, y: number): number {
    const p = this.boardPoint(x, y);
    return p && this.s ? tileAt(p.x, p.z, this.s.w, this.s.h) : -1;
  }

  private bindInput(): void {
    const cv = this.renderer.domElement;
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    cv.addEventListener('pointerdown', (e) => {
      if (!this.s) return;
      cv.setPointerCapture(e.pointerId);
      this.drag = { x: e.clientX, y: e.clientY, world: this.boardPoint(e.clientX, e.clientY), moved: false, button: e.button };
    });
    cv.addEventListener('pointermove', (e) => {
      this.mouse = { x: e.clientX, y: e.clientY, in: true };
      const d = this.drag;
      if (d && (d.moved || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6)) {
        d.moved = true;
        const now = this.boardPoint(e.clientX, e.clientY);
        if (d.world && now) {
          this.target.x += d.world.x - now.x;
          this.target.z += d.world.z - now.z;
          this.goal.copy(this.target);
          this.placeCamera();
        }
      }
    });
    cv.addEventListener('pointerup', (e) => {
      const d = this.drag;
      this.drag = null;
      if (!d || d.moved || !this.s || this.demo || this.hud.menuOpen) return;
      const i = this.tileUnder(e.clientX, e.clientY);
      if (d.button === 2) {
        // right click: go there at once
        const u = this.sel?.kind === 'unit' ? this.unit(this.sel.id) : undefined;
        if (u && i >= 0 && i !== u.at) {
          if (findPath(this.s, u, i)) this.go(u, i);
          else this.hud.toast(t('toast.noPath'), 2);
        }
        return;
      }
      this.clickTile(i);
    });
    cv.addEventListener('pointerleave', () => { this.mouse.in = false; });
    cv.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.distGoal = Math.max(7, Math.min(28, this.distGoal * (e.deltaY > 0 ? 1.12 : 0.89)));
    }, { passive: false });
    addEventListener('keydown', (e) => {
      this.held.add(e.key.length === 1 ? e.key.toLowerCase() : e.key);
      if (e.key === 'Escape') {
        if (this.hud.menuEscape()) return;
        if (this.pending) { this.pending = null; this.refresh(); return; }
        return this.pause();
      }
      if (this.hud.menuOpen || !this.s || this.demo) return;
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); this.endOrNext(); }
      else if (e.key === 'Tab') { e.preventDefault(); this.nextUnit(); }
      else if (e.key === 'b' || e.key === 'B') this.found();
      else if (e.key === 'f' || e.key === 'F') this.fortify();
      else if (e.key === 'z' || e.key === 'Z') this.wait();
    });
    addEventListener('keyup', (e) => this.held.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key));
    addEventListener('blur', () => this.held.clear());
  }

  private placeCamera(): void {
    const up = Math.sin(this.pitch) * this.dist, back = Math.cos(this.pitch) * this.dist;
    this.camera.position.set(this.target.x, up, this.target.z + back);
    this.camera.lookAt(this.target);
  }

  // ================================================================ the loop

  private frame(): void {
    requestAnimationFrame(() => this.frame());
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.time += dt;
    const s = this.s, b = this.board;
    if (s && b) {
      if (this.demo) this.goal.set(b.width / 2 + Math.sin(this.time * 0.04) * b.width * 0.3, 0, b.depth / 2 + 2);
      // pan with keys
      const k = this.held, sp = this.dist * 0.9 * dt;
      let dx = 0, dz = 0;
      if (k.has('a') || k.has('ArrowLeft')) dx -= 1;
      if (k.has('d') || k.has('ArrowRight')) dx += 1;
      if (k.has('w') || k.has('ArrowUp')) dz -= 1;
      if (k.has('s') || k.has('ArrowDown')) dz += 1;
      if (dx || dz) {
        this.goal.x += dx * sp;
        this.goal.z += dz * sp;
      }
      this.goal.x = Math.max(0, Math.min(b.width, this.goal.x));
      this.goal.z = Math.max(0, Math.min(b.depth + 2, this.goal.z));
      if (!this.drag?.moved) this.target.lerp(this.goal, Math.min(1, dt * 7));
      this.dist += (this.distGoal - this.dist) * Math.min(1, dt * 8);
      this.placeCamera();

      b.update(dt, this.time);
      const selId = this.sel?.kind === 'unit' ? this.sel.id : -1;
      for (const u of s.units) {
        const v = this.units.get(u.id);
        if (!v) continue;
        v.update(dt, this.time, u.id === selId);
        if (!v.moving) {
          const want = this.spot(u);
          if (v.group.position.distanceToSquared(want) > 1e-4) v.group.position.lerp(want, Math.min(1, dt * 10));
        }
      }
      for (const v of this.cities.values()) v.update(this.time);
      if (this.autoNext > 0) {
        this.autoNext -= dt;
        if (this.autoNext <= 0) {
          const u = selId >= 0 ? this.unit(selId) : undefined;
          if (!u || u.moves <= 0 || u.goal >= 0) this.nextUnit();
        }
      }
      this.hoverTip();
      this.placeTags();
    }
    this.renderer.render(this.scene, this.camera);
  }

  private hoverTip(): void {
    const tip = this.hud.tip;
    const i = this.mouse.in && !this.drag?.moved && !this.hud.menuOpen ? this.tileUnder(this.mouse.x, this.mouse.y) : -1;
    if (i !== this.hover) {
      this.hover = i;
      this.board!.setHover(i);
      if (i >= 0) tip.innerHTML = this.tileHtml(i);
    }
    tip.hidden = i < 0;
    if (i >= 0) {
      tip.style.left = `${this.mouse.x + 18}px`;
      tip.style.top = `${this.mouse.y + 14}px`;
    }
  }

  private placeTags(): void {
    const s = this.s!, r = this.renderer.domElement.getBoundingClientRect();
    const v = new THREE.Vector3();
    for (const c of s.cities) {
      const tag = this.cityTags.get(c.id);
      if (!tag) continue;
      const show = !!s.players[0].seen[c.at];
      v.copy(this.board!.top(c.at)).setY(0.95).project(this.camera);
      const on = show && v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1;
      tag.hidden = !on;
      if (on) tag.style.transform = `translate(${(v.x * 0.5 + 0.5) * r.width}px, ${(-v.y * 0.5 + 0.5) * r.height}px) translate(-50%, -100%)`;
    }
  }

  // ================================================================ for tests

  private expose(): void {
    (window as unknown as { __bp: unknown }).__bp = {
      state: () => this.s,
      start: (seed: number) => this.start(null, seed),
      sel: () => this.sel,
      pending: () => this.pending,
      menuOpen: () => this.hud.menuOpen,
      /** Screen position of a tile's middle (for clicking it). */
      screenOf: (i: number) => {
        this.placeCamera();
        this.camera.updateMatrixWorld();
        const r = this.renderer.domElement.getBoundingClientRect();
        const v = this.board!.top(i).project(this.camera);
        return { x: r.left + (v.x * 0.5 + 0.5) * r.width, y: r.top + (-v.y * 0.5 + 0.5) * r.height };
      },
      lookAt: (i: number) => this.lookAt(i, true),
      endTurn: () => this.doEndTurn(),
      tileUnder: (x: number, y: number) => this.tileUnder(x, y),
    };
  }
}
