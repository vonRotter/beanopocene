// The game on screen: the board and pieces in three.js, the HTML layer, and the player's input, around the rules in
// src/rules. Saves go to the Couch profile (src/couch.ts).

import * as THREE from 'three';
import { couch, couchProfile, PLAYER_COLORS, storeGet, storeSet } from './couch';
import { doneIn, tellIsland } from './island';
import { Board } from './render/board';
import { Life } from './render/life';
import { Puff, UnitView } from './render/pieces';
import { CityView } from './render/town';
import { gardenerJob, worldTurn, yourTurnEnds } from './rules/ai';
import { answerAsk, ASK_N, threatens } from './rules/asks';
import { landOwners } from './rules/borders';
import { defenderAt, fight, inRange, isFighter, isThrow, oddsOf, winChance, type Fight } from './rules/combat';
import {
  addMood, atWar, dealAnswer, declareWar, declinePact, endDeal, hasPact, makeDeal, makePact, makePeace, moodWord, pactAnswer, peaceAnswer,
  power, remember, stance,
} from './rules/diplomacy';
import { cityFootprint, footprint } from './rules/planet';
import { changedLand, hasProject, isProject, PROJECT_KINDS, SUNROOF_HEAL, type ProjectKind } from './rules/projects';
import { capitalsHeld, CARE_HEALTH, isWonder, LAST_TURN, PROJECT_POINTS, scoreOf, wonderCity, WONDER_KINDS, wondersOpen, type WonderKind } from './rules/wonders';
import type { BuildingKind } from './rules/buildings';
import {
  costFor, droneTiles, gardenWaiting, passengers, retireFactory, upgrade, upgradeCost, upgradeOf, upgradeProblem, buildOptions, cityAt, cityWork, findPath, foundCity, foundProblem, ideasPerTurn, idleCities, isStalk, isUnit, paceOf, jobProblem, JOB_TURNS, jobTurns, cityTileYield, RIVALS,
  maxMoves, met, migrate, needFor, newGame, pathTurns, reachable, setResearch, startJob, surplus, turnsToBuild, turnsToGrow, turnsToLearn,
  unitsAt, vision, waiting, walkToGoal, type TurnEvent,
} from './rules/game';
import { center, neighbors, tileAt, tileDist, within } from './rules/hex';
import type { AskCtx, AskId, BuildId, City, GameState, Level } from './rules/state';
import { ageOf, AGES, available, TECH_IDS, TECHS, type Job, type TechId } from './rules/techs';
import { BONUS, PLACE, PLACE_HEALTH, TERRAIN, type PlaceId } from './rules/terrain';
import { isBoat, UNITS, type Unit } from './rules/units';
import { hasString, t, the, yieldText, type StringKey } from './strings';
import { css, div, Hud } from './ui/hud';
import { musicOn, player, setMusic } from './ui/music';
import { setSound, sfx, soundOn } from './ui/sound';
import { drawWorld } from './ui/worldmap';
import { noteWin, readWins } from './record';
import { FOLKS, folkOf, iceLeft, THAW_TURN, WAY_SEEDER, worldOf, WORLDS, WORN_HEALTH, type FolkId, type WorldId } from './rules/worlds';
import {
  FIND_IDEAS, CAMP_IDEAS, FIND_WORK, findAt, giantChance, HOARD, KIND_HEAL, nearestCity, needsCity, openFind, openProblem, seedSpots, SIGHT_IDEAS,
  TOWER_SIGHT, unseenFinds, wakeGiant, type Choice, type Find,
} from './rules/finds';
import { attackOf, learnSkill, picksOf, SKILLS, STEADY, starsOf, has as hasSkill } from './rules/vets';
import { oddsOf as odds } from './rules/combat';
import { Finds } from './render/finds';
import { PAGES, pagesRead, readPage, seaTold, tellSea } from './story';
import {
  CARGOES, harbourFor, NETS_GROW, NETS_HARM, openRoute, RAFT_IDEAS, REEF_HEAL, ROUTE_FAR, ROUTE_NEAR, routeHome, routeStopped, routeWith, seaAt, seaHome, seaMark,
  seaProblem, seaWorld, SHOAL_FISH, shoalSpots, useSea, WRECK_WORK, type Cargo, type SeaPlace, type SeaUse,
} from './rules/sea';
import { Sea } from './render/sea';
import { Stalks } from './render/stalk';
import {
  GUESTS, growthFrom, guests, HEIGHTS, heightOf, LEAVES, lightAt, MOON, OWN_WORK, pickDue, pickStalk, SNEEZE, SOUP, STALK_PICKS, stalkOf, TIPTOE, TIPTOE_UP, type Stalk, type StalkPick,
} from './rules/stalk';
import { Pad, type PadHost } from './ui/pad';
import { HELP, helpDid, helpNext, helpNow, helpOn, type HelpDo } from './help';

const SAVE = 'beanopocene.save';
/** Whether a new game starts with Sprout's help (the last choice, kept per profile). */
const HELP_PREF = 'beanopocene.help';
/** The world and the people of the last new game (kept per profile). */
const WORLD_PREF = 'beanopocene.world', FOLK_PREF = 'beanopocene.folk';
/** Sprout, the advisor bean: a green bean with a leaf on top. */
const SPROUT_SVG = '<svg viewBox="0 0 64 72" aria-hidden="true">' +
  '<path d="M33 14 C 30 6 22 3 16 6 C 22 9 26 12 33 14 Z" fill="#5fbf4a" stroke="#2f6a2a" stroke-width="2"/>' +
  '<path d="M32 15 C 36 7 44 5 50 9 C 44 11 39 14 32 15 Z" fill="#7bd35f" stroke="#2f6a2a" stroke-width="2"/>' +
  '<ellipse cx="32" cy="43" rx="22" ry="27" fill="#8fd16a" stroke="#2f6a2a" stroke-width="2.5"/>' +
  '<ellipse cx="25" cy="38" rx="3.4" ry="4.4" fill="#2b2440"/><ellipse cx="39" cy="38" rx="3.4" ry="4.4" fill="#2b2440"/>' +
  '<circle cx="26.2" cy="36.6" r="1.2" fill="#fff"/><circle cx="40.2" cy="36.6" r="1.2" fill="#fff"/>' +
  '<path d="M25 49 Q 32 55 39 49" fill="none" stroke="#2b2440" stroke-width="2.5" stroke-linecap="round"/>' +
  '<ellipse cx="19" cy="47" rx="3.5" ry="2.2" fill="#f49a9a" opacity="0.6"/><ellipse cx="45" cy="47" rx="3.5" ry="2.2" fill="#f49a9a" opacity="0.6"/></svg>';
const SICK_SKY = new THREE.Color(0xa8a496);
const SICK_SUN = new THREE.Color(0xffdca8);

type Sel = { kind: 'unit'; id: number } | { kind: 'city'; id: number } | { kind: 'tile'; at: number } | null;
/** A planned move, or a planned attack ('fight'), walk into an empty city or onto beans that never fight ('walk'), or
 * an attack on a people at peace ('peace': the second click asks about war). */
type Pending = { to: number; path: number[]; attack?: 'fight' | 'walk' | 'peace' } | null;

/** How far south of a tile the camera aims when it looks at it. */
const LOOK_BACK = 1.2;

export class Game {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(36, 1, 0.1, 200);
  private readonly hud: Hud;
  private readonly sun: THREE.DirectionalLight;
  private readonly sky: THREE.HemisphereLight;
  /** The planet's health as the sky shows it (it follows the real one slowly). */
  private skyH = 100;
  private listenIn = 0;
  /** How much sea is in view (0 to 1), and the tile it was counted from. */
  private sea = 0;
  private seaAt = -1;
  /** The planet stage you were last told about. */
  private stageShown = 0;
  private s: GameState | null = null;
  private board: Board | null = null;
  private readonly units = new Map<number, UnitView>();
  private readonly cities = new Map<number, CityView>();
  private readonly cityTags = new Map<number, HTMLElement>();
  private sel: Sel = null;
  private pending: Pending = null;
  private readonly puffs: Puff[] = [];
  /** Birds, whales, smog, and what happens to the land. */
  private readonly life = new Life();
  /** Old places and great places on the board. */
  private readonly finds = new Finds();
  private readonly seaView = new Sea();
  private readonly stalks = new Stalks();
  /** The camera looks up along a beanstalk (its city, and for how long), or null. */
  private lookUp: { city: number; t: number; hold: number; done?: () => void } | null = null;
  private upNow = 0;
  /** How far away the camera was before it went close to look at something, or 0. */
  private distWas = 0;
  private readonly cityOwner = new Map<number, number>();
  /** Tiles you see right now (other peoples' units show only there). */
  private vis: Uint8Array = new Uint8Array(0);
  /** Rival messages and pickers waiting to be shown, one after another. */
  private readonly queue: (() => void)[] = [];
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
  private readonly pad: Pad;
  private autoNext = 0;
  /** The unit that just moved or fought, for autoNext (a unit you picked since then stays picked). */
  private autoFor = -1;
  /** The drifting world behind the title (not a game). */
  private demo = false;
  /** Sprout's bubble, and the step it shows (to play the little sound once per step). */
  private sprout!: HTMLElement;
  private sproutStep = -2;
  private newHelp = storeGet(HELP_PREF) !== 'off';
  private newWorld: WorldId = WORLDS.find((w) => w === storeGet(WORLD_PREF)) ?? 'garden';
  private newFolk: FolkId = FOLKS.find((f) => f === storeGet(FOLK_PREF)) ?? 'bean';

  constructor(private readonly host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.append(this.renderer.domElement);
    this.scene.background = new THREE.Color(0x9fd8f5);
    this.scene.fog = new THREE.Fog(0x9fd8f5, 200, 400);
    this.sky = new THREE.HemisphereLight(0xd8ecff, 0x8a7a5a, 1.5);
    this.scene.add(this.sky);
    this.sun = new THREE.DirectionalLight(0xfff2dc, 2.2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -34; sc.right = 34; sc.top = 24; sc.bottom = -24; sc.near = 1; sc.far = 90;
    this.sun.shadow.bias = -0.0008;
    this.scene.add(this.sun, this.sun.target, this.life.group, this.finds.group, this.seaView.group, this.stalks.group);
    this.hud = new Hud(host);
    this.sprout = div('sprout', this.hud.root);
    this.sprout.hidden = true;
    this.hud.endBtn.addEventListener('click', () => this.endOrNext());
    this.bindInput();
    this.pad = new Pad(this.hud.root, this.hud.menuRoot, this.padHost());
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
    if (saved) tellIsland(doneIn(saved)); // what an earlier save shows
    const items = [];
    if (saved) items.push({ label: t('title.continue', { turn: saved.turn }), cls: 'primary', act: () => this.start(saved) });
    items.push({ label: t('title.new'), cls: saved ? '' : 'primary', act: () => (saved ? this.confirmNew() : this.showLevels()) });
    if (couch?.back) items.push({ label: t('title.back'), cls: 'small', act: () => this.backToIsland() });
    this.hud.menu({ cls: 'title', title: t('title.name'), html: `<p class="tag">${t('title.tag')}</p><p class="early">${t('title.early')}</p>`, items });
  }

  private confirmNew(): void {
    this.hud.menu({
      title: t('title.new'), html: `<p>${t('title.newSure')}</p>`, back: () => this.showTitle(),
      items: [{ label: t('title.yes'), cls: 'primary', act: () => this.showLevels() }, { label: t('title.no'), act: () => this.showTitle() }],
    });
  }

  /** New game: which world and people, how strong the rivals are, and whether Sprout helps. */
  private showLevels(): void {
    const lv = (l: Level) => ({
      label: `<b>${t(`level.${l}` as StringKey)}</b><span>${t(`level.${l}Info` as StringKey)}</span>`,
      cls: `level ${l}${l === 'normal' ? ' primary' : ''}`,
      act: () => this.start(null, undefined, l, this.newHelp, this.newWorld, this.newFolk),
    });
    this.hud.menu({
      cls: 'levels', title: t('level.title'), back: () => this.showTitle(),
      html: `<div class="picks"><button data-pick="world"><small>🌍 ${t('level.world')}</small><b>${t(`world.${this.newWorld}` as StringKey)}</b></button>` +
        `<button data-pick="folk"><small>🫘 ${t('level.folk')}</small><b>${t(`folk.${this.newFolk}` as StringKey)}</b></button></div><p>${t('level.ask')}</p>`,
      items: [
        lv('easy'), lv('normal'), lv('hard'),
        { label: t(this.newHelp ? 'level.helpYes' : 'level.helpNo'), cls: `toggle${this.newHelp ? ' on' : ''}`, act: () => {
          this.newHelp = !this.newHelp;
          storeSet(HELP_PREF, this.newHelp ? 'on' : 'off');
          this.showLevels();
          this.hud.menuRoot.querySelector<HTMLElement>('.toggle')?.focus();
        } },
        { label: t('level.back'), cls: 'small', act: () => this.showTitle() },
      ],
    });
    this.hud.menuRoot.querySelector('[data-pick="world"]')!.addEventListener('click', () => this.pickWorld());
    this.hud.menuRoot.querySelector('[data-pick="folk"]')!.addEventListener('click', () => this.pickFolk());
  }

  /** The kinds of world, each with a small map. */
  private pickWorld(): void {
    const won = readWins().worlds;
    const info = (w: WorldId) => t(`world.${w}Info` as StringKey, { turn: THAW_TURN, h: WORN_HEALTH });
    this.hud.menu({
      cls: 'choose worlds', title: t('world.title'), html: `<p>${t('world.ask')}</p>`, back: () => this.showLevels(),
      items: [
        ...WORLDS.map((w) => ({
          label: `<canvas></canvas><b>${t(`world.${w}` as StringKey)}</b><span>${info(w)}</span>${this.wonText(won[w])}`,
          cls: `one ${w}${w === this.newWorld ? ' on' : ''}`,
          act: () => { this.newWorld = w; storeSet(WORLD_PREF, w); this.showLevels(); },
        })),
        { label: t('level.back'), cls: 'small', act: () => this.showLevels() },
      ],
    });
    const colors = [PLAYER_COLORS[couchProfile()?.colorIndex ?? 3] ?? 0x4cc9f0, ...RIVALS.map((r) => r.color)];
    this.hud.menuRoot.querySelectorAll('canvas').forEach((cv, k) => drawWorld(cv, WORLDS[k], colors));
    this.hud.menuRoot.querySelector<HTMLElement>('.one.on')?.focus();
  }

  /** The peoples you can lead: what each is good and bad at. */
  private pickFolk(): void {
    const won = readWins().folks;
    this.hud.menu({
      cls: 'choose folks', title: t('folk.title'), html: `<p>${t('folk.ask')}</p>`, back: () => this.showLevels(),
      items: [
        ...FOLKS.map((f) => {
          const bad = t(`folk.${f}Bad` as StringKey);
          return {
            label: `<b>${t(`folk.${f}` as StringKey)}</b><span class="good">${t(`folk.${f}Good` as StringKey, { seeder: WAY_SEEDER })}</span>` +
              `${bad ? `<span class="bad">${bad}</span>` : ''}${this.wonText(won[f])}`,
            cls: `one ${f}${f === this.newFolk ? ' on' : ''}`,
            act: () => { this.newFolk = f; storeSet(FOLK_PREF, f); this.showLevels(); },
          };
        }),
        { label: t('level.back'), cls: 'small', act: () => this.showLevels() },
      ],
    });
    this.hud.menuRoot.querySelector<HTMLElement>('.one.on')?.focus();
  }

  private wonText(l: Level | undefined): string {
    return l ? `<em>${t('win.wonOn', { level: t(`level.${l}` as StringKey) })}</em>` : '';
  }

  private pause(): void {
    if (!this.s || this.demo) return;
    const items = [
      { label: t('pause.resume'), cls: 'primary', act: () => this.hud.closeMenu() },
      { label: t('pause.controls'), act: () => this.showControls(() => this.pause()) },
      { label: t('pause.story', { n: pagesRead(), all: PAGES }), act: () => this.showStory(() => this.pause()) },
      { label: t(this.s.help >= 0 ? 'pause.helpOn' : 'pause.helpOff'), act: () => { this.toggleHelp(); this.pause(); } },
      { label: t(soundOn() ? 'pause.soundOn' : 'pause.soundOff'), act: () => { this.toggleSound(); this.pause(); } },
      { label: t(musicOn() ? 'pause.musicOn' : 'pause.musicOff'), act: () => { setMusic(!musicOn()); sfx('click'); this.pause(); } },
      { label: t('pause.title2'), act: () => { this.save(); this.showTitle(); } },
    ];
    if (couch?.back) items.push({ label: t('pause.back'), act: () => this.backToIsland() });
    // which world and people this game is, with what the people is good and bad at
    const folk = folkOf(this.s, 0) ?? 'bean', bad = t(`folk.${folk}Bad` as StringKey);
    const html = `<p class="now"><b>🌍 ${t(`world.${worldOf(this.s)}` as StringKey)}</b> · <b>🫘 ${t(`folk.${folk}` as StringKey)}</b><br>` +
      `<span>${t(`folk.${folk}Good` as StringKey, { seeder: WAY_SEEDER })}${bad ? ` ${bad}` : ''}</span></p>`;
    this.hud.menu({ cls: 'pause', title: t('pause.title'), html, items, back: () => this.hud.closeMenu() });
  }

  private toggleHelp(): void {
    const s = this.s!;
    if (s.help >= 0) s.help = -1;
    else helpOn(s);
    this.save();
    this.refresh();
  }

  private toggleSound(): void {
    setSound(!soundOn());
    this.hud.toast(t(soundOn() ? 'toast.soundOn' : 'toast.soundOff'), 1.6);
    sfx('click');
  }

  /** Tells the music and the sounds of nature what things are like now (a few times a second). */
  private listen(dt: number): void {
    this.listenIn -= dt;
    if (this.listenIn > 0) return;
    this.listenIn = 0.2;
    const s = this.s!, me = s.players[0], health = this.demo ? 100 : this.skyH;
    // how much of what you look at is sea
    const at = tileAt(this.target.x, this.target.z, s.w, s.h);
    if (at >= 0 && at !== this.seaAt) {
      const near = within(at, 4, s.w, s.h);
      this.seaAt = at;
      this.sea = near.filter((i) => me.seen[i] && !TERRAIN[s.tiles[i].t].land).length / near.length;
    }
    const war = !this.demo && s.players.some((p) => p.id !== 0 && p.alive && atWar(s, 0, p.id));
    player.update({ age: ageOf(me.known), health, war }, { sea: this.sea, health });
  }

  // ---------------------------------------------------------------- Sprout's help

  /** The player did something Sprout may have asked for. */
  private helpDo(what: HelpDo): void {
    if (this.s && !this.demo && helpDid(this.s, what)) {
      this.save();
      if (this.s.help < 0) this.hud.toast(`🌱 ${t('sprout.done')}`, 5);
    }
  }

  /** Shows Sprout's bubble for the step now (or hides it), and makes the thing to press glow. */
  private showHelp(): void {
    const s = this.s;
    for (const el of this.hud.root.querySelectorAll('.glow')) el.classList.remove('glow');
    const step = s && !this.demo && s.players[0].alive ? helpNow(s) : null;
    if (!step) {
      this.sprout.hidden = true;
      this.sproutStep = -2;
      return;
    }
    if (this.sproutStep !== s!.help) {
      this.sproutStep = s!.help;
      sfx('sprout');
      const ok = !step.wait || step.ok;
      this.sprout.innerHTML =
        `<div class="face">${SPROUT_SVG}</div><div class="said"><b>${t('sprout.name')}</b><p>${t(`help.${step.id}` as StringKey)}</p>` +
        `<div class="row">${ok ? `<button class="ok">${t('sprout.ok')}</button>` : ''}<button class="skip">${t('sprout.skip')}</button>` +
        `<span class="n">${s!.help + 1} / ${HELP.length}</span></div></div>`;
      this.sprout.querySelector('.ok')?.addEventListener('click', () => {
        helpNext(s!);
        this.save();
        if (s!.help < 0) this.hud.toast(`🌱 ${t('sprout.done')}`, 5);
        this.refresh();
      });
      this.sprout.querySelector('.skip')?.addEventListener('click', () => {
        s!.help = -1;
        this.save();
        this.hud.toast(`🌱 ${t('sprout.off')}`, 6);
        this.refresh();
      });
    }
    this.sprout.hidden = false;
    if (step.glow) for (const el of this.hud.root.querySelectorAll(step.glow)) el.classList.add('glow');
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
      return migrate(JSON.parse(raw));
    } catch {
      return null;
    }
  }

