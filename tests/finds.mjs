// Old places, great places, and veterans in a real browser: every card, what each choice does, the story that stays
// with the profile, a giant that is woken, and a star that is spent.
// Run against a server: URL=http://127.0.0.1:4190/ CHROME=/path/to/chromium node tests/finds.mjs
import { chromium } from 'playwright-core';

const URL = process.env.URL || 'http://127.0.0.1:4190/';
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/opt/pw-browsers/chromium',
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(`page: ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
const snap = (name) => page.screenshot({ path: `tests/shots/finds-${name}.png` });
const st = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__bp.state())));
const ok = (c, m) => { if (!c) throw new Error(m); console.log('•', m); };
/** Puts a unit of yours one step from a tile and walks it in with two clicks. */
const walkIn = async (kind, at) => {
  await page.evaluate(([kind, at]) => {
    const g = window.__bp.state(), w = g.w, me = g.units.find((u) => u.owner === 0 && u.kind === kind);
    const r = Math.floor(at / w), c = at % w, odd = r & 1;
    const near = [[r, c - 1], [r, c + 1], [r - 1, c - 1 + odd], [r - 1, c + odd], [r + 1, c - 1 + odd], [r + 1, c + odd]].map(([a, b]) => a * w + b);
    const land = near.find((i) => !['ocean', 'coast', 'mountains'].includes(g.tiles[i].t) && !g.finds.some((f) => f.at === i));
    Object.assign(me, { at: land, moves: 3, goal: -1, fortified: false, aboard: -1 });
    for (const i of [at, ...near]) g.players[0].seen[i] = 1;
    window.__bp.redraw();
    window.__bp.lookAt(at);
  }, [kind, at]);
  await page.waitForTimeout(500);
  const click = async (i) => { const p = await page.evaluate((k) => window.__bp.screenOf(k), i); await page.mouse.click(p.x, p.y); await page.waitForTimeout(150); };
  await page.evaluate((k) => { const u = window.__bp.state().units.find((x) => x.owner === 0 && x.kind === k); window.__bp.pick(u.id); }, kind);
  await click(at);
  await click(at);
  await page.waitForSelector('.menu.place', { timeout: 8000 });
  await page.waitForTimeout(900);
};
const press = async (sel) => { await page.click(sel); await page.waitForTimeout(500); };

try {
  await page.goto(URL + '?profile=finds', { waitUntil: 'load' });
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.evaluate(() => { window.__bp.start(7); });
  await page.waitForTimeout(600);
  let s = await st();
  ok(s.finds.length >= 8 && s.sights.length === 3, `the map has old places (${s.finds.length}) and three great places`);
  const inView = [...s.finds, ...s.sights].filter((f) => s.players[0].seen[f.at]).length;
  ok(await page.evaluate(() => window.__bp.finds().all) === inView && inView <= 2, `only what you have seen stands on the board (${inView})`);

  // before the first city there is nowhere to bring things home to
  const lib = s.finds.find((f) => f.kind === 'library');
  await walkIn('scout', lib.at);
  ok(/The old library/.test(await page.textContent('.menu h1')) && /page 1 of 8/.test(await page.textContent('.menu .page')), 'a scout comes to the old library, and there is a page to read');
  ok(await page.locator('.menu button.use.off').count() === 1, 'without a city the stones cannot be taken home');
  await snap('library');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  ok((await st()).finds.find((f) => f.at === lib.at).by === -1 && await page.isVisible('[data-act="look"]'), 'Esc leaves it for later, and a button opens it again');
  await press('[data-act="look"]');
  const before = (await st()).players[0].ideas;
  await press('.menu button.use');
  s = await st();
  ok(s.players[0].ideas === before + 25 && s.finds.find((f) => f.at === lib.at).by === 0, 'reading the books gives 25 ideas');

  // found a city, then the others
  await page.evaluate(() => window.__bp.pick(window.__bp.state().units.find((u) => u.owner === 0 && u.kind === 'seeder').id));
  await press('[data-act="found"]');
  for (const [kind, n, test, what] of [
    ['store', 1, (a, b) => b.tiles.filter((t) => t.t === 'forest').length > a.tiles.filter((t) => t.t === 'forest').length, 'the seeds become forest'],
    ['tower', 0, (a, b) => b.players[0].seen.reduce((x, y) => x + y) > a.players[0].seen.reduce((x, y) => x + y) + 10, 'the tower shows the land'],
    ['camp', 0, (a, b) => b.units.filter((u) => u.owner === 0 && u.kind === 'seeder').length === 1, 'a Seeder joins you'],
    ['beetles', 0, (a, b) => b.units.some((u) => u.owner === 0 && u.kind === 'rider'), 'a Beetle rider joins you'],
  ]) {
    const f = (await st()).finds.find((x) => x.kind === kind && x.by < 0);
    await walkIn('scout', f.at);
    await snap(kind);
    const a = await st();
    await page.locator('.menu button.use').nth(n).click();
    await page.waitForTimeout(1500);
    ok(test(a, await st()), what);
    if (await page.isVisible('.menu.place')) await page.keyboard.press('Escape'); // (a great place came into view)
    await page.waitForTimeout(300);
  }

  // the giant
  const den = (await st()).finds.find((f) => f.kind === 'den');
  await walkIn('scout', den.at);
  ok(/Only a fighter/.test(await page.textContent('.menu .body')), 'a scout is told that only a fighter could wake the giant');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  await page.evaluate(() => { window.__bp.state().units.find((u) => u.owner === 0 && u.kind === 'scout').at = window.__bp.state().cities[0].at; window.__bp.state().finds.find((f) => f.kind === 'den').hp = 1; });
  await walkIn('rider', den.at);
  ok(/likely win/.test(await page.textContent('.menu .body')) && /still tired/.test(await page.textContent('.menu .body')), 'a fighter sees its odds, and that the giant is tired');
  await snap('giant');
  await page.click('.menu button.primary');
  await page.waitForTimeout(1500);
  s = await st();
  const hero = s.units.find((u) => u.owner === 0 && u.wins);
  ok(hero?.name && s.finds.find((f) => f.at === den.at).by === 0, `the giant shuffles off, and ${hero?.name} has a name`);
  await page.waitForSelector('.menu.star');
  await page.waitForTimeout(700);
  await snap('star');
  await page.locator('.menu.star button.use').nth(2).click();
  await page.waitForTimeout(400);
  await page.evaluate((id) => window.__bp.pick(id), hero.id);
  await page.waitForTimeout(700);
  ok(/the Quick/.test(await page.textContent('.panel h2')) && (await st()).units.find((u) => u.id === hero.id).skills[0] === 'quick', 'it chose to be quick, and its panel says so');
  await page.evaluate((at) => window.__bp.lookAt(at), den.at);
  await page.mouse.move(640, 300);
  await page.mouse.wheel(0, -900);
  await page.waitForTimeout(900);
  await snap('veteran');

  // a great place
  const g = (await st()).sights.find((x) => !x.known);
  if (g) {
    await page.evaluate((at) => { window.__bp.state().players[0].seen[at] = 1; window.__bp.endTurn(); }, g.at);
    await page.waitForSelector('.menu.place', { timeout: 8000 });
    await page.waitForTimeout(1200);
    ok(/first to see it|before you/.test(await page.textContent('.menu .prize')), 'a great place comes into view');
    await snap('sight');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  }
  for (let k = 0; k < 4 && await page.isVisible('.menu'); k++) { await page.keyboard.press('Escape'); await page.waitForTimeout(300); }

  // the story stays with the profile
  await page.evaluate(() => window.__bp.start(8));
  await page.waitForTimeout(500);
  await page.evaluate(() => document.querySelector('.menu-btn').click());
  ok(/6 of 8/.test(await page.textContent('.menu .items')), 'a new game goes on with the story: six pages read');
  await page.locator('.menu .items button', { hasText: 'story' }).click();
  ok(await page.locator('.menu .page').count() === 6, 'and they can be read again');
  await snap('story');

  // every model side by side, near and well, and then a sick planet
  if (process.env.MODELS) {
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.evaluate(() => {
      const s = window.__bp.state(), mid = 10 * s.w + 14;
      s.players[0].seen.fill(1);
      const kinds = ['library', 'store', 'tower', 'camp', 'beetles', 'den'], ids = ['oldtree', 'springs', 'crystals', 'stones', 'arch'];
      for (const t of s.tiles) delete t.place;
      for (let i = 0; i < s.tiles.length; i++) { const r = Math.floor(i / s.w), c = i % s.w; if (r >= 6 && r <= 13 && c >= 9 && c <= 21) { Object.assign(s.tiles[i], { t: 'meadow', river: false, down: -1, bonus: null, elev: 0.2 }); } }
      s.finds = kinds.map((kind, k) => ({ at: 8 * s.w + 10 + k * 2 - (k > 9 ? 1 : 0), kind, by: -1, hp: 10 })).concat(kinds.map((kind, k) => ({ at: 10 * s.w + 10 + k * 2, kind, by: 0 })));
      s.sights = ids.map((id, k) => ({ at: 12 * s.w + 11 + k * 2, id, by: 0, known: true }));
      for (const g of s.sights) s.tiles[g.at].place = g.id;
      window.__bp.rebuild(); window.__bp.redraw(); window.__bp.lookAt(mid + 1); document.querySelector('.hud').style.opacity = 0;
    });
    await page.waitForTimeout(1500);
    await snap('models');
    console.log('  strokes and triangles, with and without them:', JSON.stringify(await page.evaluate(() => window.__bp.cost())));
  }
  if (errors.length) throw new Error(errors.join('\n'));
  console.log('no console errors');
} catch (e) {
  await snap('failed');
  console.error('FAILED:', e.message, errors.join('\n'));
  process.exitCode = 1;
} finally {
  await browser.close();
}
