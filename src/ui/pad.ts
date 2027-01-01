// The game on a controller. The left stick moves the spot in the middle of the picture over the map (let go, and it
// settles on a tile) and the D-pad steps between the buttons on the screen; A is the click for both. In a menu the
// stick and the D-pad both walk the buttons. The first touch of the controller shows its hints, and the mouse or a key
// takes them away again.
import { t, type StringKey } from '../strings';

export type PadButton = 'a' | 'b' | 'x' | 'y' | 'start' | 'up' | 'down' | 'left' | 'right';
const AT: Record<PadButton, number> = { a: 0, b: 1, x: 2, y: 3, start: 9, up: 12, down: 13, left: 14, right: 15 };
const WAYS = ['up', 'down', 'left', 'right'] as const;
type Way = (typeof WAYS)[number];
const STEP: Record<Way, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

const DEAD = 0.25;
/** A held direction goes again after this long, and then this often (seconds). */
const AGAIN = 0.4, OFTEN = 0.13;
const USABLE = 'button:not(:disabled):not([hidden])';

/** What the game does for the controller. */
export interface PadHost {
  menuOpen(): boolean;
  /** Can the map be used now (a game is on, and no menu is over it)? */
  mapOpen(): boolean;
  /** Moves the spot over the map (x right, y down, 1 is full speed), or settles it on its tile. */
  move(x: number, y: number, dt: number): void;
  settle(): void;
  zoom(by: number): void;
  click(): void;
  /** One step back: a menu's way out, a planned walk, or what is picked. */
  back(): void;
  next(): void;
  nextUnit(): void;
  pause(): void;
}

export class Pad {
  /** The controller is what is being used (its hints show, and the tile tip follows its spot). */
  on = false;
  private readonly was = new Set<PadButton>();
  private heldFor = 0;
  private heldWay: Way | null = null;
  private moving = false;
  /** The button the D-pad stands on, and how to find it again when its panel is drawn anew. */
  private spot: { el: HTMLElement; key: string; n: number } | null = null;
  private readonly hints: HTMLElement;
  private hintText = '';
  private sony = false;

  constructor(private readonly root: HTMLElement, private readonly menu: HTMLElement, private readonly host: PadHost) {
    this.hints = document.createElement('div');
    this.hints.className = 'padhints';
    this.hints.hidden = true;
    root.append(this.hints);
    const off = (e: Event): void => {
      // (a click made by the controller is not the mouse, and a mouse that only shakes is not being used)
      if (!e.isTrusted || (e instanceof PointerEvent && e.type === 'pointermove' && Math.hypot(e.movementX, e.movementY) < 3)) return;
      this.use(false);
    };
    for (const k of ['pointermove', 'pointerdown', 'keydown', 'wheel']) addEventListener(k, off, { capture: true, passive: true });
  }

  private use(on: boolean): void {
    if (this.on === on) return;
    this.on = on;
    this.root.classList.toggle('pad', on);
    if (!on) this.leave();
  }