  private save(): void {
    if (!this.s || this.demo) return;
    storeSet(SAVE, JSON.stringify(this.s));
    tellIsland(doneIn(this.s));
    noteWin(this.s);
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
  start(saved: GameState | null, seed = Math.floor(Math.random() * 1e9), level: Level = 'normal', help = false, world: WorldId = 'garden', folk: FolkId = 'bean'): void {
    this.hud.closeMenu();
    this.demo = false;
    this.distGoal = 15;
    const prof = couchProfile();
    const color = PLAYER_COLORS[prof?.colorIndex ?? 3] ?? 0x4cc9f0;
    this.s = saved ?? newGame(seed, { leader: prof?.name || couch?.name || '', color }, level, help, world, folk);
    this.sproutStep = -2;
    this.queue.length = 0;
    this.build();
    this.known = new Set(met(this.s));
    this.skyH = this.s.health;
    this.stageShown = this.s.stage;
    this.save();
    const first = waiting(this.s)[0] ?? this.s.units.find((u) => u.owner === 0);
    const home = first?.at ?? this.s.cities.find((c) => c.owner === 0)?.at ?? this.s.starts[0];
    this.lookAt(home, true);
    if (first) this.selectUnit(first, false);
    this.refresh();
    // Sprout shows the controls one step at a time; without Sprout, the whole list comes up once
    if (!saved && this.s.help < 0) this.hud.toast(t('controls.body'), 9);
    if (!this.s.players[0].alive) this.gameOver();
    // a choice the beanstalk was waiting for when the game was closed
    this.askStalk();
  }

  /** (Re)builds the board and pieces for the current game. */
  private build(): void {
    this.stalks.clear();
    this.stalks.endParty();
    this.lookUp = null;
    this.upNow = 0;
    if (this.board) {
      this.scene.remove(this.board.group);
      this.board.dispose();
    }
    for (const v of this.units.values()) this.scene.remove(v.group);
    for (const v of this.cities.values()) {
      this.scene.remove(v.group);
      v.dispose();
    }
    this.units.clear();
    this.cities.clear();
    this.cityOwner.clear();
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
    // beans in a boat sit on it, in front of whoever steers
    if (u.aboard >= 0) {
      const crew = unitsAt(s, u.at).filter((o) => o.aboard === u.aboard).sort((a, b) => a.id - b.id);
      const seat = [[0, 0.12], [0.16, 0.28], [-0.16, 0.28]][Math.min(crew.indexOf(u), 2)];
      return p.add(new THREE.Vector3(seat[0], 0.06, seat[1]));
    }
    const here = unitsAt(s, u.at).filter((o) => o.aboard < 0).sort((a, b) => a.id - b.id);
    const k = here.indexOf(u);
    const inCity = !!cityAt(s, u.at);
    const offs = inCity ? [[0, 0.62], [0.42, 0.45], [-0.42, 0.45], [0.66, 0.2], [-0.66, 0.2]] : [[0, 0.05], [0.26, 0.22], [-0.26, 0.22], [0.26, -0.18], [-0.26, -0.18]];
    const [dx, dz] = offs[Math.min(k, offs.length - 1)];
    // in front of an old place or a great one, not inside it
    const front = !inCity && (s.tiles[u.at].place || s.finds?.some((f) => f.at === u.at)) ? 0.5
      : isBoat(u) && seaMark(s, u.at) ? 0.5 : 0;
    return p.add(new THREE.Vector3(dx, 0, dz + front));
  }

  /** Makes pieces match the state (new units and cities, gone ones, sizes, positions). */
  private sync(snap = false): void {
    const s = this.s!, seen = s.players[0].seen;
    this.vis = this.demo ? new Uint8Array(seen) : vision(s, 0);
    this.board!.setWear();
    this.life.show(s, this.board!);
    this.finds.show(s, this.board!);
    this.seaView.show(s, this.board!);
    this.stalks.show(s, this.board!, snap || this.demo);
    for (const [id, v] of this.units) {
      if (!s.units.some((u) => u.id === id)) {
        this.scene.remove(v.group);
        this.units.delete(id);
      }
    }
    for (const u of s.units) {
      let v = this.units.get(u.id);
      const shown = u.owner === 0 || !!this.vis[u.at];
      if (v && v.kind !== u.kind) {
        // upgraded: a new look
        this.scene.remove(v.group);
        this.units.delete(u.id);
        v = undefined;
      }
      if (!v) {
        v = new UnitView(u.id, u.kind, s.players[u.owner].color);
        this.units.set(u.id, v);
        this.scene.add(v.group);
        v.place(this.spot(u));
      } else if (snap && !v.moving) v.place(this.spot(u));
      else if (v.tile >= 0 && v.tile !== u.at && u.owner !== 0) {
        // a rival moved: hop there when you can see it, else just be there
        if (shown && v.group.visible) v.hopTo([this.spot(u)]);
        else v.place(this.spot(u));
      }
      v.tile = u.at;
      v.setHp(u.hp);
      v.setStars(starsOf(u), u.owner === 0 && picksOf(u) > 0);
      v.setRiding(u.aboard >= 0);
      v.group.visible = shown;
    }
    for (const c of s.cities) {
      let v = this.cities.get(c.id);
      if (v && this.cityOwner.get(c.id) !== c.owner) {
        // taken: new colours
        this.scene.remove(v.group);
        v.dispose();
        this.cities.delete(c.id);
        v = undefined;
      }
      if (!v) {
        v = new CityView(c.id, s.players[c.owner].color, c.capital);
        v.group.position.copy(this.board!.top(c.at));
        this.cities.set(c.id, v);
        this.scene.add(v.group);
        this.cityOwner.set(c.id, c.owner);
        if (!this.cityTags.has(c.id)) {
          const tag = document.createElement('div');
          tag.className = 'citytag';
          tag.addEventListener('click', () => this.clickTile(c.at));
          this.hud.labels.append(tag);
          this.cityTags.set(c.id, tag);
        }
      }
      v.show(s, c, this.board!, { roofs: hasProject(s, c.owner, 'sunroofs'), catchers: hasProject(s, c.owner, 'smokecatch'), bloom: s.health >= CARE_HEALTH });
      v.group.visible = !!seen[c.at];
      const tag = this.cityTags.get(c.id)!;
      const build = c.owner === 0 && c.build ? `<span class="tb">${this.buildName(c.build)}${c.build === 'stalk' ? '' : ` · ${this.turnsText(turnsToBuild(s, c))}`}</span>` : c.owner === 0 ? `<span class="tb idle">?</span>` : '';
      tag.innerHTML = `<span class="sz" style="background:${css(s.players[c.owner].color)}">${c.size}</span><span class="nm">${c.name}</span>${build}`;
      tag.classList.toggle('mine', c.owner === 0);
    }
    for (const [id, v] of this.cities) {
      if (!s.cities.some((c) => c.id === id)) {
        this.scene.remove(v.group);
        v.dispose();
        this.cities.delete(id);
        this.cityTags.get(id)?.remove();
        this.cityTags.delete(id);
      }
    }
    // the land gives way to the towns (the ones you have seen)
    this.board!.setTowns(s.cities.filter((c) => seen[c.at]).flatMap((c) => {
      const p = this.board!.top(c.at);
      return this.cities.get(c.id)!.spots.map((o) => ({ x: p.x + o.x, z: p.z + o.z, r: o.r }));
    }));
    this.board!.setBorders(landOwners(s), s.players.map((p) => p.color), seen);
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
    // a second click on the planned tile goes (or attacks)
    if (su && this.pending?.to === i) return this.pending.attack ? this.attack(su, i) : this.go(su, i);
    // another people's beans or city, with one of your units picked: plan an attack (or a walk to it)
    const theirs = this.vis[i] && unitsAt(s, i).some((u) => u.owner !== 0);
    if (su && (theirs || (city && city.owner !== 0))) {
      if (isFighter(su)) return this.planAttack(su, i);
      // a unit that never fights: just show what is there
      this.sel = { kind: 'tile', at: i };
      this.pending = null;
      return this.refresh();
    }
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

  /** Plans an attack on tile i, or a walk next to it when it is out of reach. */
  private planAttack(u: Unit, i: number): void {
    const s = this.s!, b = this.board!;
    const city = cityAt(s, i);
    const owner = unitsAt(s, i).find((x) => x.owner !== 0)?.owner ?? city!.owner;
    if (!atWar(s, 0, owner)) {
      this.pending = { to: i, path: [], attack: 'peace' };
      b.showPath([]);
      return this.refresh(false);
    }
    const guarded = !!defenderAt(s, i, 0);
    if (u.moves > 1e-6 && (guarded ? inRange(s, u, i) : findPath(s, u, i)?.length === 1)) {
      this.pending = { to: i, path: [], attack: guarded ? 'fight' : 'walk' };
      b.showPath([]);
      return this.refresh(false);
    }
    // out of reach: walk to the best tile next to it
    let best: number[] | null = null;
    if (guarded) {
      for (const j of neighbors(i, s.w, s.h)) {
        const path = j === u.at ? [] : findPath(s, u, j);
        if (path && (!best || path.length < best.length)) best = path;
      }
    } else best = findPath(s, u, i);
    if (best?.length) return this.plan(u, best.at(-1)!, best);
    this.hud.toast(u.moves > 1e-6 ? t('toast.noPath') : t('unit.noMoves'), 2);
  }

  /** Carries out a planned attack (or walk-in), or asks about war first. */
  private attack(u: Unit, i: number): void {
    const s = this.s!, kind = this.pending?.attack;
    this.pending = null;
    if (kind === 'peace') {
      const owner = unitsAt(s, i).find((x) => x.owner !== 0)?.owner ?? cityAt(s, i)!.owner;
      return this.askWar(owner, () => this.planAttack(u, i));
    }
    if (kind === 'walk') return this.go(u, i);
    const f = fight(s, u, i);
    if (!f) return this.refresh();
    this.showFight(f);
    this.fightToast(f);
    if (f.star !== undefined) this.starSoon(f.star);
    this.afterMoves();
    this.save();
    this.autoNext = 0.9;
    this.autoFor = u.id;
    this.refresh();
  }

  /** The attacker jumps at the tile; the loser runs off in a puff of dust. */
  private showFight(f: Fight): void {
    const b = this.board!;
    const mine = f.attacker.owner === 0 ? f.won : f.defender.owner === 0 ? !f.won : null;
    if (mine !== null) sfx(mine ? 'won' : 'lost');
    else if (this.vis[f.at]) sfx('hit');
    const av = this.units.get(f.attacker.id);
    if (av && (f.attacker.owner === 0 || this.vis[f.from])) av.lunge(b.top(f.at));
    const lostAt = f.won ? (f.defender.hp <= 0 ? f.at : -1) : f.thrown ? -1 : f.from;
    if (lostAt >= 0 && (f.attacker.owner === 0 || f.defender.owner === 0 || this.vis[lostAt])) {
      const p = new Puff(b.top(lostAt));
      this.puffs.push(p);
      this.scene.add(p.group);
    }
  }

  private puff(at: THREE.Vector3): void {
    const p = new Puff(at);
    this.puffs.push(p);
    this.scene.add(p.group);
  }

  private fightToast(f: Fight): void {
    const s = this.s!;
    const mineA = f.attacker.owner === 0;
    if (!mineA && f.defender.owner !== 0) return;
    const other = s.players[mineA ? f.defender.owner : f.attacker.owner];
    const vars = {
      unit: t(`unit.${mineA ? f.attacker.kind : f.defender.kind}` as StringKey),
      enemy: t(`unit.${mineA ? f.defender.kind : f.attacker.kind}` as StringKey),
      people: the(other.people),
    };
    const key = mineA ? (f.won ? 'fight.won' : f.thrown ? 'fight.hit' : 'fight.lost') : f.won ? 'fight.beaten' : f.thrown ? 'fight.hurt' : 'fight.held';
    this.hud.toast(`<b style="color:${css(other.color)}">●</b> ${t(key as StringKey, vars)}`, 4.5);
  }

  /** Asks before a war: you start it, everyone remembers. */
  private askWar(owner: number, then: () => void): void {
    const p = this.s!.players[owner];
    this.hud.menu({
      title: t('war.title', { people: the(p.people) }),
      html: `<p>${t('war.body', { leader: p.leader })}${routeWith(this.s!, 0, owner) ? ` ${t('war.route')}` : ''}</p>`,
      items: [
        { label: t('war.no'), cls: 'primary', act: () => { this.hud.closeMenu(); this.refresh(); } },
        { label: t('war.yes'), act: () => { this.hud.closeMenu(); declareWar(this.s!, owner, true); this.save(); this.sync(); then(); } },
      ],
      back: () => { this.hud.closeMenu(); this.refresh(); },
    });
  }

  /** Sends a unit to a tile (over several turns if need be). */
  private go(u: Unit, to: number): void {
    const s = this.s!;
    u.goal = to;
    const before = u.at;
    const ev: TurnEvent[] = [];
    const steps = walkToGoal(s, u, ev);
    this.pending = null;
    if (steps.length) {
      this.animate(u, before, steps);
      this.helpDo('move');
    }
    for (const e of ev) this.event(e);
    this.afterMoves();
    if (u.moves <= 0 || u.goal >= 0) {
      this.autoNext = 0.25 + steps.length * 0.24;
      this.autoFor = u.id;
    }
    this.refresh();
  }

  private animate(u: Unit, _from: number, steps: number[]): void {
    const v = this.units.get(u.id);
    if (!v) return;
    const pts = steps.map((i, k) => (k === steps.length - 1 ? this.spot(u) : this.board!.top(i)));
    v.hopTo(pts);
    if (u.owner === 0) sfx('hop');
  }

  /** After units moved: lift clouds, meet peoples, re-place the pieces. */
  private afterMoves(): void {
    const s = this.s!;
    this.board!.setSeen(s.players[0].seen);
    for (const id of met(s)) {
      if (this.known.has(id)) continue;
      this.known.add(id);
      const p = s.players[id];
      // on the Isles a canoe of theirs came by (nobody of yours is near them)
      const theirs = [...s.cities, ...s.units].filter((o) => o.owner === id).map((o) => o.at);
      const boat = worldOf(s) === 'islands' && !s.units.some((u) => u.owner === 0 && theirs.some((i) => tileDist(u.at, i, s.w) <= 4));
      this.hud.toast(`<b style="color:${css(p.color)}">●</b> ${t(boat ? 'toast.metByBoat' : 'toast.met', { people: the(p.people), leader: p.leader })}`, 6);
    }
    this.sync();
    this.tellSea();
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
    // a city clears its tile, and joins the roads next to it
    this.rebuildBoard();
    this.sync();
    this.afterMoves();
    this.hud.toast(t('toast.founded', { name: c.name }), 4);
    sfx('found');
    this.helpDo('found');
    this.save();
    this.selectCity(c);
  }

  private doUpgrade(): void {
    const u = this.sel?.kind === 'unit' ? this.unit(this.sel.id) : undefined;
    if (!u || !upgrade(this.s!, u)) return;
    // a new look: the old view goes, sync makes the new one
    const v = this.units.get(u.id);
    if (v) {
      this.scene.remove(v.group);
      this.units.delete(u.id);
    }
    this.puff(this.board!.top(u.at));
    this.hud.toast(t('toast.upgraded', { unit: t(`unit.${u.kind}` as StringKey) }));
    this.sync();
    this.refresh();
    this.save();
  }

  private fortify(): void {
    const u = this.sel?.kind === 'unit' ? this.unit(this.sel.id) : undefined;
    if (!u || u.job) return;
    u.fortified = !u.fortified;
    u.goal = -1;
    if (u.fortified) this.nextUnit();
    else this.refresh();
  }

  private wait(): void {
    const u = this.sel?.kind === 'unit' ? this.unit(this.sel.id) : undefined;
    if (!u || u.job) return;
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

  /** What the big button does now, in order: choose research, give an idle city a build, next unit, end the turn. */
  private nextNeed(): { kind: 'research' } | { kind: 'city'; city: City } | { kind: 'unit'; n: number } | { kind: 'end' } {
    const s = this.s!, me = s.players[0];
    const hasCity = s.cities.some((c) => c.owner === 0);
    if (hasCity && !me.research && available(me.known).length) return { kind: 'research' };
    const idle = idleCities(s)[0];
    if (idle) return { kind: 'city', city: idle };
    const n = waiting(s).length;
    return n ? { kind: 'unit', n } : { kind: 'end' };
  }

  private endOrNext(): void {
    if (!this.s || this.demo || this.hud.menuOpen) return;
    const need = this.nextNeed();
    if (need.kind === 'research') this.showResearch();
    else if (need.kind === 'city') {
      this.lookAt(need.city.at);
      this.selectCity(need.city);
    } else if (need.kind === 'unit') this.nextUnit();
    else this.doEndTurn();
  }

  private doEndTurn(): void {
    const s = this.s!;
    this.pending = null;
    this.helpDo('end');
    // the end of your turn: beans on the way somewhere take this turn's steps (so at the start of the next turn you see
    // where they are and can change their walk), Scouts explore, Gardeners pick their work
    const mine = yourTurnEnds(s, 0);
    for (const w of mine.walks) this.animate(w.unit, w.from, w.steps);
    // then the rivals act, and the world moves on
    const ev = [...mine.ev, ...worldTurn(s)];
    sfx('turn');
    // a farm, mine, road, or cleared forest you can see changes the board
    const changes = ['jobDone', 'dry', 'flood', 'storm', 'green', 'founded', 'thaw'];
    const seenNow = (i: number) => i >= 0 && !!s.players[0].seen[i];
    if (ev.some((e) => (changes.includes(e.kind) && e.at !== undefined && seenNow(e.at)) || e.tiles?.some(seenNow))) this.rebuildBoard();
    this.sync();
    for (const e of ev) this.event(e);
    this.afterMoves();
    this.save();
    if (!s.players[0].alive) return;
    this.hud.toast(`<b>${t('toast.turn', { turn: s.turn })}</b>`, 1.6);
    const next = waiting(s).sort((a, b) => a.id - b.id)[0];
    if (next) this.selectUnit(next);
    else this.clearSel();
    if (ev.some((e) => e.kind === 'learned' && e.owner === 0) && !s.players[0].research && available(s.players[0].known).length) {
      this.hud.toast(t('toast.chooseResearch'), 4);
      this.enqueue(() => this.showResearch());
    }
  }

  /** Rebuilds the board (after tiles changed), keeping the camera where it is. */
  private rebuildBoard(): void {
    const s = this.s!, old = this.board;
    this.board = new Board(s, old);
    if (old) {
      this.scene.remove(old.group);
      old.dispose();
    }
    this.scene.add(this.board.group);
    this.board.setSeen(s.players[0].seen, true);
  }

  // ---------------------------------------------------------------- messages, one after another

  private enqueue(show: () => void): void {
    this.queue.push(show);
    if (!this.hud.menuOpen) this.queue.shift()!();
  }

  /** Closes a menu and shows whatever waits next. */
  private menuDone(): void {
    this.hud.closeMenu();
    const next = this.queue.shift();
    if (next) next();
    else this.refresh();
  }

  /** A rival leader speaks (`more`: what follows from each answer, under the words). */
  private say(owner: number, text: string, items?: { label: string; cls?: string; act: () => void }[], more = ''): void {
    const p = this.s!.players[owner];
    this.enqueue(() => this.hud.menu({
      cls: 'speech',
      title: `<b class="dot" style="background:${css(p.color)}"></b>${p.leader}`,
      html: `<p class="who">${p.people}</p><p class="said">${text}</p>${more}`,
      items: items ?? [{ label: t('msg.ok'), cls: 'primary', act: () => this.menuDone() }],
      back: items ? undefined : () => this.menuDone(),
    }));
  }

  private event(e: TurnEvent): void {
    const s = this.s!;
    const P = (id: number | undefined) => s.players[id ?? 0];
    const dot = (id: number | undefined) => `<b style="color:${css(P(id).color)}">●</b> `;
    switch (e.kind) {
      case 'learned': {
        if (e.owner !== 0 || !e.tech) return;
        const tech = t(`tech.${e.tech}` as StringKey), list = this.opensText(e.tech);
        sfx('learned');
        this.hud.toast(list ? t('toast.learnedOpens', { tech, list }) : t('toast.learned', { tech }), 6);
        return;
      }
      case 'jobDone': {
        // a Gardener that keeps working goes on by itself: the board shows its work, no message
        if (e.owner !== 0 || !e.job || e.auto) return;
        const c = s.cities.find((x) => x.id === e.city);
        this.hud.toast(c && e.job === 'clear' ? t('jobDone.chop', { name: c.name, n: 10 }) : t(`jobDone.${e.job}` as StringKey));
        return;
      }
      case 'fight':
        if (e.fight) {
          this.showFight(e.fight);
          this.fightToast(e.fight);
          if (e.fight.star !== undefined) this.starSoon(e.fight.star);
        }
        return;
      case 'captured': {
        const c = s.cities.find((x) => x.id === e.city);
        if (!c) return;
        if (e.owner === 0) {
          this.hud.toast(`${dot(e.other)}<b>${t('toast.captured', { name: c.name })}</b>`, 5);
          sfx('won');
        }
        else if (e.other === 0) this.hud.toast(`${dot(e.owner)}<b>${t('toast.lostCity', { people: P(e.owner).people, name: c.name })}</b>`, 6);
        return;
      }
      case 'sentHome': {
        const unit = t(`unit.${e.unit}` as StringKey);
        if (e.owner === 0) this.hud.toast(`${dot(e.other)}${t('toast.ranHome', { unit, people: the(P(e.other).people) })}`, 4);
        else if (e.other === 0) this.hud.toast(`${dot(e.owner)}${t('toast.chasedHome', { enemy: unit, people: the(P(e.owner).people) })}`, 4);
        return;
      }
      case 'founded': {
        const c = s.cities.find((x) => x.id === e.city);
        if (c && s.players[0].seen[c.at]) this.hud.toast(`${dot(e.owner)}${t('toast.rivalFounded', { people: P(e.owner).people, name: c.name })}`, 4);
        return;
      }
      case 'gone':
        if (e.owner === 0) this.enqueue(() => this.gameOver());
        else this.hud.toast(`${dot(e.owner)}<b>${t('toast.gone', { people: P(e.owner).people })}</b>`, 6);
        return;
      case 'war': {
        // a war after a threat says why: you looked weak, it wanted your land, or you said no to it
        const key = e.why === 'weak' ? 'msg.war.2' : e.why === 'land' ? 'msg.war.land' : e.why === 'no' ? 'msg.war.no' : e.why === 'stalk' ? 'msg.war.stalk' : 'msg.war.1';
        sfx('war');
        this.say(e.owner!, t(key));
        return;
      }
      case 'threat':
        this.say(e.owner!, t(e.why === 'land' ? 'msg.threat.land' : e.why === 'stalk' ? 'msg.threat.stalk' : 'msg.threat', { people: the(P(e.owner).people) }));
        return;
      case 'backDown':
        this.say(e.owner!, t('msg.backDown'));
        return;
      case 'ask': {
        const r = e.owner!, a = stance(s, r).open;
        if (!a || a.id !== e.ask) return;
        this.showAsk(r, a);
        return;
      }
      case 'askDone': {
        const key = `ask.${e.ask}.${e.kept === undefined ? 'void' : e.kept ? 'kept' : 'broken'}`;
        if (hasString(key)) this.say(e.owner!, t(key as StringKey, { n: ASK_N[e.ask!] ?? 0 }));
        return;
      }
      case 'warn':
        this.say(e.owner!, t('msg.warn'));
        return;
      case 'pactOffer': {
        const r = e.owner!;
        this.say(r, t(r === 1 ? 'msg.pactOffer.1' : 'msg.pactOffer.2'), [
          { label: t('msg.pactYes'), cls: 'primary', act: () => { makePact(s, r); this.save(); this.menuDone(); } },
          { label: t('msg.pactNo'), act: () => { declinePact(s, r); this.save(); this.menuDone(); } },
        ]);
        return;
      }
      case 'wonder': {
        const c = s.cities.find((x) => x.id === e.city), wonder = t(`wonder.${e.wonder}` as StringKey);
        if (!c) return;
        if (e.owner === 0) {
          sfx('wonder');
          this.hud.toast(`🏛 <b>${t('toast.wonderMine', { name: c.name, wonder: the(wonder) })}</b>`, 7);
          const v = this.cities.get(c.id);
          if (v) for (let k = 0; k < 3; k++) this.puff(v.group.position.clone().add(new THREE.Vector3((k - 1) * 0.3, 0.2, 0)));
        } else this.wonderCard(e, c);
        return;
      }
      case 'wonderLost':
        // your city that lost the race: the rival's wonder card says so
        return;
      case 'wonderStarted': {
        if (e.owner === 0 || !e.wonder) return;
        if (e.wonder === 'garden') {
          this.say(e.owner!, t('msg.gardenStarted', { people: the(P(e.owner).people) }));
          return;
        }
        // a race you could still join (you know how to build it), from a people you have met
        if (!this.known.has(e.owner!) || !wondersOpen(s, 0).includes(e.wonder)) return;
        const wonder = the(t(`wonder.${e.wonder}` as StringKey));
        const racing = s.cities.find((x) => x.owner === 0 && x.build === e.wonder);
        const text = racing
          ? t('toast.wonderRace', { people: P(e.owner).people, wonder, name: racing.name, n: turnsToBuild(s, racing) })
          : t('toast.wonderStarted', { people: P(e.owner).people, wonder });
        this.hud.toast(`${dot(e.owner)}🏛 ${text}`, 8);
        return;
      }
      case 'find': {
        const f = s.finds?.find((x) => x.at === e.at), u = this.unit(e.who!);
        // (the bean hops there first)
        if (f && u) this.soon(() => this.showFind(u, f));
        return;
      }
      case 'findTaken':
        if (e.at !== undefined && this.vis[e.at]) this.hud.toast(`${dot(e.owner)}${t('find.taken', { people: P(e.owner).people, place: this.inside(t(`find.${e.find!}` as StringKey)) })}`, 6);
        return;
      case 'sea': {
        const p = s.sea?.find((x) => x.at === e.at), u = this.unit(e.who!);
        if (p && u) this.soon(() => this.showSeaPlace(u, p));
        return;
      }
      case 'seaTaken':
        if (e.at !== undefined && this.vis[e.at]) this.hud.toast(`${dot(e.owner)}${t('find.taken', { people: P(e.owner).people, place: this.inside(t(`sea.${e.sea!}` as StringKey)) })}`, 6);
        return;
      case 'route': {
        // (your own you opened yourself)
        const c = s.cities.find((x) => x.id === e.city), r = e.owner ? routeWith(s, 0, e.owner) : undefined;
        if (!c || c.owner !== 0 || !r) return;
        sfx('found');
        this.hud.toast(`${dot(e.owner)}⛵ <b>${t('toast.routeTheirs', { people: the(P(e.owner).people), city: c.name, n: ROUTE_FAR, what: r.cargo })}</b>`, 8);
        return;
      }
      case 'routeLost': {
        if (e.owner !== 0 && e.other !== 0) return;
        const r = e.owner === 0 ? e.other! : e.owner!;
        this.hud.toast(`⛵ ${r === 0 ? t('toast.routeLostMine') : t('toast.routeLost', { people: the(P(r).people) })}`, 7);
        return;
      }
      case 'sight':
        this.soon(() => this.showSight(e.at!, e.other ?? 0));
        return;
      case 'explored': {
        if (e.owner !== 0) return;
        const boat = !!e.unit && !!UNITS[e.unit].sea;
        const text = e.stop === 'met' && e.other !== undefined ? t(boat ? 'toast.exploreBoatMet' : 'toast.exploreMet', { people: the(P(e.other).people) }) : t(boat ? 'toast.exploreBoatDone' : 'toast.exploreDone');
        this.hud.toast(`🧭 <b>${text}</b>`, 8);
        return;
      }
      case 'stalkPlanted': {
        const c = s.cities.find((x) => x.id === e.city);
        if (!c) return;
        if (e.owner === 0) {
          sfx('wonder');
          this.enqueue(() => this.hud.menu({
            cls: 'stalk-msg', title: `🌱 ${t('stalk.title')}`, html: `<p>${t('stalk.planted', { name: c.name })}</p><p>${t('stalk.plantedHow')}</p>`,
            items: [{ label: t('msg.ok'), cls: 'primary', act: () => this.menuDone() }], back: () => this.menuDone(),
          }));
        } else this.say(e.owner!, t(`stalk.theirs.${e.owner === 1 ? 1 : 2}`));
        return;
      }
      case 'stalkUp': {
        const k = s.stalks?.find((x) => x.city === e.city);
        if (!k || e.n === 4) return; // (the moon: the victory card)
        if (e.owner === 0) this.askStalk();
        else this.hud.toast(`${dot(e.owner)}🌱 <b>${t(`stalk.up.${e.n}` as StringKey, { people: P(e.owner).people })}</b>`, 9);
        return;
      }
      case 'stalkStorm':
        if (e.owner === 0) this.hud.toast(`🌬 ${t('stalk.storm', { n: e.n! })}`, 6);
        return;
      case 'stalkTaken': {
        const c = s.cities.find((x) => x.id === e.city)!;
        sfx(e.owner === 0 ? 'wonder' : 'war');
        const text = e.owner === 0 ? t('stalk.takenMine', { name: c.name }) : t(e.other === 0 ? 'stalk.takenTheirs' : 'stalk.takenOther', { people: P(e.owner).people, name: c.name });
        this.hud.toast(`${dot(e.owner)}🌱 <b>${text}</b>`, 9);
        return;
      }
      case 'victory':
        if (e.how === 'climb') {
          // the camera follows the beans up to the moon, and then the card comes
          const k = s.stalks!.find((x) => x.owner === e.owner && x.grown >= MOON)!;
          this.enqueue(() => {
            if (e.owner === 0) sfx('victory');
            this.stalks.startParty();
            this.hud.menu({ cls: 'watch', title: '', items: [{ label: t('stalk.skip'), act: () => { if (this.lookUp) this.lookUp.hold = Math.min(this.lookUp.hold, this.lookUp.t); } }] });
            this.watchStalk(k, 10.5, () => this.showVictory());
          });
          return;
        }
        this.enqueue(() => {
          if (s.over?.player === 0) sfx('victory');
          this.showVictory();
        });
        return;
      case 'pactBroken':
        this.hud.toast(`<b>${t('toast.pactBroken')}</b>`, 6);
        return;
      case 'gardenWaits': {
        const h = Math.round(s.health);
        if (e.owner === 0) {
          this.enqueue(() => this.hud.menu({
            cls: 'planet-msg garden-msg', title: `🌷 ${t('wonder.garden')}`,
            html: `<p>${t('garden.waits', { h, who: t('garden.waitsYou') })}</p><p>${t('garden.waitsHow')}</p><p class="small">${this.paceText()}</p>`,
            items: [
              { label: t('msg.ok'), cls: 'primary', act: () => this.menuDone() },
              { label: t('planet.title'), act: () => { this.hud.closeMenu(); this.showPlanet(); } },
            ],
            back: () => this.menuDone(),
          }));
        } else if (this.known.has(e.owner!)) this.say(e.owner!, t('garden.waitsTheirs', { people: the(P(e.owner).people), h }));
        return;
      }
      case 'retired': {
        const c = s.cities.find((x) => x.id === e.city);
        if (c && e.owner !== 0 && s.players[0].seen[c.at]) this.hud.toast(`${dot(e.owner)}🏭 ${t('toast.retiredTheirs', { people: P(e.owner).people, name: c.name })}`, 4);
        return;
      }
      case 'stage': {
        const st = e.other ?? s.stage;
        const key = (st > this.stageShown ? `stage.down.${st}` : `stage.up.${st}`) as StringKey;
        sfx(st > this.stageShown ? 'worse' : 'better');
        this.stageShown = st;
        this.enqueue(() => this.hud.menu({
          cls: 'planet-msg', title: `🌍 ${t('planet.title')}`,
          html: `<p>${t(key)}</p>`,
          items: [
            { label: t('msg.ok'), cls: 'primary', act: () => this.menuDone() },
            { label: t('planet.title'), act: () => { this.hud.closeMenu(); this.showPlanet(); } },
          ],
          back: () => this.menuDone(),
        }));
        return;
      }
      case 'thaw': {
        const at = e.at ?? -1;
        // (the turn has moved on by now)
        if (s.turn === THAW_TURN + 1) this.hud.toast(`❄️ ${t('thaw.first')}`, 9);
        else if (!iceLeft(s)) this.hud.toast(`❄️ ${t('thaw.last')}`, 6);
        if (at < 0 || !s.players[0].seen[at]) return;
        this.life.event('green', at);
        const near = s.cities.find((c) => c.owner === 0 && tileDist(c.at, at, s.w) <= 2);
        if (near) this.hud.toast(`❄️ ${t('thaw.near', { name: near.name, land: t(`terrain.${s.tiles[at].t}` as StringKey).toLowerCase() })}`, 4);
        return;
      }
      case 'dry': case 'flood': case 'storm': case 'green': {
        const at = e.at ?? -1;
        if (at < 0 || !s.players[0].seen[at]) return;
        this.life.event(e.kind, at);
        sfx(e.kind);
        const mine = s.cities.filter((c) => c.owner === 0).sort((a, b) => tileDist(a.at, at, s.w) - tileDist(b.at, at, s.w))[0];
        const near = mine && tileDist(mine.at, at, s.w) <= 3 ? mine : undefined;
        const text = e.kind === 'dry' ? (near ? t('planet.dry', { name: near.name }) : t('planet.dryFar'))
          : e.kind === 'storm' ? t('planet.storm', { thing: t(`job.${e.job ?? 'farm'}` as StringKey).toLowerCase() })
          : t(`planet.${e.kind}` as StringKey);
        this.hud.toast(`${e.kind === 'green' ? '🌱' : '🌍'} ${text}`, 5);
        return;
      }
      case 'peaceOffer': {
        const r = e.owner!;
        this.say(r, t('msg.peaceOffer'), [
          { label: t('msg.peaceYes'), cls: 'primary', act: () => { makePeace(s, r); sfx('peace'); this.save(); this.sync(); this.menuDone(); } },
          { label: t('msg.peaceNo'), act: () => { remember(s, r, 'refused'); addMood(s, r, -1); this.save(); this.menuDone(); } },
        ]);
        return;
      }
    }
    const c = s.cities.find((x) => x.id === e.city);
    if (c && c.owner !== 0 && e.kind === 'built' && e.project && this.known.has(c.owner)) {
      this.hud.toast(`${dot(c.owner)}🌍 ${t('toast.projectTheirs', { people: P(c.owner).people, project: t(`proj.${e.project}` as StringKey) })}`, 4);
    }
    if (!c || c.owner !== 0) return;
    const unit = e.unit ? t(`unit.${e.unit}` as StringKey) : '';
    const building = e.building ? t(`bld.${e.building}` as StringKey) : '';
    if (e.kind === 'grew') this.hud.toast(t('toast.grew', { name: c.name, size: c.size }));
    else if (e.kind === 'starved') this.hud.toast(t('toast.starved', { name: c.name }));
    if (e.kind === 'built') sfx('built');
    if (e.kind === 'built' && e.project) {
      const n = e.n ?? 0, k = e.project;
      const done = (k === 'riverclean' || k === 'seeddrones') && !n ? t(`projDone.${k}0` as StringKey) : t(`projDone.${k}` as StringKey, { n });
      this.hud.toast(`🌍 <b>${t('toast.projectMine', { name: c.name, project: t(`proj.${k}` as StringKey) })}</b> ${done}`, 7);
    } else if (e.kind === 'built' && e.building) this.hud.toast(t('toast.builtBuilding', { name: c.name, building }), 4);
    else if (e.kind === 'built') this.hud.toast(t('toast.built', { name: c.name, unit }));
    else if (e.kind === 'needSize') this.hud.toast(t('toast.needSize', { name: c.name, unit }));
  }

  /** A rival finished a wonder: a card that says who built which one, that nobody else can build it now, which of your
   * cities lost the race (they keep their work), and what it gives them. */
  private wonderCard(e: TurnEvent, c: City): void {
    const s = this.s!, p = s.players[e.owner!], w = e.wonder!;
    const wonder = t(`wonder.${w}` as StringKey);
    const lost = (e.lost ?? []).map((id) => s.cities.find((x) => x.id === id)).filter((x): x is City => !!x && x.owner === 0);
    const where = s.players[0].seen[c.at] ? t('wonderCard.in', { name: c.name }) : '';
    const left = WONDER_KINDS.filter((k) => !wonderCity(s, k)).map((k) => t(`wonder.${k}` as StringKey));
    const html =
      `<p><b style="color:${css(p.color)}">●</b> ${t('wonderCard.done', { people: p.people, wonder: the(wonder), where })}</p>` +
      `<p>${t('wonderCard.only')}</p>` +
      (lost.length ? `<p class="lost">${t(lost.length === 1 ? 'wonderCard.lost1' : 'wonderCard.lostN', { names: lost.map((x) => x.name).join(', ') })}</p>` : '') +
      `<p>${t('wonderCard.gives')} ${t(`wonderFor.${w}` as StringKey)}</p>` +
      `<p class="small">${left.length ? t('wonderCard.left', { list: left.join(', ') }) : t('wonderCard.none')}</p>`;
    this.enqueue(() => this.hud.menu({
      cls: 'wonder-msg', title: `🏛 ${wonder}`, html,
      items: [
        { label: t('msg.ok'), cls: 'primary', act: () => this.menuDone() },
        ...(lost.length ? [{ label: t('wonderCard.pick', { name: lost[0].name }), act: () => { this.menuDone(); this.lookAt(lost[0].at); this.selectCity(lost[0]); } }] : []),
      ],
      back: () => this.menuDone(),
    }));
  }

  /** A rival asks you for something: its words, what each answer brings, and two buttons. */
  private showAsk(r: number, a: AskCtx): void {
    const s = this.s!, p = s.players[r];
    const vars = { city: s.cities.find((c) => c.id === a.city)?.name ?? '', tech: a.tech ? t(`tech.${a.tech}` as StringKey) : '', n: a.n ?? 0 };
    const k = (part: string) => t(`ask.${a.id}.${part}` as StringKey, vars);
    const angry: AskId[] = ['tribute', 'land', 'return'];
    const threat = angry.includes(a.id) && threatens(s, r) ? ` ${t('ask.threat')}` : '';
    const more = `<div class="ask-if"><p class="yes"><b>${t('ask.ifYes')}</b> ${k('ifYes')}</p><p class="no"><b>${t('ask.ifNo')}</b> ${k('ifNo')}${threat}</p></div>`;
    const answer = (yes: boolean) => {
      const done = answerAsk(s, r, yes);
      if (done) {
        const key = done.threat ? 'ask.toast.threat' : !yes ? 'ask.toast.no' : stance(s, r).promise?.id === done.id ? 'ask.toast.promise' : 'ask.toast.yes';
        this.hud.toast(`<b style="color:${css(p.color)}">●</b> ${t(key, { leader: p.leader, people: the(p.people) })}`, 6);
        sfx(yes ? 'peace' : 'click');
      }
      this.save();
      this.sync();
      this.menuDone();
    };
    this.say(r, k('say'), [
      { label: k('yes'), cls: 'primary', act: () => answer(true) },
      { label: k('no'), act: () => answer(false) },
    ], more);
  }

  // ---------------------------------------------------------------- old places, great places, veterans

  /** Shows a card in a moment, when the bean has hopped to where it goes (not if the game was left meanwhile). */
  private soon(show: () => void): void {
    const s = this.s;
    setTimeout(() => { if (this.s === s && !this.demo) this.enqueue(show); }, 750);
  }

  /** The camera goes close to what a card is about; `leave` takes it back. */
  private closeUp(at: number): void {
    if (!this.distWas) this.distWas = this.distGoal;
    this.distGoal = Math.min(this.distGoal, 8.5);
    this.hud.clearToasts();
    this.lookAt(at);
  }
  private leave(): void {
    if (this.distWas) this.distGoal = this.distWas;
    this.distWas = 0;
    this.save();
    this.menuDone();
  }

  private gives(id: PlaceId): string {
    const g = PLACE[id];
    return (['food', 'work', 'ideas'] as const).filter((k) => g[k]).map((k) => `+${g[k]} ${k}`).join(' and ');
  }

  /** What a use of an old place brings, in words. */
  private gain(f: Find, pick: Choice): string {
    const s = this.s!;
    if (f.kind === 'tower' && pick === 'b' && !unseenFinds(s, 0, f.at).length) return t('find.tower.bNone');
    if (needsCity(s, 0, f, pick)) return t('find.needsCity');
    return t(`find.${f.kind}.${pick}Gain` as StringKey, {
      ideas: f.kind === 'camp' ? CAMP_IDEAS : FIND_IDEAS, half: Math.round(FIND_IDEAS / 2), work: FIND_WORK, heal: KIND_HEAL, sight: TOWER_SIGHT,
      city: nearestCity(s, 0, f.at)?.name ?? '', n: seedSpots(s, f.at).length,
    });
  }

  /** An old place: what it is, a page of the old beans' story, and the two things you can do with it. */
  private showFind(u: Unit, f: Find): void {
    const s = this.s!;
    if (f.by >= 0 || u.at !== f.at || !s.units.includes(u)) return this.menuDone();
    this.closeUp(f.at);
    sfx(f.kind === 'den' ? 'giant' : 'place');
    if (f.kind === 'den') return this.showGiant(u, f);
    const page = pagesRead();
    const html = `<p class="what">${t(`find.${f.kind}.say` as StringKey)}</p>` +
      (page < PAGES ? `<p class="page"><small>${t('find.page', { n: page + 1, all: PAGES })}</small>${t(`story.${page + 1}` as StringKey)}</p>` : '');
    const use = (pick: Choice) => ({
      label: `<b>${t(`find.${f.kind}.${pick}` as StringKey)}</b><span>${this.gain(f, pick)}</span>`,
      cls: `use${needsCity(s, 0, f, pick) || (f.kind === 'tower' && pick === 'b' && !unseenFinds(s, 0, f.at).length) ? ' off' : ''}`,
      act: () => {
        if (needsCity(s, 0, f, pick)) return;
        const gain = this.gain(f, pick), ev: TurnEvent[] = [];
        const tiles = openFind(s, u, f, pick, ev);
        if (f.by !== 0) return;
        readPage();
        if (tiles.length) this.rebuildBoard();
        sfx(tiles.length ? 'green' : 'found');
        this.hud.toast(`✨ ${t('find.got', { name: t(`find.${f.kind}` as StringKey), gain })}`, 6);
        for (const e of ev) this.event(e);
        this.afterMoves();
        this.leave();
      },
    });
    const later = () => { f.left = true; this.leave(); };
    this.hud.menu({ cls: 'place', pick: true, title: t(`find.${f.kind}` as StringKey), html, items: [use('a'), use('b'), { label: t('find.later'), cls: 'small', act: later }], back: later });
  }

  /** "The old library" inside a sentence. */
  private inside(name: string): string {
    return name.replace(/^The/, 'the').replace(/^Beans/, 'the beans');
  }

  // ---------------------------------------------------------------- the sea of the Isles

  /** What a use of a sea place brings, in words. */
  private seaGain(u: Unit, p: SeaPlace, use: SeaUse): string {
    const s = this.s!, no = seaProblem(s, u, p, use);
    if (no === 'needsCity') return t('find.needsCity');
    if (no === 'full') return t('sea.full');
    const spots = p.kind === 'shoal' ? shoalSpots(s, p.at) : [p.at];
    const near = spots.filter((i) => s.cities.some((c) => c.owner === 0 && tileDist(c.at, i, s.w) <= 2)).length;
    return t(`sea.${p.kind}.${use}Gain` as StringKey, {
      work: WRECK_WORK, city: seaHome(s, 0, p.at)?.name ?? '', food: BONUS.fish.food, heal: REEF_HEAL, harm: NETS_HARM, ideas: RAFT_IDEAS,
      n: use === 'a' ? NETS_GROW : Math.min(SHOAL_FISH, spots.length),
    }) + (use === 'b' && p.kind !== 'raft' ? ` <i>${near ? (p.kind === 'shoal' ? t('sea.near', { n: near }) : '') : t('sea.nearNone')}</i>` : '');
  }

  /** A place at sea: what it is, and the two things you can do with it. */
  private showSeaPlace(u: Unit, p: SeaPlace): void {
    const s = this.s!;
    if (p.by >= 0 || u.at !== p.at || !s.units.includes(u)) return this.menuDone();
    this.closeUp(p.at);
    sfx('place');
    const page = pagesRead(), old = p.kind === 'wreck' && page < PAGES;
    const html = `<p class="what">${t(`sea.${p.kind}.say` as StringKey)}</p>` +
      (old ? `<p class="page"><small>${t('find.page', { n: page + 1, all: PAGES })}</small>${t(`story.${page + 1}` as StringKey)}</p>` : '');
    const use = (k: SeaUse) => ({
      label: `<b>${t(`sea.${p.kind}.${k}` as StringKey)}</b><span>${this.seaGain(u, p, k)}</span>`,
      cls: `use${seaProblem(s, u, p, k) ? ' off' : ''}`,
      act: () => {
        if (seaProblem(s, u, p, k)) return;
        const gain = this.seaGain(u, p, k).replace(/ <i>.*/, '');
        const tiles = useSea(s, u, p, k);
        if (old) readPage();
        if (tiles.length) this.rebuildBoard();
        sfx(k === 'b' && p.kind !== 'raft' ? 'green' : 'found');
        this.hud.toast(`✨ ${t('find.got', { name: t(`sea.${p.kind}` as StringKey), gain })}`, 6);
        this.afterMoves();
        this.leave();
      },
    });
    const later = () => { p.left = true; this.leave(); };
    this.hud.menu({ cls: 'place', pick: true, title: t(`sea.${p.kind}` as StringKey), html, items: [use('a'), use('b'), { label: t('find.later'), cls: 'small', act: later }], back: later });
  }

  /** A sea route to the harbour this boat lies at: what would it carry? */
  private showRoute(u: Unit, c: City): void {
    const s = this.s!, home = routeHome(s, 0, c);
    if (!home || harbourFor(s, u) !== c || passengers(s, u).length) return this.menuDone();
    this.closeUp(c.at);
    const html = `<p class="what">${t('route.say', { boat: t(`unit.${u.kind}` as StringKey), home: home.city.name, city: c.name })}</p>` +
      `<p>${c.owner ? t('route.sayTheirs', { people: the(s.players[c.owner].people) }) : t('route.sayMine')}</p><p><b>${t('route.what')}</b> ${t('route.change', { home: home.city.name })}</p>`;
    const back = () => this.leave();
    this.hud.menu({
      cls: 'place', pick: true, title: t('route.title', { city: c.name }), html, back,
      items: [...CARGOES.map((what) => ({
        label: `<b>${t(`route.${what}` as StringKey)}</b><span>${t('route.gain', { home: home.city.name, city: c.name, near: ROUTE_NEAR, far: ROUTE_FAR, what })}</span>`, cls: 'use',
        act: () => {
          if (!openRoute(s, u, c, what)) return;
          sfx('found');
          this.hud.toast(`⛵ <b>${t('toast.route', { a: home.city.name, b: c.name })}</b>`, 6);
          this.sel = null;
          this.sync();
          this.afterMoves();
          this.leave();
          this.refresh();
        },
      })), { label: t('route.later'), cls: 'small', act: back }],
    });
  }

  /** Your first boat on the Isles: what boats are for (once for each profile). */
  private tellSea(): void {
    const s = this.s!;
    if (this.demo || seaTold() || !seaWorld(s) || !s.units.some((u) => u.owner === 0 && isBoat(u))) return;
    tellSea();
    this.enqueue(() => this.hud.menu({
      cls: 'sea-first', title: `⛵ ${t('sea.first')}`, html: t('sea.firstBody'),
      items: [{ label: t('sea.firstOk'), cls: 'primary', act: () => this.menuDone() }], back: () => this.menuDone(),
    }));
  }

  /** The sea routes of a city, in its panel; the city that opened one can change what it carries. */
  private routesHtml(c: City): string {
    const s = this.s!;
    return (s.routes ?? []).filter((r) => r.a === c.id || r.b === c.id).map((r) => {
      const other = s.cities.find((x) => x.id === (r.a === c.id ? r.b : r.a)), stop = routeStopped(s, r);
      if (!other) return '';
      const line = stop >= 0
        ? `<p class="why">⛵ ${t('route.stopped', { city: other.name, people: the(s.players[stop].people) })}</p>`
        : `<p class="info">⛵ ${t('route.city', { city: other.name, n: r.a === c.id ? ROUTE_NEAR : ROUTE_FAR, what: r.cargo })}</p>`;
      const pick = r.a === c.id && r.owner === 0
        ? `<div class="acts cargo" title="${t('route.carry')}">${CARGOES.map((k) => `<button data-cargo="${k}" data-route="${r.id}" class="${k === r.cargo ? 'on' : ''}">${t(`route.${k}` as StringKey)}</button>`).join('')}</div>` : '';
      return line + pick;
    }).join('');
  }

  private showGiant(u: Unit, f: Find): void {
    const s = this.s!, no = openProblem(u, f), p = giantChance(u, f);
    const html = `<p class="what">${t('find.den.say')}</p><p class="prize">${t('find.den.prize', HOARD)}</p>` +
      `<p>${no ? t(`find.den.${no}` as StringKey) : t('find.den.odds', { unit: this.unitName(u), odds: t(`odds.${odds(p)}` as StringKey), pct: Math.round(p * 100) })}` +
      `${(f.hp ?? 10) < 10 ? ` ${t('find.den.tired', { hp: f.hp! })}` : ''}</p>`;
    const later = () => { f.left = true; this.leave(); };
    const wake = () => {
      const from = u.at, won = wakeGiant(s, u, f);
      if (won === null) return;
      sfx(won ? 'wonder' : 'lost');
      this.puff(this.board!.top(from));
      if (won) {
        readPage();
        this.hud.toast(`✨ <b>${t('find.won', HOARD)}</b>`, 8);
        if (picksOf(u) > 0) this.starSoon(u.id);
      } else this.hud.toast(t('find.lost', { unit: this.unitName(u), hp: f.hp! }), 7);
      this.sync();
      this.afterMoves();
      this.leave();
    };
    const items = [{ label: t('find.den.later'), cls: no ? 'primary' : '', act: later }];
    if (!no) items.unshift({ label: t('find.den.a'), cls: 'primary', act: wake });
    this.hud.menu({ cls: 'place', pick: true, title: t('find.den'), html, items, back: later });
  }

  /** A great place comes into view for the first time. */
  private showSight(at: number, first: number): void {
    const s = this.s!, id = s.tiles[at].place;
    if (!id) return this.menuDone();
    this.closeUp(at);
    sfx('sight');
    const who = first === 0 ? t('place.first', { ideas: SIGHT_IDEAS }) : t('place.second', { people: s.players[first].people });
    this.hud.menu({
      cls: 'place', title: t(`place.${id}` as StringKey),
      html: `<p class="what">${t(`place.${id}.say` as StringKey)}</p><p class="prize">${who}</p><p>${t('place.how', { gives: this.gives(id) })}</p>`,
      items: [{ label: t('place.ok'), cls: 'primary', act: () => this.leave() }], back: () => this.leave(),
    });
  }

  /** "Barley the Bold, Stick-bean", or just the kind of unit. */
  private unitName(u: Unit): string {
    const unit = t(`unit.${u.kind}` as StringKey);
    if (!u.name) return unit;
    return u.skills?.length ? t('unit.veteran', { name: u.name, skill: t(`skill.${u.skills[0]}` as StringKey), unit }) : t('unit.veteranNew', { name: u.name, unit });
  }

  private starSoon(id: number): void {
    const u = this.unit(id);
    if (u?.owner === 0) this.soon(() => this.showStar(u));
  }

  /** A fighter of yours earned a star: what is it good at? */
  private showStar(u: Unit): void {
    const s = this.s!;
    if (!s.units.includes(u) || picksOf(u) <= 0) return this.menuDone();
    this.closeUp(u.at);
    sfx('star');
    const name = u.name ?? '', second = (u.skills?.length ?? 0) > 0;
    this.hud.menu({
      cls: 'place star', pick: true, title: `⭐ ${t('star.title', { name })}`,
      html: `<p>${t(second ? 'star.second' : 'star.first', { name, unit: t(`unit.${u.kind}` as StringKey) })}</p>`,
      items: SKILLS.filter((k) => !hasSkill(u, k)).map((k) => ({
        label: `<b>${t(`skill.${k}` as StringKey)}</b><span>${t(`skill.${k}.does` as StringKey)}</span>`, cls: 'use',
        act: () => { learnSkill(u, k); sfx('star'); this.sync(); this.leave(); },
      })),
      back: () => this.leave(),
    });
  }

  private showStory(back: () => void): void {
    const n = pagesRead();
    const html = (n ? Array.from({ length: n }, (_, k) => `<p class="page"><small>${k + 1}</small>${t(`story.${k + 1}` as StringKey)}</p>`).join('') : `<p>${t('story.none')}</p>`) +
      (n && n < PAGES ? `<p class="early">${t('story.more')}</p>` : '');
    this.hud.menu({ cls: 'story', title: t('story.title'), html, items: [{ label: t('story.close'), cls: 'primary', act: back }], back });
  }

  private gameOver(): void {
    const items = [{ label: t('over.new'), cls: 'primary', act: () => this.start(null) }];
    if (couch?.back) items.push({ label: t('title.back'), cls: '', act: () => this.backToIsland() });
    this.hud.menu({ cls: 'over', title: t('over.title'), html: `<p>${t('over.body')}</p>`, items });
  }

  // ---------------------------------------------------------------- the peoples you have met

  private showPeoples(): void {
    const s = this.s;
    if (!s || this.demo) return;
    const met = s.players.filter((p) => p.dip && p.alive && this.known.has(p.id));
    const cards = met.map((p) => {
      const d = p.dip!;
      const mine = power(s, 0), theirs = power(s, p.id);
      const word = theirs > mine * 1.25 ? 'dip.stronger' : theirs < mine * 0.8 ? 'dip.weaker' : 'dip.even';
      const notes = [...d.notes].reverse().slice(0, 3).map((n) => `<li>${t(`note.${n.key}` as StringKey)}</li>`).join('');
      const acts = d.war
        ? `<button data-dip="peace" data-r="${p.id}">${t('dip.proposePeace')}</button>`
        : (d.deal ? `<button data-dip="enddeal" data-r="${p.id}">${t('dip.endDeal')}</button>` : `<button data-dip="deal" data-r="${p.id}" class="primary">${t('dip.proposeDeal')}</button>`) +
          (d.pact ? '' : `<button data-dip="pact" data-r="${p.id}">${t('dip.proposePact')}</button>`) +
          `<button data-dip="war" data-r="${p.id}" class="warbtn">${t('dip.declareWar')}</button>`;
      return `<div class="people-card ${d.war ? 'atwar' : ''}">` +
        `<h3><b class="dot" style="background:${css(p.color)}"></b>${p.people} <small>${p.leader}</small></h3>` +
        `<p class="stance">${d.war ? t('dip.war') : t('dip.peace')} · ${t('dip.mood', { mood: t(`mood.${moodWord(d.mood)}` as StringKey) })} · ${t('dip.strength', { word: t(word as StringKey) })}</p>` +
        (d.deal ? `<p class="deal">${t('dip.deal')}</p>` : '') +
        (d.pact ? `<p class="deal pact">🌱 ${t('dip.pact')}</p>` : '') +
        (d.promise && hasString(`dip.promise.${d.promise.id}`)
          ? `<p class="promise">🤞 ${t('dip.promise', { what: t(`dip.promise.${d.promise.id}` as StringKey), n: Math.max(0, d.promise.until - s.turn) })}</p>` : '') +
        (d.threat && !d.war ? `<p class="threat">⚠ ${t('dip.threat')}</p>` : '') +
        (notes ? `<p class="sub">${t('dip.remembers')}</p><ul>${notes}</ul>` : '') +
        `<div class="acts">${acts}</div></div>`;
    }).join('');
    this.hud.menu({
      cls: 'peoples', title: t('dip.title'),
      html: met.length ? cards : `<p>${t('dip.none')}</p>`,
      items: [{ label: t('dip.close'), act: () => this.menuDone() }], back: () => this.menuDone(),
    });
    this.hud.menuRoot.querySelectorAll<HTMLButtonElement>('[data-dip]').forEach((el) => el.addEventListener('click', () => {
      const r = Number(el.dataset.r), p = s.players[r];
      const answer = (key: string) => this.hud.toast(`<b style="color:${css(p.color)}">●</b> ${p.leader}: ${t(`answer.${key}` as StringKey)}`, 5);
      if (el.dataset.dip === 'deal') {
        const no = dealAnswer(s, r);
        if (no) answer(no);
        else { makeDeal(s, r); answer('deal'); }
      } else if (el.dataset.dip === 'pact') {
        const no = pactAnswer(s, r);
        if (no) answer(no);
        else { makePact(s, r); answer('pact'); }
      } else if (el.dataset.dip === 'enddeal') endDeal(s, r);
      else if (el.dataset.dip === 'peace') {
        const no = peaceAnswer(s, r);
        if (no) answer(no);
        else { makePeace(s, r); answer('peace'); }
      } else if (el.dataset.dip === 'war') {
        return this.askWar(r, () => this.showPeoples());
      }
      this.save();
      this.sync();
      this.showPeoples();
    }));
  }

  private setBuild(c: City, id: BuildId): void {
    c.build = id;
    sfx('click');
    this.helpDo('build');
    this.sync();
    this.refresh();
    this.save();
  }

  private doJob(job: Job): void {
    const s = this.s!, u = this.sel?.kind === 'unit' ? this.unit(this.sel.id) : undefined;
    if (!u) return;
    const why = jobProblem(s, u, job);
    if (why) {
      this.hud.toast(t(`why.${why}` as StringKey), 3);
      return;
    }
    startJob(s, u, job);
    this.save();
    this.nextUnit();
  }

  /** Scouts explore by themselves, and so do boats with nobody in them. */
  private canExplore(u: Unit): boolean {
    return u.kind === 'scout' || (isBoat(u) && !passengers(this.s!, u).length);
  }

  /** A Gardener keeps working by itself, or a Scout explores by itself, or it waits for orders (K). */
  private toggleKeep(): void {
    const u = this.sel?.kind === 'unit' ? this.unit(this.sel.id) : undefined;
    if (!u || (u.kind !== 'gardener' && !this.canExplore(u))) return;
    sfx('click');
    if (u.kind !== 'gardener') {
      u.explore = !u.explore;
      // exploring is a fresh order: it drops a walk you gave it and wakes up
      if (u.explore) {
        u.goal = -1;
        u.fortified = false;
        u.skip = false;
      }
      this.hud.toast(t(isBoat(u) ? (u.explore ? 'toast.exploreBoatOn' : 'toast.exploreBoatOff') : u.explore ? 'toast.exploreOn' : 'toast.exploreOff'), 3);
    } else {
      u.keep = !u.keep;
      this.hud.toast(t(u.keep ? 'toast.keepOn' : 'toast.keepOff'), 3);
    }
    this.save();
    this.refresh();
  }

  /** Retiring a Factory is for good: say what it costs and what it gives first. */
  private askRetire(c: City): void {
    const s = this.s!;
    if (!c.blds.includes('factory')) return;
    const from = cityWork(s, c).total.work, smoke = cityFootprint(s, c).harm;
    const without = { ...c, blds: c.blds.filter((b) => b !== 'factory') };
    const to = cityWork(s, without).total.work, n = this.per10(smoke - cityFootprint(s, without).harm);
    this.hud.menu({
      cls: 'retire-msg', title: `🏭 ${t('retire.title', { name: c.name })}`,
      html: `<p>${t('retire.body', { name: c.name, after: to, before: from, n })}</p>`,
      items: [
        { label: t('retire.yes'), cls: 'primary', act: () => {
          retireFactory(c);
          sfx('built');
          this.hud.toast(`🏭 ${t('toast.retired', { name: c.name })}`, 4);
          this.save();
          this.sync();
          this.menuDone();
        } },
        { label: t('retire.no'), act: () => this.menuDone() },
      ],
      back: () => this.menuDone(),
    });
  }

  /** What a planet project would do from this city now, in a few words. */
  private projectNow(k: ProjectKind, c: City): string {
    const s = this.s!;
    const mine = s.cities.filter((x) => x.owner === c.owner);
    const n = k === 'riverclean' ? changedLand(s, c.owner).length : k === 'seeddrones' ? droneTiles(s, c).length
      : k === 'sunroofs' ? this.per10(mine.length * SUNROOF_HEAL) : mine.filter((x) => x.blds.includes('factory')).length;
    return t(`projNow.${k}` as StringKey, { n });
  }

  /** How many turns the planet needs to reach 75 at the pace now. */
  private paceText(): string {
    const s = this.s!, f = footprint(s).total, left = CARE_HEALTH - s.health;
    if (left <= 0) return '';
    if (f <= 0.005) return t('garden.paceNo');
    const n = Math.ceil(left / f);
    return n <= 1 ? t('garden.pace1') : t('garden.pace', { n });
  }

  private stopJob(): void {
    const u = this.sel?.kind === 'unit' ? this.unit(this.sel.id) : undefined;
    if (!u?.job) return;
    // the work done so far is lost; the unit acts again next turn
    u.job = null;
    this.save();
    this.refresh();
  }

  // ================================================================ research

  /** The tech picker: three ages side by side, each tech a card. */
  // ---------------------------------------------------------------- winning

  /** The ways to win, how far each people is, the points, and the wonders of the world. */
  private showWinning(): void {
    const s = this.s;
    if (!s || this.demo) return;
    const me = s.players[0];
    const garden = wonderCity(s, 'garden');
    const yes = (b: boolean) => (b ? `<b class="yes">${t('win.yes')}</b>` : t('win.no'));
    const caps = capitalsHeld(s, 0);
    const shown = s.players.filter((p) => p.id === 0 || (p.alive && this.known.has(p.id)));
    const rows = shown.map((p) => {
      // counts in the columns (the points per thing are written above the table), points at the end
      const sc = scoreOf(s, p.id);
      return `<tr><td><b class="dot" style="background:${css(p.color)}"></b>${p.id === 0 ? t('win.you') : p.people}</td>` +
        `<td>${sc.cities / 2}</td><td>${sc.people}</td><td>${sc.techs / 2}</td><td>${sc.wonders / 10}</td><td>${Math.round(s.health)}</td><td>${sc.projects / PROJECT_POINTS}</td><td><b>${sc.total}</b></td></tr>`;
    }).join('');
    const wonders = WONDER_KINDS.map((w: WonderKind) => {
      const c = wonderCity(s, w);
      const who = c ? `<b class="dot" style="background:${css(s.players[c.owner].color)}"></b>${c.owner === 0 ? `${t('win.you')} (${c.name})` : s.players[c.owner].people}` : `<span class="free">${t('win.wonderFree')}</span>`;
      return `<li title="${t(`wonderInfo.${w}` as StringKey)}"><span>🏛 ${t(`wonder.${w}` as StringKey)}</span><span>${who}</span></li>`;
    }).join('');
    const stalks = (s.stalks ?? []).filter((k) => k.owner === 0 || this.known.has(k.owner)).map((k) => `${k.owner === 0 ? t('win.you') : s.players[k.owner].people}: ${Math.round((k.grown / MOON) * 100)} %`).join(' · ') ||
      t('win.climbNone', { tech: yes(me.known.includes('moonbean')) });
    const turns = s.turn <= LAST_TURN ? t('win.turns', { turn: s.turn, last: LAST_TURN, left: LAST_TURN - s.turn + 1 }) : t('win.turnsOver', { turn: s.turn });
    const gardenWho = garden ? (garden.owner === 0 ? t('win.yes') : s.players[garden.owner].people) : t('win.nobody');
    const gardenText = garden && gardenWaiting(s) ? t('win.gardenWaits', { who: gardenWho }) : gardenWho;
    this.hud.menu({
      cls: 'winning', title: `🏆 ${t('win.title')}`,
      html:
        `<p class="status">${turns}</p>` +
        `<div class="way"><h3>🌷 ${t('win.care')}</h3><p>${t('win.careHow')}</p><p class="now">${t('win.careNow', {
          h: Math.round(s.health) + (s.health >= CARE_HEALTH ? ' ✓' : ''), tech: yes(me.known.includes('living')), garden: gardenText })}</p></div>` +
        `<div class="way"><h3>🌱 ${t('win.climb')}</h3><p>${t('win.climbHow')}</p><p class="now">${stalks}</p></div>` +
        `<div class="way"><h3>⚔️ ${t('win.conquest')}</h3><p>${t('win.conquestHow')}</p><p class="now">${t('win.conquestNow', caps)}</p></div>` +
        `<div class="way"><h3>⭐ ${t('win.score')}</h3><p>${t('win.scoreHow', { last: LAST_TURN })}</p><p class="small">${t('win.scorePoints')}</p>` +
        `<table class="scores"><tr><th></th>${['cities', 'people', 'techs', 'wonders', 'planet', 'projects'].map((k) => `<th>${t(`win.col.${k}` as StringKey)}</th>`).join('')}<th>${t('win.scores')}</th></tr>${rows}</table></div>` +
        `<p class="sub">${t('win.wonders')}</p><ul class="wonders">${wonders}</ul>`,
      items: [{ label: t('win.close'), act: () => this.menuDone() }], back: () => this.menuDone(),
    });
  }

  // ---------------------------------------------------------------- the Great Beanstalk

  /** The work that goes into a people's beanstalk now, each turn. */
  private stalkWork(owner: number): number {
    const s = this.s!, land = landOwners(s);
    return s.cities.filter((c) => c.owner === owner && c.build === 'stalk').reduce((n, c) => n + Math.round(cityWork(s, c, land).total.work * paceOf(s, owner)), 0);
  }

  /** Your beanstalk reached a new height: the camera looks up at it, and your beans ask how to go on. */
  private askStalk(): void {
    const s = this.s!, k = stalkOf(s, 0);
    if (!k || !pickDue(k)) return;
    this.enqueue(() => {
      const h = pickDue(k);
      if (!h || this.s !== s) return this.menuDone();
      sfx('wonder');
      this.watchStalk(k, 1e9);
      const vars = { more: Math.round((LEAVES - 1) * 100), guests: GUESTS, own: OWN_WORK, soup: SOUP, chance: Math.round(TIPTOE * 100), up: TIPTOE_UP, down: SNEEZE };
      const choose = (p: StalkPick) => {
        const slept = pickStalk(s, k, p);
        sfx(slept ? 'built' : 'worse');
        const said = t((p === 'tiptoe' ? (slept ? 'stalk.did.tiptoe' : 'stalk.did.sneeze') : `stalk.did.${p}`) as StringKey, vars);
        this.save();
        this.sync();
        this.hud.menu({ cls: 'place stalk-msg', title: `🌱 ${t(`stalk.at.${h}` as StringKey)}`, html: `<p>${said}</p>`, items: [{ label: t('msg.ok'), cls: 'primary', act: () => this.stalkDone() }], back: () => this.stalkDone() });
      };
      const [a, b] = STALK_PICKS[h - 1];
      this.hud.menu({
        cls: 'place stalk-msg', title: `🌱 ${t(`stalk.at.${h}` as StringKey)}`, pick: true,
        html: `<p>${t(`stalk.ask.${h}` as StringKey)}</p>`,
        items: [a, b].map((p) => ({ label: `<b>${t(`stalk.pick.${p}` as StringKey)}</b><span>${t(`stalk.pickInfo.${p}` as StringKey, vars)}</span>`, cls: 'use', act: () => choose(p) })),
      });
    });
  }
  private stalkDone(): void {
    if (this.lookUp) this.lookUp.hold = this.lookUp.t;
    this.menuDone();
  }

  /** How a beanstalk is doing, in a line. */
  private stalkLine(k: Stalk): string {
    const s = this.s!, up = growthFrom(s, k, this.stalkWork(k.owner)), left = MOON - k.grown;
    if (left <= 0) return t('stalk.there');
    return up > 0 ? t('stalk.pace', { up, n: this.turnsText(Math.ceil(left / up)) }) : t('stalk.still');
  }

  /** The beanstalk card: everybody's stalks, how fast yours grows and why, and who feeds it. */
  private showStalk(): void {
    const s = this.s;
    if (!s || this.demo) return;
    const mine = stalkOf(s, 0), knows = s.players[0].known.includes('moonbean');
    const row = (k: Stalk) => {
      const p = s.players[k.owner], c = s.cities.find((x) => x.id === k.city)!;
      return `<div class="stalk-row"><p class="who"><b class="dot" style="background:${css(p.color)}"></b>${k.owner === 0 ? t('win.you') : p.people} · ${s.players[0].seen[c.at] ? c.name : t('stalk.somewhere')}<span>${this.stalkLine(k)}</span></p>` +
        `<div class="bar stalk"><i style="width:${(k.grown / MOON) * 100}%"></i>${HEIGHTS.slice(0, 3).map((h) => `<u style="left:${(h / MOON) * 100}%"></u>`).join('')}<span>${Math.round((k.grown / MOON) * 100)} %</span></div></div>`;
    };
    const all = [...(s.stalks ?? [])].sort((a, b) => Number(b.owner === 0) - Number(a.owner === 0) || b.grown - a.grown).filter((k) => k.owner === 0 || this.known.has(k.owner) || heightOf(k.grown) >= 2);
    const feeds = s.cities.filter((c) => c.owner === 0 && c.build === 'stalk'), idle = idleCities(s);
    const light = lightAt(s.health), lines: string[] = [];
    if (mine) {
      lines.push(t(feeds.length ? 'stalk.feeds' : 'stalk.feedsNone', { list: feeds.map((c) => c.name).join(', '), n: this.stalkWork(0) }));
      lines.push(t(light >= 1 ? 'stalk.lightFull' : 'stalk.lightLess', { h: Math.round(s.health), pct: Math.round(light * 100) }));
      for (const p of mine.picks) lines.push(`${t(`stalk.pick.${p}` as StringKey)}: ${t(`stalk.now.${p}` as StringKey, { more: Math.round((LEAVES - 1) * 100), n: GUESTS * guests(s, mine), own: OWN_WORK })}`);
    } else lines.push(t(knows ? 'stalk.canPlant' : 'stalk.needs'));
    this.hud.menu({
      cls: 'winning stalk-card', title: `🌱 ${t('stalk.title')}`,
      html: `<p>${t('stalk.what')}</p>${all.map(row).join('')}<p class="sub">${t('stalk.yours')}</p><ul class="tips">${lines.map((l) => `<li>${l}</li>`).join('')}</ul><p class="small">${t('stalk.taken')}</p>`,
      items: [
        ...(knows && idle.length && (!mine || mine.grown < MOON) && mine ? [{ label: t('stalk.idleFeed', { n: idle.length }), cls: 'primary', act: () => {
          for (const c of idle) c.build = 'stalk';
          sfx('click');
          this.save();
          this.sync();
          this.showStalk();
        } }] : []),
        ...(all[0] && s.players[0].seen[s.cities.find((c) => c.id === all[0].city)!.at] ? [{ label: t('stalk.look'), act: () => { this.hud.closeMenu(); this.watchStalk(all[0], 5); this.menuDone(); } }] : []),
        { label: t('win.close'), act: () => this.menuDone() },
      ],
      back: () => this.menuDone(),
    });
  }

  /** Someone has won: say who and how. The game can go on. */
  private showVictory(): void {
    const s = this.s!, o = s.over;
    if (!o) return this.menuDone();
    const p = s.players[o.player];
    const mine = o.player === 0;
    const items = [
      { label: t('victory.keep'), cls: 'primary', act: () => { this.stalks.endParty(); this.menuDone(); } },
      { label: t('victory.new'), cls: '', act: () => this.showLevels() },
    ];
    if (couch?.back) items.push({ label: t('title.back'), cls: '', act: () => this.backToIsland() });
    const sc = scoreOf(s, o.player).total;
    this.hud.menu({
      cls: `victory${mine ? ' mine' : ''}`,
      title: mine ? `🏆 ${t('victory.youTitle')}` : t('victory.theyTitle', { people: p.people }),
      html: `<p>${mine ? t(`victory.you.${o.how}` as StringKey, { people: the(p.people) }) : t(`victory.they.${o.how}` as StringKey, { people: p.people })}</p>` +
        `<p class="small">${t('win.scores')}: ${sc}</p>`,
      items,
    });
  }

  // ---------------------------------------------------------------- the planet

  /** "+0.4" / "−1.2": a change per turn, shown for 10 turns. */
  private per10(x: number): string {
    const v = Math.round(x * 100) / 10;
    return v > 0 ? `+${v.toFixed(1)}` : v < 0 ? `−${Math.abs(v).toFixed(1)}` : '0.0';
  }

  private planetChip(): string {
    const s = this.s!, h = Math.round(s.health), f = footprint(s).total;
    const arrow = f > 0.02 && h < 100 ? '▲' : f < -0.02 ? '▼' : '';
    // while a World Garden waits, the goal shows next to the health
    const goal = gardenWaiting(s) ? ` <b class="goal" title="${t('garden.chip')}">🌷 ${CARE_HEALTH}</b>` : '';
    return `<button class="planet-btn stage${s.stage}" title="G">🌍 ${t('top.planet', { h })}${arrow ? ` <i>${arrow}</i>` : ''}${goal}</button>`;
  }

  private cityPlanetHtml(c: City): string {
    const f = cityFootprint(this.s!, c), net = f.heal - f.harm;
    const word = net > 0.004 ? 'heals' : net > -0.004 ? 'none' : net > -0.1 ? 'little' : 'lot';
    return `<p class="info planet-line ${word}">🌍 ${t('city.planet', { n: this.per10(net), word: t(`city.planet.${word}` as StringKey) })}</p>`;
  }

  /** The planet card: health, what it means now, who moves it, and what helps. */
  private showPlanet(): void {
    const s = this.s;
    if (!s || this.demo) return;
    const fp = footprint(s), h = Math.round(s.health);
    const rows = s.players.map((p, k) => ({ p, k })).filter(({ p, k }) => p.alive && (k === 0 || this.known.has(k)))
      .map(({ p, k }) => {
        const net = fp.people[k];
        const w = Math.min(100, Math.abs(net) * 250);
        return `<div class="fp-row"><span class="who"><b class="dot" style="background:${css(p.color)}"></b>${k === 0 ? t('planet.you') : p.people}</span>` +
          `<span class="fp-bar ${net < 0 ? 'harm' : 'heal'}"><i style="width:${w}%"></i></span><span class="n">${this.per10(net)}</span></div>`;
      }).join('');
    const forests = `<div class="fp-row"><span class="who">🌳 ${t('planet.forests')}</span><span class="fp-bar heal"><i style="width:${Math.min(100, fp.forests * 250)}%"></i></span><span class="n">${this.per10(fp.forests)}</span></div>`;
    const tips = ['forest', 'green', 'projects', 'factory', 'retire', 'big', 'pact'].map((k) => `<li>${t(`planet.tip.${k}` as StringKey)}</li>`).join('');
    // your planet projects: done, open, being built, or the idea they need
    const me = s.players[0];
    const projects = PROJECT_KINDS.map((k) => {
      const tech = TECH_IDS.find((id) => TECHS[id].projects?.includes(k))!;
      const at = s.cities.find((c) => c.owner === 0 && c.build === k);
      const state = hasProject(s, 0, k) ? `<b class="yes">✓ ${t('planet.projDone')}</b>` : at ? t('planet.projBuilding', { name: at.name })
        : me.known.includes(tech) ? t('planet.projCan') : t('planet.projNeeds', { tech: t(`tech.${tech}` as StringKey) });
      return `<li title="${t(`projInfo.${k}` as StringKey)}"><span>🌍 ${t(`proj.${k}` as StringKey)}</span><span>${state}</span></li>`;
    }).join('');
    const garden = gardenWaiting(s);
    const waits = garden ? `<p class="garden-wait">🌷 ${t('garden.waits', { h, who: garden.owner === 0 ? t('garden.waitsYou') : the(s.players[garden.owner].people) })} ${this.paceText()}</p>` : '';
    this.hud.menu({
      cls: 'planet', title: `🌍 ${t('planet.title')}`,
      html:
        `<div class="health stage${s.stage}"><div class="bar"><i style="width:${h}%"></i><u style="left:70%"></u><u style="left:50%"></u><u style="left:30%"></u>${garden ? `<u class="goal" style="left:${CARE_HEALTH}%"></u>` : ''}</div>` +
        `<p class="status">${t('planet.health', { h })} · ${t('planet.trend', { n: this.per10(fp.total) })}</p></div>` +
        `<p>${t(`planet.stage.${s.stage}` as StringKey)}${s.health < 85 ? ` ${t('planet.look')}` : ''}</p>` + waits +
        `<p class="sub">${t('planet.who')}</p>${rows}${forests}` +
        `<p class="sub">${t('planet.projects')}</p><ul class="projects">${projects}</ul>` +
        `<p class="sub">${t('planet.helps')}</p><ul class="tips">${tips}</ul>` +
        `<p class="small">${t('planet.never')}</p>`,
      items: [{ label: t('planet.close'), act: () => this.menuDone() }], back: () => this.menuDone(),
    });
  }

  private showResearch(): void {
    const s = this.s;
    if (!s || this.demo) return;
    const me = s.players[0], open = available(me.known), per = ideasPerTurn(s, 0);
    const cols = AGES.map((age) => {
      const cards = TECH_IDS.filter((id) => TECHS[id].age === age && TECHS[id].cost > 0).map((id) => {
        const d = TECHS[id];
        const known = me.known.includes(id), now = me.research === id, can = open.includes(id);
        const state = known ? 'known' : now ? 'now' : can ? 'can' : 'locked';
        let note: string;
        if (known) note = t('research.known');
        else if (now) note = `${t('research.now')} · ${this.turnsText(turnsToLearn(s, 0, id))}`;
        else if (can) note = this.turnsText(turnsToLearn(s, 0, id));
        else note = t('research.needs', { list: d.needs.filter((n) => !me.known.includes(n)).map((n) => t(`tech.${n}` as StringKey)).join(', ') });
        const opens = this.opensText(id);
        return `<button class="tech ${state}" data-tech="${id}" ${can || now ? '' : 'disabled'}>` +
          `<b>${t(`tech.${id}` as StringKey)}</b><span class="note">${note}</span>` +
          `<span class="ti">${t(`techInfo.${id}` as StringKey)}</span>` +
          (opens ? `<span class="opens">${t('research.opens', { list: opens })}</span>` : '') + `</button>`;
      }).join('');
      return `<div class="age"><h3>${t(`age.${age}` as StringKey)}</h3>${cards}</div>`;
    }).join('');
    const back = () => this.menuDone();
    this.hud.menu({
      cls: 'research', title: t('research.title'),
      html: `<p class="per">${per === 1 ? t('research.ideas1') : t('research.ideas', { n: per })}</p><div class="ages">${cols}</div>`,
      items: [{ label: t('research.close'), act: back }], back,
    });
    this.hud.menuRoot.querySelectorAll<HTMLButtonElement>('[data-tech]').forEach((el) =>
      el.addEventListener('click', () => {
        if (setResearch(s, 0, el.dataset.tech as TechId)) {
          sfx('click');
          this.helpDo('research');
          this.save();
          back();
        }
      }));
    this.hud.menuRoot.querySelector<HTMLElement>('.tech.now, .tech.can')?.scrollIntoView({ block: 'nearest' });
  }

  // ================================================================ the HTML layer

  private turnsText(n: number): string {
    return n === Infinity ? t('city.never') : n === 1 ? t('city.turn1') : t('city.turns', { n });
  }

  private buildName(id: BuildId): string {
    return isUnit(id) ? t(`unit.${id}` as StringKey) : isWonder(id) ? t(`wonder.${id}` as StringKey) : isProject(id) ? t(`proj.${id}` as StringKey) : isStalk(id) ? t('stalk.build') : t(`bld.${id}` as StringKey);
  }

  /** Moves left, in thirds when roads made them fractional (2⅔). */
  private movesText(n: number): string {
    const whole = Math.floor(n + 1e-6), third = Math.round((n - whole) * 3);
    const frac = third === 1 ? '⅓' : third === 2 ? '⅔' : '';
    return whole === 0 && frac ? frac : `${whole}${frac}`;
  }

  /** What a tech opens, as names. */
  private opensText(id: TechId): string {
    const d = TECHS[id];
    return [
      ...(d.units ?? []).map((k) => t(`unit.${k}` as StringKey)),
      ...(d.buildings ?? []).map((k) => t(`bld.${k}` as StringKey)),
      ...(d.jobs ?? []).map((k) => t(`job.${k}` as StringKey)),
      ...(d.wonders ?? []).map((k) => t(`wonder.${k}` as StringKey)),
      ...(d.projects ?? []).map((k) => t(`proj.${k}` as StringKey)),
      ...(d.stalk ? [t('stalk.build')] : []),
    ].join(', ');
  }

  /** Redraws the top bar, the panel, the markers, and the end-turn button. */
  private refresh(clearPath = true): void {
    this.refreshView(clearPath);
    this.showHelp();
  }

  private refreshView(clearPath: boolean): void {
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
    const research = !n ? '' : me.research
      ? `<button class="research-chip" title="R">💡 ${t('research.chip', { tech: t(`tech.${me.research}` as StringKey), n: this.turnsText(turnsToLearn(s, 0)) })}</button>`
      : available(me.known).length ? `<button class="research-chip ask" title="R">💡 ${t('research.choose')}</button>` : '';
    const tall = stalkOf(s, 0) ?? s.stalks?.filter((k) => this.known.has(k.owner)).sort((a, b) => b.grown - a.grown)[0];
    this.hud.top.innerHTML =
      `<span class="people"><b style="background:${css(me.color)}"></b>${me.people}${me.leader && me.leader !== 'You' ? ` · ${me.leader}` : ''}</span>` +
      `<span class="turn">${t('top.turn', { turn: s.turn })}</span>` +
      `<span class="cities">${n === 1 ? t('top.city1') : t('top.cities', { n })}</span>` + research +
      (n ? this.planetChip() : '') +
      (n ? `<button class="win-btn${s.over ? ' done' : ''}" title="V">🏆 ${t('top.win')}</button>` : '') +
      (tall ? `<button class="stalk-btn" title="T">🌱 ${Math.round((tall.grown / MOON) * 100)} %</button>` : me.known.includes('moonbean') ? `<button class="stalk-btn" title="T">🌱</button>` : '') +
      (this.known.size ? `<button class="peoples-btn${s.players.some((p) => p.dip?.war && p.alive) ? ' war' : ''}" title="P">🤝 ${t('top.peoples')}</button>` : '') +
      `<button class="menu-btn" title="Esc">☰</button>`;
    this.hud.top.querySelector('.menu-btn')!.addEventListener('click', () => this.pause());
    this.hud.top.querySelector('.peoples-btn')?.addEventListener('click', () => this.showPeoples());
    this.hud.top.querySelector('.research-chip')?.addEventListener('click', () => this.showResearch());
    this.hud.top.querySelector('.planet-btn')?.addEventListener('click', () => this.showPlanet());
    this.hud.top.querySelector('.stalk-btn')?.addEventListener('click', () => this.showStalk());
    this.hud.top.querySelector('.win-btn')?.addEventListener('click', () => this.showWinning());

    const need = this.nextNeed();
    this.hud.endBtn.textContent =
      need.kind === 'research' ? t('end.research') : need.kind === 'city' ? t('end.city', { name: need.city.name }) : need.kind === 'unit' ? t('end.next', { n: need.n }) : t('end.turn');
    this.hud.endBtn.classList.toggle('ready', need.kind === 'end');
    this.hud.endBtn.classList.toggle('ask', need.kind === 'research' || need.kind === 'city');

    if (clearPath) b.showPath([]);
    b.showReach([]);
    b.showCityRange([]);
    b.setSelect(-1);
    b.setTarget(this.pending?.attack ? this.pending.to : -1);
    const p = this.hud.panel;
    p.hidden = !this.sel;
    if (!this.sel) return;
    if (this.sel.kind === 'unit') {
      const u = this.unit(this.sel.id);
      if (!u) return this.clearSel();
      b.setSelect(u.at);
      if (u.moves > 1e-6) b.showReach(reachable(s, u));
      if (u.goal >= 0 && !this.pending) {
        const path = findPath(s, u, u.goal);
        if (path) b.showPath(path, pathTurns(s, u, path));
      }
      const why = u.kind === 'seeder' ? foundProblem(s, u) : null;
      const acts: string[] = [];
      if (u.kind === 'seeder') acts.push(`<button data-act="found" class="primary" ${why ? 'disabled' : ''}>${t('act.found')}</button>`);
      const old = findAt(s, u.at);
      if (old) acts.push(`<button data-act="look" class="primary">${t('find.look')}</button>`);
      const place = isBoat(u) ? seaAt(s, u.at) : undefined, port = harbourFor(s, u), full = passengers(s, u).length > 0;
      if (place) acts.push(`<button data-act="sealook" class="primary">${t('find.look')}</button>`);
      if (port && !full) acts.push(`<button data-act="route" class="primary">${t('route.open', { city: port.name })}</button>`);
      if (picksOf(u) > 0) acts.push(`<button data-act="star" class="primary">⭐ ${t('star.pick', { name: u.name ?? '' })}</button>`);
      if (u.job) acts.push(`<button data-act="stopwork">${t('act.stopWork')}</button>`);
      if (u.goal >= 0) acts.push(`<button data-act="stop">${t('act.stop')}</button>`);
      const up = upgradeOf(s, u), upCity = cityAt(s, u.at);
      if (up && upCity?.owner === 0) {
        const no = upgradeProblem(s, u), cost = upgradeCost(u.kind, up);
        const tip = no === 'noWork' ? t('why.noWork', { n: cost, has: upCity.work }) : no ? t(`why.${no}` as StringKey) : t(`unitInfo.${up}` as StringKey);
        acts.push(`<button data-act="upgrade" class="upgrade" ${no ? 'disabled' : ''} title="${tip}"><b>${t('act.upgrade', { unit: t(`unit.${up}` as StringKey) })}</b>` +
          `<span>${t('act.upgradeCost', { n: cost, city: upCity.name })}</span></button>`);
      }
      if (!u.job) {
        acts.push(`<button data-act="fortify">${u.fortified ? t('act.wake') : t('act.fortify')}</button>`);
        acts.push(`<button data-act="wait">${t('act.wait')}</button>`);
      }
      if (u.kind === 'gardener') {
        acts.push(`<button data-act="keep" class="keep${u.keep ? ' on' : ''}" title="${t(u.keep ? 'keepInfo.on' : 'keepInfo.off')}">${t(u.keep ? 'act.keepOn' : 'act.keepOff')}</button>`);
      }
      if (this.canExplore(u)) {
        const tip = t(isBoat(u) ? (u.explore ? 'exploreInfo.boatOn' : 'exploreInfo.boatOff') : u.explore ? 'exploreInfo.on' : 'exploreInfo.off');
        acts.push(`<button data-act="keep" class="keep explore${u.explore ? ' on' : ''}" title="${tip}">${t(u.explore ? 'act.exploreOn' : 'act.exploreOff')}</button>`);
      }
      let jobs = '';
      if (u.kind === 'gardener' && !u.job) {
        const list = (Object.keys(JOB_TURNS) as Job[]).map((j) => {
          const no = jobProblem(s, u, j);
          if (no === 'notKnown') return '';
          const tip = no ? t(`why.${no}` as StringKey) : t(`jobInfo.${j}` as StringKey);
          // work that cannot be done here stays small: its name, with the reason on hover
          return no
            ? `<button data-job="${j}" class="no" disabled title="${tip}"><b>${t(`job.${j}` as StringKey)}</b></button>`
            : `<button data-job="${j}" title="${tip}"><b>${t(`job.${j}` as StringKey)}</b><span>${t(`jobInfo.${j}` as StringKey)} · ${this.turnsText(jobTurns(s, u.owner, j))}</span></button>`;
        }).join('');
        if (list) jobs = `<p class="sub">${t('act.work')}</p><div class="builds jobs">${list}</div>`;
      }
      let status = t('unit.moves', { left: this.movesText(u.moves), all: this.movesText(maxMoves(s, u)) });
      if (u.hp < 10) status += ` · ${t('unit.hp', { hp: u.hp })}`;
      if (isBoat(u)) status += ` · ${t('unit.carries', { n: passengers(s, u).length, m: UNITS[u.kind].carries ?? 0 })}`;
      const boat = u.aboard >= 0 ? s.units.find((o) => o.id === u.aboard) : undefined;
      const riding = boat ? `<p class="info riding">⛵ ${t('unit.riding', { boat: t(`unit.${boat.kind}` as StringKey) })}</p>` :
        isBoat(u) && !passengers(s, u).length ? `<p class="info riding">⛵ ${t('unit.boatHelp')}</p>` : '';
      if (u.job) {
        const job = t(`job.${u.job.kind}` as StringKey);
        status = u.job.left <= 1 ? t('unit.working1', { job }) : t('unit.working', { job, n: u.job.left });
      } else if (u.fortified) status = t('unit.fortified');
      else if (u.goal >= 0) {
        const path = findPath(s, u, u.goal);
        if (path) status += ` · ${t('unit.going', { turns: pathTurns(s, u, path).at(-1)! })}`;
      }
      let note = port && full ? `<p class="note">${t('route.full', { city: port.name })}</p>` : '';
      if (u.kind === 'gardener' && u.keep) {
        status += ` · ${t('unit.keeps')}`;
        // nothing useful nearby: it waits, and says so (send it somewhere with work, or give it a job)
        if (!u.job && u.goal < 0 && !u.fortified && !gardenerJob(s, u)) note = `<p class="note">${t('unit.keepsIdle')}</p>`;
      }
      if (this.canExplore(u) && u.explore) status += ` · ${t('unit.explores')}`;
      p.innerHTML =
        `<h2><b style="background:${css(me.color)}"></b>${u.name ? `${'⭐'.repeat(starsOf(u))} ` : ''}${this.unitName(u)}</h2>` +
        `<p class="info">${t(`unitInfo.${u.kind}` as StringKey)}${isFighter(u) ? ` <span class="stats">${t('unit.stats', { a: attackOf(u), d: UNITS[u.kind].defense * (hasSkill(u, 'steady') ? STEADY : 1) })}</span>` : ''}</p>${this.skillsHtml(u)}<p class="status">${status}</p>${note}` +
        (why ? `<p class="why">${t(`why.${why}` as StringKey)}</p>` : '') + riding + this.attackHtml(u) +
        `<div class="acts">${acts.join('')}</div>` + jobs;
      p.querySelector('[data-act="look"]')?.addEventListener('click', () => { const f = findAt(s, u.at); if (f) this.enqueue(() => this.showFind(u, f)); });
      p.querySelector('[data-act="sealook"]')?.addEventListener('click', () => this.enqueue(() => this.showSeaPlace(u, place!)));
      p.querySelector('[data-act="route"]')?.addEventListener('click', () => this.enqueue(() => this.showRoute(u, port!)));
      p.querySelector('[data-act="star"]')?.addEventListener('click', () => this.enqueue(() => this.showStar(u)));
      p.querySelector('[data-act="found"]')?.addEventListener('click', () => this.found());
      p.querySelector('[data-act="fortify"]')?.addEventListener('click', () => this.fortify());
      p.querySelector('[data-act="wait"]')?.addEventListener('click', () => this.wait());
      p.querySelector('[data-act="upgrade"]')?.addEventListener('click', () => this.doUpgrade());
      p.querySelector('[data-act="stop"]')?.addEventListener('click', () => this.stopWalking());
      p.querySelector('[data-act="stopwork"]')?.addEventListener('click', () => this.stopJob());
      p.querySelector('[data-act="keep"]')?.addEventListener('click', () => this.toggleKeep());
      p.querySelectorAll<HTMLButtonElement>('[data-job]').forEach((el) => el.addEventListener('click', () => this.doJob(el.dataset.job as Job)));
    } else if (this.sel.kind === 'city') {
      const c = s.cities.find((x) => x.id === (this.sel as { id: number }).id);
      if (!c) return this.clearSel();
      b.setSelect(c.at);
      const work = cityWork(s, c);
      b.showCityRange(work.tiles);
      const f = surplus(s, c), grow = turnsToGrow(s, c), need = needFor(s, c);
      const growText = f < 0 ? t('city.hungry') : grow === Infinity ? t('city.noGrow') : grow === 1 ? t('city.grows1') : t('city.grows', { n: grow });
      const opts = buildOptions(s, c);
      const btn = (id: BuildId): string => {
        const small = isUnit(id) && c.size < UNITS[id].minSize ? ` · ${t('city.needSize', { n: UNITS[id].minSize })}` : '';
        const breaks = id === 'factory' && hasPact(s);
        const info = isUnit(id) ? t(`unitInfo.${id}` as StringKey) : isWonder(id) ? t(`wonderInfo.${id}` as StringKey)
          : isProject(id) ? `${t(`projInfo.${id}` as StringKey)} (${this.projectNow(id, c)})` : t(`bldInfo.${id}` as StringKey);
        const tip = info + (breaks ? ` ${t('city.pactWarn')}` : '');
        return `<button data-build="${id}" class="${c.build === id ? 'on' : ''}${breaks ? ' breaks' : ''}${isWonder(id) ? ' wonder' : ''}${isProject(id) ? ' project' : ''}" title="${tip}"><b>${this.buildName(id)}</b><span>${this.turnsText(turnsToBuild(s, c, id))}${small}</span></button>`;
      };
      const units = opts.filter(isUnit).map(btn).join('');
      const blds = opts.filter((id) => !isUnit(id) && !isWonder(id) && !isProject(id) && !isStalk(id)).map(btn).join('');
      const stalk = opts.includes('stalk') ? `<button data-build="stalk" class="project stalk${c.build === 'stalk' ? ' on' : ''}" title="${t('stalk.what')}"><b>${t(stalkOf(s, 0) ? 'stalk.feed' : 'stalk.plant')}</b><span>${t('stalk.gives', { n: work.total.work })}</span></button>` : '';
      const wonders = opts.filter(isWonder).map(btn).join('');
      const projects = opts.filter(isProject).map(btn).join('');
      const cost = c.build ? costFor(s, c.owner, c.build) : 1;
      const has = (c.blds.length ? `<p class="info has">${t('city.has', { list: c.blds.map((k: BuildingKind) => t(`bld.${k}` as StringKey)).join(', ') })}</p>` : '') +
        (c.wonders.length ? `<p class="info has wonders">🏛 ${t('city.hasWonders', { list: c.wonders.map((k) => t(`wonder.${k}` as StringKey)).join(', ') })}</p>` : '');
      const doing = c.build === 'stalk' ? t('stalk.feeding', { n: work.total.work }) : c.build ? `${this.buildName(c.build)}: ${c.work} / ${cost}` : t('city.nothing');
      p.innerHTML =
        `<h2><b style="background:${css(me.color)}"></b>${c.name}${c.capital ? ` <small>${t('city.capital')}</small>` : ''}</h2>` +
        `<p class="status">${t('city.size', { size: c.size })} · ${growText}</p>` +
        `<div class="bar food"><i style="width:${Math.min(100, (c.food / need) * 100)}%"></i><span>${t('city.food', { food: c.food, need })}</span></div>` +
        `<p class="info">${t('city.yield', { yield: yieldText(work.total) })}</p>` + this.routesHtml(c) + has + this.cityPlanetHtml(c) +
        (c.retired ? `<p class="info retired">🏭 ${t('city.retired')}</p>` : '') +
        (gardenWaiting(s) === c ? `<p class="info garden-wait">${t('garden.city', { h: Math.round(s.health) })}</p>` : '') +
        (c.blds.includes('factory') ? `<div class="acts"><button data-act="retire" class="retire">🏭 ${t('act.retire')}</button></div>` : '') +
        (c.build === 'factory' && hasPact(s) ? `<p class="why">${t('city.pactWarn')}</p>` : '') +
        `<p class="sub">${t('city.building')}</p>` +
        `<div class="bar work${c.build ? '' : ' idle'}"><i style="width:${c.build === 'stalk' ? ((stalkOf(s, 0)?.grown ?? 0) / MOON) * 100 : c.build ? Math.min(100, (c.work / cost) * 100) : 0}%"></i><span>${doing}</span></div>` +
        (stalk ? `<p class="sub small">🌱 ${t('stalk.title')}</p><div class="builds">${stalk}</div>` : '') +
        // planet projects come first: they are few, they come late, and they matter most then
        (projects ? `<p class="sub small">${t('city.projects')}</p><div class="builds">${projects}</div>` : '') +
        `<p class="sub small">${t('city.units')}</p><div class="builds">${units}</div>` +
        (blds ? `<p class="sub small">${t('city.buildings')}</p><div class="builds">${blds}</div>` : '') +
        (wonders ? `<p class="sub small">${t('city.wonders')}</p><div class="builds">${wonders}</div>` : '');
      p.querySelectorAll<HTMLButtonElement>('[data-cargo]').forEach((el) => el.addEventListener('click', () => {
        const r = s.routes?.find((x) => x.id === Number(el.dataset.route));
        if (!r) return;
        r.cargo = el.dataset.cargo as Cargo;
        sfx('click');
        this.save();
        this.sync();
        this.refresh();
      }));
      p.querySelectorAll<HTMLButtonElement>('[data-build]').forEach((el) => el.addEventListener('click', () => this.setBuild(c, el.dataset.build as BuildId)));
      p.querySelector('[data-act="retire"]')?.addEventListener('click', () => this.askRetire(c));
    } else {
      const i = this.sel.at;
      b.setSelect(i);
      p.innerHTML = this.tileHtml(i, true);
    }
  }

  /** What a veteran is good at. */
  private skillsHtml(u: Unit): string {
    if (!u.wins) return '';
    const l = (u.skills ?? []).map((k) => `<b>${t(`skill.${k}` as StringKey)}</b>: ${t(`skill.${k}.does` as StringKey)}`);
    return `<p class="info skills">${[...l, u.wins === 1 ? t('unit.wins1') : t('unit.wins', { n: u.wins })].join(' · ')}</p>`;
  }

  /** What a planned attack will be, in words. */
  private attackHtml(u: Unit): string {
    const s = this.s!, pd = this.pending;
    if (!pd?.attack) return '';
    const i = pd.to, city = cityAt(s, i);
    const foe = unitsAt(s, i).find((x) => x.owner !== 0);
    const owner = foe?.owner ?? city?.owner ?? 0;
    const people = the(s.players[owner].people);
    let text: string;
    if (pd.attack === 'peace') text = t('attack.peace', { people });
    else if (pd.attack === 'walk') text = foe ? t('attack.chase', { enemy: t(`unit.${foe.kind}` as StringKey), people }) : t('attack.walkIn', { name: city!.name });
    else {
      const d = defenderAt(s, i, 0)!;
      const p = winChance(s, u, i), pct = Math.round(p * 100);
      const enemy = t(`unit.${d.kind}` as StringKey);
      text = isThrow(s, u, i) ? t('attack.throw', { enemy, people, pct }) : t('attack.plan', { enemy, people, odds: t(`odds.${oddsOf(p)}` as StringKey), pct });
    }
    return `<p class="attack">${text}</p>`;
  }

  private tileHtml(i: number, big = false): string {
    const s = this.s!;
    if (!s.players[0].seen[i]) return `<p class="info">${t('tile.cloud')}</p>`;
    const tile = s.tiles[i], y = cityTileYield(s, 0, i);
    const extras = [
      tile.river ? t('tile.river') : '', tile.bonus ? t(`bonus.${tile.bonus}` as StringKey) : '',
      tile.imp ? t(`tile.${tile.imp}` as StringKey) : '', tile.road ? t('tile.road') : '',
    ].filter(Boolean).join(', ');
    const name = t(`terrain.${tile.t}` as StringKey) + (extras ? ` (${extras})` : '');
    const city = cityAt(s, i);
    const who = city && city.owner !== 0 ? `<p class="theirs"><b style="color:${css(s.players[city.owner].color)}">●</b> ${city.name}: ${s.players[city.owner].people}</p>` : '';
    const land = landOwners(s)[i];
    const landLine = land > 0 && !city ? `<p class="info">${t('tile.land', { people: the(s.players[land].people) })}</p>` : '';
    const foes = this.vis[i] ? unitsAt(s, i).filter((u) => u.owner !== 0) : [];
    const foeLine = foes.length
      ? `<p class="theirs"><b style="color:${css(s.players[foes[0].owner].color)}">●</b> ${foes.map((u) => t(`unit.${u.kind}` as StringKey) + (u.hp < 10 ? ` (${u.hp}/10)` : '')).join(', ')}</p>`
      : '';
    const land0 = tile.ice ?? tile.was;
    const under = land0 ? `<p class="info under">${t(tile.ice ? 'tile.ice' : 'tile.was', { land: t(`terrain.${land0}` as StringKey).toLowerCase() })}</p>` : '';
    const f = s.finds?.find((x) => x.at === i);
    const old = f ? `<p class="info old">✨ ${t(f.by < 0 ? 'tile.find' : 'tile.findDone', { name: t(`find.${f.kind}` as StringKey) })}</p>` : '';
    const sp = seaMark(s, i);
    const sea = sp ? `<p class="info old">✨ ${sp.by < 0 ? t('sea.nobody', { name: t(`sea.${sp.kind}` as StringKey) }) : t('sea.reef', { food: BONUS.fish.food })}</p>` : '';
    const names = (s.routes ?? []).filter((r) => r.way.includes(i)).map((r) => [r.a, r.b].map((id) => s.cities.find((c) => c.id === id)?.name ?? '?'));
    const lanes = names.map(([a, b]) => `<p class="info">⛵ ${t('route.tile', { a, b })}</p>`).join('');
    const great = tile.place ? `<p class="info old"><b>${t(`place.${tile.place}` as StringKey)}</b>: ${t('tile.place', { gives: this.gives(tile.place) })}${s.health < PLACE_HEALTH ? ` ${t('tile.placeSick', { h: Math.round(s.health) })}` : ''}</p>` : '';
    const enter = TERRAIN[tile.t].land && TERRAIN[tile.t].move === 0 ? ` · ${t('tile.noEnter')}` : '';
    return `${big ? `<h2>${name}</h2>` : `<b>${name}</b>`}<p class="info">${t('tile.yield', { yield: yieldText(y) })}${enter}</p>${great}${old}${sea}${lanes}${under}${who}${landLine}${foeLine}`;
  }

  // ================================================================ camera and input

  private lookAt(i: number, snap = false): void {
    const p = center(i, this.s!.w);
    this.goal.set(p.x, 0, p.z + LOOK_BACK);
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
          const s = this.s, c = cityAt(s, i);
          const theirs = (this.vis[i] && unitsAt(s, i).some((x) => x.owner !== 0)) || (c && c.owner !== 0);
          if (theirs && isFighter(u)) {
            // at once: attack when it can, else walk next to it
            this.planAttack(u, i);
            if (this.pending?.attack && this.pending.to === i) this.attack(u, i);
            else if (this.pending) this.go(u, this.pending.to);
          } else if (findPath(s, u, i)) this.go(u, i);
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
      else if (e.key === 'u' || e.key === 'U') this.doUpgrade();
      else if (e.key === 'k' || e.key === 'K') this.toggleKeep();
      else if (e.key === 'r' || e.key === 'R') this.showResearch();
      else if (e.key === 'p' || e.key === 'P') this.showPeoples();
      else if (e.key === 'g' || e.key === 'G') this.showPlanet();
      else if (e.key === 'v' || e.key === 'V') this.showWinning();
      else if (e.key === 't' || e.key === 'T') this.showStalk();
      else if (e.key === 'm' || e.key === 'M') this.toggleSound();
    });
    addEventListener('keyup', (e) => this.held.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key));
    addEventListener('blur', () => this.held.clear());
  }

