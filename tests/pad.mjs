// The game on a controller in a real browser: from the title to a game with nothing but the controller, the spot over
// the map, picking and walking, the buttons on the screen (found a city, choose a build), research, the pause menu,
// and handing over to the mouse and back.
// Run against a server: URL=http://127.0.0.1:4190/ CHROME=/path/to/chromium node tests/pad.mjs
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
let n = 0;
/** The board is only drawn for the pictures (a machine without a graphics card draws four a second). */
const snap = async (name) => {
  await page.evaluate(() => { window.__draw = true; });
  await frames(2);
  await page.screenshot({ path: `tests/shots/pad-${String(++n).padStart(2, '0')}-${name}.png` });
  await page.evaluate(() => { window.__draw = false; });
};
const bp = (f, ...a) => page.evaluate(([f, a]) => window.__bp[f](...a), [f, a]);
const st = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__bp.state())));
const step = (s) => console.log('•', s);
const ok = (c, m) => { if (!c) throw new Error(m); };
await page.addInitScript(() => {
  window.__pad = { connected: true, mapping: 'standard', id: 'Test pad', index: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
  navigator.getGamepads = () => [window.__pad];
  for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'multiDrawElementsWEBGL']) {
    const draw = WebGL2RenderingContext.prototype[k];
    if (draw) WebGL2RenderingContext.prototype[k] = function (...a) { if (window.__draw) return draw.apply(this, a); };
  }
});
const AT = { a: 0, b: 1, x: 2, y: 3, start: 9, up: 12, down: 13, left: 14, right: 15 };
/** Waits for the game to draw some pictures (it reads the controller once for each). */
const frames = (k = 2) => page.evaluate((k) => new Promise((done) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : done()); f(); }), k);
const hold = (b, on) => page.evaluate(([i, on]) => { window.__pad.buttons[i] = { pressed: on, value: on ? 1 : 0 }; }, [AT[b], on]);
const press = async (b) => { await hold(b, true); await frames(); await hold(b, false); await frames(); };
const stick = (...axes) => page.evaluate((axes) => { window.__pad.axes = axes; }, axes);
const on = () => page.evaluate(() => { const b = document.querySelector('.padon'); return b ? b.textContent.trim() : null; });
/** Walks the buttons with the D-pad till one that says `text` is stood on. */
const reach = async (text, ways = ['down', 'right', 'up', 'left']) => {
  const seen = [];
  for (const w of ways) for (let k = 0; k < 14; k++) {
    const now = await on();
    if (now?.includes(text)) return;
    await press(w);
    if ((await on()) === now) break; // (the end of the row)
    seen.push(await on());
  }
  if (!(await on())?.includes(text)) throw new Error(`could not reach "${text}", went by ${seen.join(' | ')}`);
};
/** Pushes the stick till the spot is on a tile, then lets go. */
const steer = async (to) => {
  const where = (i, w) => ({ x: (i % w) + (Math.floor(i / w) % 2) / 2, y: Math.floor(i / w) });
  const w = (await st()).w;
  for (let k = 0; k < 400; k++) {
    const at = (await bp('pad')).tile;
    if (at === to) {
      // let go: it settles there (on a slow machine one more picture can carry it past: then back again)
      await stick(0, 0, 0, 0);
      await frames(3);
      if ((await bp('pad')).tile === to) break;
      continue;
    }
    const a = where(at, w), b = where(to, w), d = Math.hypot(b.x - a.x, b.y - a.y);
    await stick(((b.x - a.x) / d) * 0.6, ((b.y - a.y) / d) * 0.6, 0, 0);
    await frames(1);
  }
  await stick(0, 0, 0, 0);
  await frames(12);
  ok((await bp('pad')).tile === to, `the spot should reach tile ${to}, is at ${(await bp('pad')).tile}`);
};