  /** Reads the controller; call it once a frame. */
  update(dt: number): void {
    const pads = [...(navigator.getGamepads?.() ?? [])].filter((p): p is Gamepad => !!p?.connected);
    const pad = pads.find((p) => p.mapping === 'standard' && busy(p)) ?? pads.find((p) => p.mapping === 'standard') ?? pads[0];
    if (!pad) {
      this.was.clear();
      if (this.on) this.use(false);
      return;
    }
    const down = (b: PadButton): boolean => !!pad.buttons[AT[b]]?.pressed;
    const fresh = new Set<PadButton>();
    for (const b of Object.keys(AT) as PadButton[]) {
      if (down(b) && !this.was.has(b)) fresh.add(b);
      if (down(b)) this.was.add(b); else this.was.delete(b);
    }
    const [lx, ly, , ry] = [0, 1, 2, 3].map((i) => bend(pad.axes[i] ?? 0));
    if (!this.on && !busy(pad)) return;
    this.sony = /054c|dualshock|dualsense|playstation/i.test(pad.id);
    this.use(true);

    const inMenu = this.host.menuOpen();
    const way = this.way(down, inMenu ? lx : 0, inMenu ? ly : 0, dt);
    if (inMenu) {
      this.moving = false;
      if (ry) this.scroller()?.scrollBy(0, ry * 900 * dt);
      if (way) this.walk(way);
      if (fresh.has('a')) this.press();
      else if (fresh.has('b') || fresh.has('start')) { this.leave(); this.host.back(); }
    } else if (this.host.mapOpen()) {
      if (lx || ly) {
        this.leave();
        this.moving = true;
        this.host.move(lx, ly, dt);
      } else if (this.moving) {
        this.moving = false;
        this.host.settle();
      }
      const z = ry + (pad.buttons[6]?.value ?? 0) - (pad.buttons[7]?.value ?? 0);
      if (Math.abs(z) > 0.1) this.host.zoom(z * dt);
      if (way) this.walk(way);
      if (fresh.has('a')) { if (this.here()) this.press(); else this.host.click(); }
      else if (fresh.has('b')) { if (this.here()) this.leave(); else this.host.back(); }
      else if (fresh.has('x')) { this.leave(); this.host.next(); }
      else if (fresh.has('y')) { this.leave(); this.host.nextUnit(); }
      else if (fresh.has('start')) { this.leave(); this.host.pause(); }
    }
    this.showHints();
  }

  /** The direction that counts this frame: at once when pushed, then again and again while it is held. */
  private way(down: (b: PadButton) => boolean, x: number, y: number, dt: number): Way | null {
    const stick: Way | null = Math.max(Math.abs(x), Math.abs(y)) < 0.4 ? null : Math.abs(x) > Math.abs(y) ? (x < 0 ? 'left' : 'right') : y < 0 ? 'up' : 'down';
    const now = WAYS.find((w) => down(w)) ?? stick;
    if (now !== this.heldWay) {
      this.heldWay = now;
      this.heldFor = 0;
      return now;
    }
    if (!now) return null;
    this.heldFor += Math.min(dt, 0.05); // (one slow picture is not a long press)
    if (this.heldFor < AGAIN) return null;
    this.heldFor -= OFTEN;
    return now;
  }

  // ================================================================ the buttons on the screen

  private buttons(): HTMLElement[] {
    const from = this.host.menuOpen() ? this.menu : this.root;
    return [...from.querySelectorAll<HTMLElement>(USABLE)].filter((b) => b.offsetParent !== null && (from === this.menu || !this.menu.contains(b)) && !b.closest('.labels'));
  }

  /** The button the D-pad stands on, or null (found again when its panel was drawn anew). */
  private here(): HTMLElement | null {
    const s = this.spot, all = s || this.host.menuOpen() ? this.buttons() : [];
    if (s && all.includes(s.el)) return s.el;
    if (s) {
      const same = all.filter((b) => keyOf(b) === s.key);
      const el = same.length === 1 ? same[0] : all[s.n] && keyOf(all[s.n]) === s.key ? all[s.n] : undefined;
      if (el) return this.stand(el);
      this.spot = null;
    }
    // a menu puts its own first choice forward (and a card that comes by itself does not); research: what can be chosen
    const f = (this.host.menuOpen() && this.menu.querySelector('.tech.can')) || document.activeElement;
    return this.host.menuOpen() && f instanceof HTMLElement && all.includes(f) ? this.stand(f) : null;
  }

  private stand(el: HTMLElement): HTMLElement {
    this.root.querySelector('.padon')?.classList.remove('padon');
    el.classList.add('padon');
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    this.spot = { el, key: keyOf(el), n: this.buttons().indexOf(el) };
    return el;
  }

  /** Off the buttons, back to the map. */
  private leave(): void {
    this.root.querySelector('.padon')?.classList.remove('padon');
    if (this.spot && !this.host.menuOpen()) this.spot.el.blur();
    this.spot = null;
  }