  /** What the controller does here: its spot is the tile in the middle of the picture (where lookAt puts things). */
  private padHost(): PadHost {
    return {
      menuOpen: () => this.hud.menuOpen,
      mapOpen: () => !!this.s && !this.demo && !this.hud.menuOpen && !this.lookUp,
      move: (x, y, dt) => {
        const sp = this.dist * 0.8 * dt;
        this.goal.x += x * sp;
        this.goal.z += y * sp;
        this.target.lerp(this.goal, Math.min(1, dt * 12)); // (the spot is the map under it: no trailing behind)
      },
      settle: () => { const i = this.padTile(); if (i >= 0) this.lookAt(i); },
      zoom: (by) => { this.distGoal = Math.max(7, Math.min(28, this.distGoal * (1 + by * 1.6))); },
      click: () => this.clickTile(this.padTile()),
      back: () => {
        if (this.hud.menuEscape()) return;
        if (this.pending) { this.pending = null; this.refresh(); } else this.clearSel();
      },
      next: () => this.endOrNext(),
      nextUnit: () => this.nextUnit(),
      pause: () => this.pause(),
    };
  }
  private padTile(): number {
    return this.s ? tileAt(this.goal.x, this.goal.z - LOOK_BACK, this.s.w, this.s.h) : -1;
  }

