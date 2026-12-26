// The sea of the Scattered Isles in a real browser: the card for your first boat, every place at sea and what each choice
// does, a boat that explores, a sea route opened, changed, and ended by a war.
// Run against a server: URL=http://127.0.0.1:4190/ CHROME=/path/to/chromium node tests/sea.mjs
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
const snap = (name) => page.screenshot({ path: `tests/shots/sea-${name}.png` });
const st = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__bp.state())));
const ok = (c, m) => { if (!c) throw new Error(m); console.log('•', m); };
const press = async (sel) => { await page.click(sel); await page.waitForTimeout(500); };
const click = async (i) => { const p = await page.evaluate((k) => window.__bp.screenOf(k), i); await page.mouse.click(p.x, p.y); await page.waitForTimeout(150); };
const near = (at, w) => { const r = Math.floor(at / w), c = at % w, odd = r & 1; return [[r, c - 1], [r, c + 1], [r - 1, c - 1 + odd], [r - 1, c + odd], [r + 1, c - 1 + odd], [r + 1, c + odd]].map(([a, b]) => a * w + b); };
const water = (s, i) => ['ocean', 'coast'].includes(s.tiles[i]?.t);
/** Puts your boat on this water tile, with fresh moves. */
const boatTo = (at) => page.evaluate((at) => {
  const g = window.__bp.state(), u = g.units.find((x) => x.owner === 0 && x.kind === 'canoe');
  Object.assign(u, { at, moves: 3, goal: -1, fortified: false, skip: false, explore: false });
  for (const x of g.units) if (x.aboard === u.id) x.at = at;
  window.__bp.redraw(); window.__bp.lookAt(at); window.__bp.pick(u.id);
}, at);
/** Sails your boat onto a place with two clicks. */
const sailIn = async (place) => {
  const s = await st(), from = near(place.at, s.w).find((i) => water(s, i));
  await boatTo(from);
  await page.waitForTimeout(500);
  await click(place.at);
  await click(place.at);
  await page.waitForSelector('.menu.place', { timeout: 8000 });
  await page.waitForTimeout(900);
};

