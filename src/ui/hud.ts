// The HTML layer over the board: top bar, the panel for what is picked, the end-turn button, toasts, the tile tip,
// city name tags, and menus (title, pause, controls).

export interface MenuItem {
  label: string;
  act: () => void;
  cls?: string;
}

export class Hud {
  readonly root: HTMLElement;
  readonly top: HTMLElement;
  readonly panel: HTMLElement;
  readonly endBtn: HTMLButtonElement;
  readonly tip: HTMLElement;
  readonly labels: HTMLElement;
  private readonly toasts: HTMLElement;
  private readonly menuEl: HTMLElement;
  private menuBack: (() => void) | null = null;

  constructor(parent: HTMLElement) {
    this.root = div('hud', parent);
    this.labels = div('labels', this.root);
    this.top = div('top', this.root);
    this.panel = div('panel', this.root);
    this.panel.hidden = true;
    this.endBtn = document.createElement('button');
    this.endBtn.id = 'end';
    this.root.append(this.endBtn);
    this.tip = div('tip', this.root);
    this.tip.hidden = true;
    this.toasts = div('toasts', this.root);
    this.menuEl = div('menu', this.root);
    this.menuEl.hidden = true;
  }

  toast(html: string, secs = 3.5): void {
    const t = div('toast', this.toasts);
    t.innerHTML = html;
    setTimeout(() => t.classList.add('out'), secs * 1000);
    setTimeout(() => t.remove(), secs * 1000 + 500);
    while (this.toasts.children.length > 4) this.toasts.firstElementChild!.remove();
  }

  /** Takes the messages away (a card that shows something on the board needs the room). */
  clearToasts(): void {
    this.toasts.innerHTML = '';
  }

  /** The menu's element, for binding a card's own buttons. */
  get menuRoot(): HTMLElement {
    return this.menuEl;
  }

  get menuOpen(): boolean {
    return !this.menuEl.hidden;
  }

  /** A centred menu card. `back` runs on Esc (and is the card's way out).
   * `pick`: a choice that matters and a card that comes by itself: nothing is picked by a Space or Enter meant for the
   * board; 1, 2, 3 (or Tab) choose. */
  menu(o: { title: string; html?: string; items: MenuItem[]; back?: () => void; cls?: string; pick?: boolean }): void {
    this.menuEl.hidden = false;
    this.menuEl.className = `menu ${o.cls ?? ''}`;
    this.menuEl.innerHTML = `<div class="card"><h1>${o.title}</h1>${o.html ? `<div class="body">${o.html}</div>` : ''}<div class="items"></div></div>`;
    const items = this.menuEl.querySelector('.items')!;
    for (const it of o.items) {
      const b = document.createElement('button');
      b.className = it.cls ?? '';
      b.innerHTML = it.label;
      b.addEventListener('click', () => it.act());
      items.append(b);
    }
    this.menuBack = o.back ?? null;
    if (!o.pick) return (items.querySelector('button') as HTMLButtonElement | null)?.focus();
    const card = this.menuEl.querySelector('.card') as HTMLElement;
    card.tabIndex = -1;
    card.focus();
    card.addEventListener('keydown', (e) => {
      const b = items.children[Number(e.key) - 1] as HTMLButtonElement | undefined;
      if (/^[1-9]$/.test(e.key) && b) b.click();
    });
  }

  closeMenu(): void {
    this.menuEl.hidden = true;
    this.menuBack = null;
  }

  /** Esc on a menu: returns true when the menu took it. */
  menuEscape(): boolean {
    if (this.menuEl.hidden) return false;
    if (this.menuBack) this.menuBack();
    return true;
  }
}

export function div(cls: string, parent?: HTMLElement): HTMLDivElement {
  const d = document.createElement('div');
  d.className = cls;
  parent?.append(d);
  return d;
}

export const css = (hex: number): string => `#${hex.toString(16).padStart(6, '0')}`;
