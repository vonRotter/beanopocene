// A quick look at the game in a real browser: title, a new game, the board, founding a city, ending turns, a reload.
// Run against a server: URL=http://127.0.0.1:4190/ CHROME=/path/to/chromium node tests/smoke.mjs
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
const snap = async (name) => page.screenshot({ path: `tests/shots/${String(++n).padStart(2, '0')}-${name}.png` });
const bp = (f, ...a) => page.evaluate(([f, a]) => window.__bp[f](...a), [f, a]);
const st = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__bp.state())));
const step = (s) => console.log('•', s);
const fail = (m) => { throw new Error(m); };

try {
  step('title');
  await page.goto(URL + '?profile=smoke', { waitUntil: 'load' });
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForSelector('.menu.title');
  await snap('title');

  step('new game');
  await page.evaluate(() => window.__bp.start(5));
  await page.waitForTimeout(1500);
  let s = await st();
  if (s.units.filter((u) => u.owner === 0).length !== 3) fail('three starting units expected');
  await snap('start');

  step('found the first city with B');
  const seeder = s.units.find((u) => u.kind === 'seeder');
  const pos = await bp('screenOf', seeder.at);
  await page.mouse.click(pos.x, pos.y);
  let sel = await bp('sel');
  for (let k = 0; k < 4 && !(sel?.kind === 'unit' && sel.id === seeder.id); k++) {
    await page.mouse.click(pos.x, pos.y);
    sel = await bp('sel');
  }
  if (sel?.id !== seeder.id) fail(`could not pick the seeder by clicking: ${JSON.stringify(sel)}`);
  await page.keyboard.press('b');
  await page.waitForTimeout(400);
  s = await st();
  if (s.cities.filter((c) => c.owner === 0).length !== 1) fail('no city after B');
  await snap('city');

  step('move the scout by clicking twice');
  const scout = s.units.find((u) => u.kind === 'scout');
  await page.evaluate((id) => { const u = window.__bp.state().units.find((x) => x.id === id); }, scout.id);
  const sp = await bp('screenOf', scout.at);
  await page.mouse.click(sp.x, sp.y);
  // a tile two steps east, if it is land
  const target = await page.evaluate((id) => {
    const s = window.__bp.state(); const u = s.units.find((x) => x.id === id);
    for (const d of [2, -2, 1, -1]) { const i = u.at + d; if (s.tiles[i] && ['meadow', 'plains', 'desert', 'forest', 'hills', 'snow', 'marsh'].includes(s.tiles[i].t) && !s.cities.some((c) => c.at === i)) return i; }
    return -1;
  }, scout.id);
  if (target >= 0) {
    const tp = await bp('screenOf', target);
    await page.mouse.click(tp.x, tp.y);
    await page.waitForTimeout(200);
    if (!(await bp('pending'))) fail('no path shown after the first click');
    await snap('path');
    await page.mouse.click(tp.x, tp.y);
    await page.waitForTimeout(1200);
    s = await st();
    if (s.units.find((u) => u.id === scout.id).at !== target) fail('scout did not walk');
  }

  step('end a few turns');
  for (let k = 0; k < 6; k++) await bp('endTurn');
  await page.waitForTimeout(600);
  s = await st();
  if (s.turn !== 7) fail(`turn should be 7: ${s.turn}`);
  await page.mouse.click(10, 10);
  const city = s.cities.find((c) => c.owner === 0);
  const cp = await bp('screenOf', city.at);
  await bp('lookAt', city.at);
  await page.waitForTimeout(300);
  const cp2 = await bp('screenOf', city.at);
  await page.mouse.click(cp2.x, cp2.y);
  await page.waitForTimeout(100);
  // stand-ins on the city tile come first; click until the city is picked
  for (let k = 0; k < 4 && (await bp('sel'))?.kind !== 'city'; k++) await page.mouse.click(cp2.x, cp2.y);
  if ((await bp('sel'))?.kind !== 'city') fail('could not pick the city');
  await snap('city-panel');

  step('reload continues the game');
  await page.reload();
  await page.waitForSelector('.menu.title');
  const label = await page.textContent('.menu .items button');
  if (!/Continue \(turn 7\)/.test(label)) fail(`continue button wrong: ${label}`);
  await page.click('.menu .items button');
  await page.waitForTimeout(1000);
  s = await st();
  if (s.turn !== 7 || s.cities.filter((c) => c.owner === 0).length !== 1) fail('save not loaded');
  await snap('continued');

  step('zoomed out');
  await page.mouse.move(640, 360);
  for (let k = 0; k < 8; k++) await page.mouse.wheel(0, 300);
  await page.waitForTimeout(800);
  await snap('wide');
} catch (e) {
  errors.push(`test: ${e.message}`);
  await snap('failure');
}
console.log(errors.length ? `\n${errors.length} problem(s):\n${errors.join('\n')}` : '\nOK: no console errors');
await browser.close();
process.exit(errors.length ? 1 : 0);