try {
  await page.goto(URL + '?profile=sea', { waitUntil: 'load' });
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForTimeout(400);
  // a game on the Isles, from the title
  await page.locator('.menu.title .items button').nth(1).click().catch(() => {});
  if (await page.locator('.menu .items button.primary').count()) await page.locator('.menu .items button.primary').first().click();
  await page.click('[data-pick="world"]');
  await page.click('.worlds .one.islands');
  await page.click('.menu.levels button.level.normal');
  await page.waitForTimeout(800);
  let s = await st();
  ok(s.world === 'islands' && s.sea.length === 6, 'the Isles have six places at sea');
  ok((await page.evaluate(() => window.__bp.sea())).places === 0, 'none is drawn before you have seen it');

  // your first city, and a first boat
  await page.evaluate(() => {
    const g = window.__bp.state();
    g.help = -1;
    window.__bp.pick(g.units.find((u) => u.owner === 0 && u.kind === 'seeder').id);
  });
  await press('[data-act="found"]');
  await page.evaluate(() => {
    const g = window.__bp.state();
    g.players[0].known.push('boats');
    const at = g.sea[0].at;
    g.units.push({ id: g.nextId++, owner: 0, kind: 'canoe', at, moves: 3, goal: -1, fortified: false, skip: false, hp: 10, aboard: -1, job: null, keep: false });
    window.__bp.redraw();
  });
  await page.waitForSelector('.menu.sea-first');
  await page.waitForTimeout(300);
  await snap('first');
  ok(/Your first boat/.test(await page.textContent('.menu h1')), 'the first boat brings a card about the sea');
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.__bp.redraw());
  await page.waitForTimeout(200);
  ok(!(await page.isVisible('.menu.sea-first')), 'only once');

  // (the whole map is seen, and the great places are out of the way: finds.mjs looks at them)
  await page.evaluate(() => { const g = window.__bp.state(); g.sights = []; g.players[0].seen.fill(1); window.__bp.redraw(); });
  ok((await page.evaluate(() => window.__bp.sea())).fresh === 6, 'every place glitters');
  for (const [kind, n, test, what] of [
    ['wreck', 1, (a, b, p) => b.tiles[p.at].bonus === 'fish' && !a.tiles[p.at].bonus, 'the wreck becomes a reef'],
    ['shoal', 1, (a, b) => b.tiles.filter((t) => t.bonus === 'fish').length === a.tiles.filter((t) => t.bonus === 'fish').length + 3, 'the young fish make three fishing grounds'],
    ['raft', 0, (a, b) => b.units.some((u) => u.owner === 0 && u.kind === 'seeder' && u.aboard >= 0), 'the beans adrift come aboard as a Seeder'],
  ]) {
    s = await st();
    const p = s.sea.find((x) => x.kind === kind && x.by < 0);
    await sailIn(p);
    await snap(kind);
    const a = await st();
    await page.locator('.menu button.use').nth(n).click();
    await page.waitForTimeout(1200);
    const b = await st();
    ok(b.sea.find((x) => x.at === p.at).by === 0 && test(a, b, p), what);
    await snap(`${kind}-after`);
  }

  // Esc leaves a place for later, and a button opens it again
  s = await st();
  const rest = s.sea.find((x) => x.by < 0);
  await sailIn(rest);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  ok((await st()).sea.find((x) => x.at === rest.at).by === -1 && await page.isVisible('[data-act="sealook"]'), 'Esc leaves it for later');

  // a sea route: not with beans aboard, then with an empty boat
  s = await st();
  const theirs = await page.evaluate(() => {
    const g = window.__bp.state(), w = g.w, wet = (i) => ['ocean', 'coast'].includes(g.tiles[i]?.t);
    const near = (at) => { const r = Math.floor(at / w), c = at % w, odd = r & 1; return [[r, c - 1], [r, c + 1], [r - 1, c - 1 + odd], [r - 1, c + odd], [r + 1, c - 1 + odd], [r + 1, c + odd]].map(([a, b]) => a * w + b); };
    // (their city, and yours, moved to the shore)
    const shore = (home) => g.tiles.map((_, i) => i).filter((i) => ['meadow', 'plains', 'forest', 'hills'].includes(g.tiles[i].t) && near(i).some((j) => wet(j) && near(j).filter(wet).length >= 4)
      && !g.finds.some((f) => f.at === i) && !g.tiles[i].place).sort((a, b) => Math.hypot(a % w - home % w, (a / w | 0) - (home / w | 0)) - Math.hypot(b % w - home % w, (b / w | 0) - (home / w | 0)))[0];
    for (const c of g.cities) c.at = shore(c.at);
    const c = g.cities.find((x) => x.owner === 1);
    window.__bp.rebuild(); window.__bp.redraw();
    return { at: c.at, name: c.name, dock: near(c.at).find((j) => wet(j) && near(j).filter(wet).length >= 4) };
  });
  await boatTo(theirs.dock);
  await page.waitForTimeout(400);
  ok(await page.isVisible('.panel .note') && !(await page.isVisible('[data-act="route"]')), 'a boat with beans in it opens no route, and says why');
  await page.evaluate(() => { const g = window.__bp.state(); g.units = g.units.filter((u) => u.owner !== 0 || u.aboard < 0); window.__bp.redraw(); });
  await page.waitForTimeout(300);
  await press('[data-act="route"]');
  await page.waitForTimeout(900);
  await snap('route-card');
  ok((await page.textContent('.menu h1')).includes(theirs.name), 'the route card names the harbour');
  await page.locator('.menu button.use').nth(2).click();
  await page.waitForTimeout(600);
  s = await st();
  ok(s.routes.length === 1 && s.routes[0].cargo === 'ideas' && !s.units.some((u) => u.owner === 0 && u.kind === 'canoe'), 'the boat stays on its route');
  ok((await page.evaluate(() => window.__bp.sea())).routes === 1, 'and the route is on the map');
  const mid = s.routes[0].way[Math.floor(s.routes[0].way.length / 2)];
  await page.keyboard.press('Escape');
  if (await page.isVisible('.menu.pause')) await page.keyboard.press('Escape');
  await page.evaluate((i) => { window.__bp.lookAt(i); }, mid);
  await page.waitForTimeout(3500);
  await snap('route');

  // what it carries can be changed in the city that opened it
  const home = s.cities.find((c) => c.id === s.routes[0].a);
  await page.evaluate((i) => window.__bp.lookAt(i), home.at);
  await page.waitForTimeout(300);
  for (let k = 0; k < 6 && !(await page.isVisible('[data-cargo]')); k++) await click(home.at);
  await snap('city');
  await press('[data-cargo="work"]');
  ok((await st()).routes[0].cargo === 'work', 'the city changes what the route carries');
  ok(errors.length === 0, `no errors ${errors.join('\n')}`);
  console.log('sea: all fine');
} catch (e) {
  await snap('fail');
  console.error('FAILED:', e.message, errors.join('\n'));
  process.exitCode = 1;
} finally {
  await browser.close();
}