  private placeCamera(): void {
    const l = this.lookUp, u = this.upNow * this.upNow * (3 - 2 * this.upNow);
    const pitch = this.pitch + (0.16 - this.pitch) * u, d = this.dist * (1 - u) + 11 * u;
    const lift = l ? Math.max(1.2, this.stalks.focusOf(l.city) - 1.1) * u : 0;
    this.camera.position.set(this.target.x, Math.sin(pitch) * d + lift, this.target.z + Math.cos(pitch) * d);
    this.camera.lookAt(this.target.x, this.target.y + lift, this.target.z);
  }

  // ================================================================ the loop

  /** Looks up along a beanstalk for a while: the camera sinks, turns to it, and follows its tip. */
  private watchStalk(k: Stalk, hold: number, done?: () => void): void {
    const c = this.s!.cities.find((x) => x.id === k.city);
    if (!c) return done?.();
    const p = center(c.at, this.s!.w);
    this.goal.set(p.x, 0, p.z);
    this.lookUp = { city: k.city, t: 0, hold, ...(done ? { done } : {}) };
  }
  private followStalk(dt: number): void {
    const l = this.lookUp;
    this.hud.root.classList.toggle('watching', !!l && l.t < l.hold);
    const to = l && l.t < l.hold ? 1 : 0;
    this.upNow = Math.max(0, Math.min(1, this.upNow + Math.sign(to - this.upNow) * dt * 0.9));
    if (!l) return;
    const c = l.t < l.hold && this.s!.cities.find((x) => x.id === l.city);
    if (c) this.goal.copy(this.board!.top(c.at)).setY(0); // (whatever was picked meanwhile)
    l.t += dt;
    if (l.t >= l.hold && l.done) { const f = l.done; delete l.done; f(); }
    if (l.t >= l.hold && this.upNow <= 0) this.lookUp = null;
  }