try {
  await page.goto(URL + '?profile=pad', { waitUntil: 'load' });
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForSelector('.menu.title');

  step('the hints come with the first press; title, levels, a world, and a game');
  ok(!(await page.isVisible('.padhints')), 'no hints before the controller is touched');
  await press('down');
  ok(await page.isVisible('.padhints'), 'hints once it is touched');
  await reach('New');
  await press('a');
  await page.waitForSelector('.menu.levels');
  await reach('World', ['up', 'left']);
  await snap('levels');
  await press('a');
  await page.waitForSelector('.menu.worlds');
  await press('b');
  await page.waitForSelector('.menu.levels');
  await reach('Sprout', ['down', 'up']);
  const help = await on();
  await press('a');
  ok((await on()) !== help && /Sprout/.test(await on()), 'the help switch turns and stays stood on: ' + (await on()));
  await press('a');
  await reach('Easy', ['up', 'down']);
  await press('a');
  await frames(6);
  let s = await st();
  ok(!(await bp('menuOpen')) && s?.turn === 1, 'a game is on');

  step("Sprout speaks of the controller, and the panel's keys are not named");
  const shown = (q) => page.evaluate((q) => document.querySelector(q)?.innerText ?? '', q);
  ok(/left stick/.test(await shown('.sprout p')) && !/[Cc]lick/.test(await shown('.sprout p')), 'Sprout: ' + (await shown('.sprout p')));
  await snap('sprout');
  await page.evaluate(() => { Object.assign(window.__bp.state(), { finds: [], sights: [], help: -1 }); window.__bp.redraw(); });

  step('Y goes to a unit; the spot is on it, and the stick moves the spot from tile to tile');
  const seeder = s.units.find((u) => u.owner === 0 && u.kind === 'seeder');
  for (let k = 0; k < 6 && (await bp('sel'))?.id !== seeder.id; k++) await press('y');
  ok((await bp('sel'))?.id === seeder.id, 'Y picks the next unit, and comes round to the Seeder');
  await frames(20);
  ok((await bp('pad')).tile === seeder.at, 'the spot is where the picked unit stands');
  ok(/Found a city/.test(await shown('.panel')) && !/\(B\)/.test(await shown('.panel')), 'no key names: ' + (await shown('.panel')));
  await snap('unit');

  step('B lets go of the pick, A picks what the spot is on');
  await press('b');
  ok(!(await bp('sel')), 'nothing is picked');
  for (let k = 0; k < 4 && (await bp('sel'))?.id !== seeder.id; k++) await press('a');
  ok((await bp('sel'))?.id === seeder.id, 'A picks the Seeder');

  step('the buttons on the screen: found a city');
  await reach('Found');
  ok(!(await page.evaluate(() => document.querySelector('.padon').closest('.menu'))), 'on the panel');
  await snap('panel');
  await press('b');
  ok((await on()) === null && (await bp('sel'))?.id === seeder.id, 'B goes back to the map and keeps the pick');
  await reach('Found');
  await press('a');
  await frames(6);
  for (let k = 0; k < 4 && (await bp('menuOpen')); k++) await press('a');
  s = await st();
  ok(s.cities.some((c) => c.owner === 0), 'a city stands');

  step('a walk: A shows the path, A again goes; a held press does not go twice');
  await page.evaluate(() => { for (const u of window.__bp.state().units) if (u.owner === 0) u.moves = Math.max(u.moves, 2); window.__bp.redraw(); });
  const walker = s.units.find((u) => u.owner === 0 && u.kind !== 'seeder');
  for (let k = 0; k < 6 && (await bp('sel'))?.id !== walker.id; k++) await press('y');
  ok((await bp('sel'))?.id === walker.id, 'the walker is picked');
  await frames(25);
  const free = await page.evaluate((u) => {
    const s = window.__bp.state(), y = Math.floor(u.at / s.w);
    const odd = y % 2, near = [u.at - 1, u.at + 1, u.at - s.w + (odd ? 0 : -1), u.at - s.w + (odd ? 1 : 0), u.at + s.w + (odd ? 0 : -1), u.at + s.w + (odd ? 1 : 0)];
    return near.find((i) => ['grass', 'plains', 'meadow', 'forest', 'hills'].includes(s.tiles[i]?.t) && !s.units.some((x) => x.at === i) && !s.cities.some((c) => c.at === i)) ?? -1;
  }, walker);
  ok(free >= 0, 'a free tile beside the walker');
  await steer(free);
  await hold('a', true);
  await frames(6);
  ok((await bp('pending'))?.to === free, 'the path is shown: ' + JSON.stringify(await bp('pending')));
  await snap('path');
  await hold('a', false);
  await press('b');
  ok(!(await bp('pending')) && (await bp('sel'))?.id === walker.id, 'B drops the path and keeps the pick');
  await press('a');
  await press('a');
  await frames(10);
  ok((await st()).units.find((u) => u.id === walker.id).at === free, 'the walker went');

  step('X: the next thing to do, all the way to the next turn');
  const t0 = (await st()).turn;
  for (let k = 0; k < 40 && (await st()).turn === t0; k++) {
    if (await page.isVisible('.menu.research')) { ok(await page.evaluate(() => !!document.querySelector('.tech.can.padon')), 'stood on a tech that can be chosen'); await snap('research'); await press('a'); }
    else if (await bp('menuOpen')) await press('a');
    else if ((await bp('sel'))?.kind === 'city') { await press('down'); ok(!!(await on()), 'the city panel has buttons'); await press('a'); await press('x'); }
    else if (await page.isVisible('[data-act="wait"]')) { await reach('Wait'); await press('a'); }
    else await press('x');
    await frames(3);
  }
  s = await st();
  ok(s.turn > t0, 'a turn went by, played with the controller alone');
  ok(s.players[0].research, 'research was chosen');
  await snap('turn');

  step('the right stick zooms, Start pauses, and Start again goes on');
  for (let k = 0; k < 4 && (await bp('menuOpen')); k++) await press('a');
  const size = () => page.evaluate(() => { const b = window.__bp, i = b.pad().tile, a = b.screenOf(i), c = b.screenOf(i + 1); return Math.hypot(a.x - c.x, a.y - c.y); });
  const big = await size();
  await stick(0, 0, 0, 1);
  await frames(25);
  await stick(0, 0, 0, 0);
  await frames(20);
  ok((await size()) < big * 0.9, 'zoomed out');
  await press('start');
  ok(await page.isVisible('.menu.pause'), 'paused');
  await reach('Controls');
  await press('a');
  ok(/Controller/.test(await page.textContent('.menu .body')), 'the controls name the controller');
  await snap('controls');
  await press('b');
  ok(await page.isVisible('.menu.pause'), 'B goes back to the pause menu');
  await press('start');
  ok(!(await bp('menuOpen')), 'on with the game');

  step('the mouse takes over, and gives back');
  await page.mouse.move(500, 300);
  await page.mouse.move(540, 340);
  await frames(3);
  ok(!(await bp('pad')).on && !(await page.isVisible('.padhints')), 'the mouse puts the hints away');
  await press('y');
  ok((await bp('pad')).on && (await page.isVisible('.padhints')), 'the controller brings them back');
} catch (e) {
  errors.push(`test: ${e.message}`);
  await snap('failure');
}
console.log(errors.length ? `\n${errors.length} problem(s):\n${errors.join('\n')}` : '\nOK: no console errors');
await browser.close();
process.exit(errors.length ? 1 : 0);