  private walk(way: Way): void {
    const all = this.buttons(), cur = this.here();
    if (!all.length) return;
    if (!cur) {
      // the first step: into the menu, or to what Sprout points at, what is picked, Sprout, or the big button
      const first = this.host.menuOpen() ? all[0] : all.find((b) => b.matches('.glow, .glow *')) ?? all.find((b) => b.closest('.panel')) ?? all.find((b) => b.closest('.sprout')) ?? all.find((b) => b.id === 'end') ?? all[0];
      this.stand(first);
      return;
    }
    const [dx, dy] = STEP[way], a = cur.getBoundingClientRect();
    let best: HTMLElement | null = null, least = Infinity;
    const ahead: { b: HTMLElement; r: DOMRect; far: number }[] = [];
    for (const b of all) {
      if (b === cur) continue;
      const r = b.getBoundingClientRect();
      // how far ahead it is, and how far to the side (nothing to the side when the two overlap)
      const on = dx ? (dx > 0 ? r.left - a.right : a.left - r.right) : dy > 0 ? r.top - a.bottom : a.top - r.bottom;
      if (on < -6) continue;
      const side = dx ? gap(a.top, a.bottom, r.top, r.bottom) : gap(a.left, a.right, r.left, r.right);
      const mid = dx ? Math.abs(r.top + r.bottom - a.top - a.bottom) / 2 : Math.abs(r.left + r.right - a.left - a.right) / 2;
      const far = Math.max(0, on) + side * 2.5 + mid * 0.15;
      ahead.push({ b, r, far });
      if (far < least) { least = far; best = b; }
    }
    // up and down go row by row: one that lies wholly before the best, off to the side, comes first
    while (dy && best) {
      const t = best.getBoundingClientRect();
      const more = ahead.filter((o) => o.b !== best && (dy > 0 ? o.r.bottom <= t.top + 2 : o.r.top >= t.bottom - 2)).sort((p, q) => p.far - q.far)[0];
      if (!more) break;
      best = more.b;
    }
    if (best) this.stand(best);
  }

  private press(): void {
    const b = this.here();
    if (!b) return this.walk('down'); // (a card that came by itself: the first press only steps into it)
    b.click();
  }

  /** What the right stick scrolls in a menu: the part that has more than it shows. */
  private scroller(): HTMLElement | null {
    return [...this.menu.querySelectorAll<HTMLElement>('.card, .card *')].find((e) => e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY)) ?? null;
  }

  private showHints(): void {
    const menu = this.host.menuOpen(), on = !!this.here();
    const k = (b: 'a' | 'b' | 'x' | 'y'): string => `<kbd class="${b}">${this.sony ? { a: '✕', b: '○', x: '□', y: '△' }[b] : b.toUpperCase()}</kbd>`;
    const say = (b: 'a' | 'b' | 'x' | 'y', key: StringKey): string => `<span>${k(b)} ${t(key)}</span>`;
    const html = menu ? say('a', 'pad.choose') + say('b', 'pad.back')
      : on ? say('a', 'pad.press') + say('b', 'pad.map')
        : say('a', 'pad.pick') + say('x', 'pad.next') + say('y', 'pad.unit') + `<span><kbd>✚</kbd> ${t('pad.buttons')}</span>` + say('b', 'pad.back');
    if (html !== this.hintText) this.hints.innerHTML = this.hintText = html;
    this.hints.classList.toggle('inmenu', menu);
    this.hints.hidden = false;
  }
}

const bend = (v: number): number => (Math.abs(v) < DEAD ? 0 : Math.sign(v) * ((Math.abs(v) - DEAD) / (1 - DEAD)) ** 1.5);
const busy = (p: Gamepad): boolean => p.buttons.some((b) => b.pressed) || p.axes.slice(0, 4).some((v) => Math.abs(v) > 0.4);
/** The room between two stretches (0 when they overlap). */
const gap = (a0: number, a1: number, b0: number, b1: number): number => Math.max(0, b0 - a1, a0 - b1);
/** What makes a button itself: its data and id, or its place in its list. */
function keyOf(b: HTMLElement): string {
  const d = Object.entries(b.dataset).map(([k, v]) => `${k}=${v}`).join();
  return b.id || d || `${b.parentElement?.className}#${b.parentElement ? [...b.parentElement.children].indexOf(b) : 0}`;
}