  /** The sky, haze, and sunlight follow the planet's health: clear and blue when fresh, brown and dim when sick. */
  private tintSky(): void {
    const k = Math.max(0, Math.min(1, (90 - this.skyH) / 60));
    const bg = this.scene.background as THREE.Color, fog = this.scene.fog as THREE.Fog;
    bg.setHex(0x9fd8f5).lerp(SICK_SKY, k);
    fog.color.copy(bg);
    // far away while fresh (no haze at all); closer and thicker as the planet gets sick
    fog.near = this.dist * (6 - 5 * k);
    fog.far = this.dist * (12 - 9.4 * k);
    this.sun.color.setHex(0xfff2dc).lerp(SICK_SUN, k);
    this.sun.intensity = 2.2 - 0.6 * k;
    this.sky.intensity = 1.5 - 0.3 * k;
  }

  private frame(): void {
    requestAnimationFrame(() => this.frame());
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.pad.update(Math.min(0.25, (now - this.last) / 1000));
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
      this.life.update(dt, this.time, s.players[0].seen);
      this.finds.update(dt, this.time);
      this.seaView.update(dt, this.time);
      this.stalks.update(dt, this.time, this.upNow);
      this.followStalk(dt);
      this.skyH += ((this.demo ? 100 : s.health) - this.skyH) * Math.min(1, dt * 1.5);
      this.tintSky();
      this.listen(dt);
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
      for (const v of this.cities.values()) v.update(this.time, dt);
      for (let k = this.puffs.length - 1; k >= 0; k--) {
        const p = this.puffs[k];
        p.update(dt);
        if (!p.alive) {
          this.scene.remove(p.group);
          p.dispose();
          this.puffs.splice(k, 1);
        }
      }
      if (this.autoNext > 0) {
        this.autoNext -= dt;
        if (this.autoNext <= 0) {
          // on to the next unit, unless you picked another one meanwhile (a bean on the way keeps its pick then)
          const u = selId >= 0 ? this.unit(selId) : undefined;
          if ((selId < 0 || selId === this.autoFor) && (!u || u.moves <= 0 || u.goal >= 0)) this.nextUnit();
        }
      }
      this.hoverTip();
      this.placeTags();
    }
    this.renderer.render(this.scene, this.camera);
  }

  private hoverTip(): void {
    const tip = this.hud.tip;
    const pad = this.pad.on && !this.demo && !this.lookUp;
    const i = this.hud.menuOpen ? -1 : pad ? this.padTile() : this.mouse.in && !this.drag?.moved ? this.tileUnder(this.mouse.x, this.mouse.y) : -1;
    if (i !== this.hover) {
      this.hover = i;
      this.board!.setHover(i);
      if (i >= 0) tip.innerHTML = this.tileHtml(i);
    }
    tip.hidden = i < 0;
    if (i >= 0 && pad) {
      const r = this.renderer.domElement.getBoundingClientRect(), v = this.board!.top(i).project(this.camera);
      tip.style.left = `${r.left + (v.x * 0.5 + 0.5) * r.width + 62}px`;
      tip.style.top = `${r.top + (-v.y * 0.5 + 0.5) * r.height + 10}px`;
    } else if (i >= 0) {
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
      /** The tile under the controller's spot, and whether the controller is in use. */
      pad: () => ({ on: this.pad.on, tile: this.padTile() }),
      endTurn: () => this.doEndTurn(),
      pick: (id: number) => { const u = this.unit(id); if (u) this.selectUnit(u, false); },
      peoples: () => this.showPeoples(),
      /** Rebuilds the board (tests time it). */
      rebuild: () => this.rebuildBoard(),
      /** Redraws after a test changed the state by hand. */
      redraw: () => { this.sync(); this.afterMoves(); this.refresh(); },
      vis: (i: number) => this.vis[i],
      /** What the land shows: a tile's wear and bloom, the birds in the air, and how many cities have dirty air. */
      look: (i: number) => ({ wear: this.board!.shown.wear[i], bloom: this.board!.shown.bloom[i], birds: this.life.flying, smog: this.board!.smog.size }),
      tileUnder: (x: number, y: number) => this.tileUnder(x, y),
      /** Lets the look of the land and the life around it run on by some seconds (tests do not wait for it). */
      passTime: (sec: number) => { for (let k = 0; k < sec * 20; k++) { this.time += 0.05; this.board!.update(0.05, this.time); this.life.update(0.05, this.time, this.s!.players[0].seen); } },
      sights: () => this.life.sights(),
      finds: () => this.finds.counts,
      sea: () => this.seaView.counts,
      stalks: () => this.stalks.count,
      stalkCard: () => this.showStalk(),
      watch: (sec: number) => { for (let k = 0; k < sec * 20; k++) { this.time += 0.05; this.stalks.update(0.05, this.time, this.upNow); this.followStalk(0.05); this.target.lerp(this.goal, 0.3); } },
      /** Strokes and triangles of one picture, with and without what there is to find. */
      cost: () => [true, false].map((on) => { this.finds.group.visible = on; this.renderer.render(this.scene, this.camera); const r = this.renderer.info.render; this.finds.group.visible = true; return [r.calls, r.triangles]; }),
      /** Shows a turn event as if it just happened (tests use it for rare rival offers). */
      event: (e: TurnEvent) => this.event(e),
    };
  }
}
