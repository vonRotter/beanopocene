// The Great Beanstalk in a real browser: planting it from a city, the card, a choice at each height with the camera
// looking up, a rival's stalk, and the climb to the moon.
// Run against a server: URL=http://127.0.0.1:4190/ node tests/stalk.mjs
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
const snap = (name) => page.screenshot({ path: `tests/shots/stalk-${name}.png` });
const ok = (c, m) => { if (!c) throw new Error(m); console.log('•', m); };
const run = (f, a) => page.evaluate(f, a);
const watch = (sec) => run((n) => window.__bp.watch(n), sec);
const mine = () => run(() => { const k = window.__bp.state().stalks?.find((x) => x.owner === 0); return k && JSON.parse(JSON.stringify(k)); });
const text = (sel) => page.textContent(sel);
/** Your stalk is this tall, and the turn ends. */
const growTo = async (n) => {
  await run((g) => { window.__bp.state().stalks.find((x) => x.owner === 0).grown = g; window.__bp.redraw(); }, n);
  await run(() => window.__bp.endTurn());
  await page.waitForTimeout(1200);
};
/** Answers what the rivals say first, until this card comes. */
const cardFor = async (sel) => {
  for (let k = 0; k < 12; k++) {
    if (await page.$(sel)) return;
    if (await run(() => window.__bp.menuOpen())) await page.click('.menu .items button:last-child');
    await page.waitForTimeout(400);
  }
  throw new Error(`no ${sel}`);
};
const closeCards = async () => {
  for (let k = 0; k < 6 && await run(() => window.__bp.menuOpen()); k++) {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(250);
  }
};

try {
  await page.goto(URL);
  await page.waitForFunction(() => window.__bp);
  await run(() => window.__bp.start(2026));
  await page.waitForTimeout(500);
  await run(() => {
    const g = window.__bp.state(), u = g.units.find((x) => x.owner === 0 && x.kind === 'seeder');
    g.help = -1;
    window.__bp.pick(u.id);
  });
  await page.click('[data-act="found"]');
  await run(() => {
    const g = window.__bp.state(), p = g.players[0], c = g.cities.find((x) => x.owner === 0);
    for (let i = 0; i < p.seen.length; i++) p.seen[i] = 1;
    p.known = ['gathering', 'fire', 'farming', 'clay', 'stone', 'boats', 'letters', 'wheel', 'bronze', 'iron', 'steam', 'press', 'medicine', 'factories', 'rails', 'rifles', 'spark'];
    p.research = 'moonbean';
    Object.assign(c, { size: 9, build: 'walls', blds: ['granary', 'workshop', 'library'] });
    g.turn = 100;
    window.__bp.rebuild(); window.__bp.redraw(); window.__bp.lookAt(c.at);
  });
  await page.waitForTimeout(400);
  ok(!(await page.$('.stalk-btn')), 'no beanstalk button before anybody knows of it');
  const cityAt = await run(() => window.__bp.state().cities.find((c) => c.owner === 0).at);
  const click = async (i) => {
    const p = await run((k) => window.__bp.screenOf(k), i);
    await page.mouse.click(p.x, p.y);
    await page.waitForTimeout(250);
  };
  await run(() => { const p = window.__bp.state().players[0]; p.known.push('moonbean'); p.research = 'windsun'; window.__bp.redraw(); });
  await page.keyboard.press('t');
  ok(/easy to guard/.test(await text('.menu .card')), 'the card says how to plant one');
  await page.keyboard.press('Escape');
  for (let k = 0; k < 3 && !(await page.$('[data-build="stalk"]')); k++) await click(cityAt);
  ok(/Plant the beanstalk here/.test(await text('[data-build="stalk"]')), 'the city can plant it');
  await page.click('[data-build="stalk"]');
  await run(() => window.__bp.endTurn());
  await cardFor('.menu.stalk-msg');
  const k0 = await mine();
  ok(k0.city !== undefined && k0.grown > 0, `planted, and fed with the city's work: ${k0.grown}`);
  await snap('01-planted');
  await closeCards();
  // each height
  for (const [h, n, pick] of [[1, 499, 1], [2, 1399, 0], [3, 2599, 0]]) {
    await growTo(n);
    await cardFor('.menu.stalk-msg .use');
    await watch(6);
    await page.waitForTimeout(400);
    await snap(`0${h + 1}-height${h}`);
    const before = await mine();
    await page.click(`.menu .use:nth-child(${pick + 1})`);
    const after = await mine();
    ok(after.picks.length === h, `height ${h}: ${after.picks.at(-1)}`);
    if (h === 3) ok(after.grown === before.grown + 200, 'the giant had soup and lifted');
    if (h === 3) await snap('05-soup');
    await page.click('.menu .primary');
    await closeCards();
    await watch(4);
  }
  await page.waitForTimeout(400);
  await snap('06-board');
  // the card, with a rival's stalk on it
  await run(() => {
    const g = window.__bp.state(), c = g.cities.find((x) => x.owner === 2);
    g.stalks.push({ owner: 2, city: c.id, grown: 1700, planted: 90, picks: ['leaves', 'own'] });
    window.__bp.redraw(); window.__bp.lookAt(c.at);
  });
  await watch(9);
  await page.waitForTimeout(400);
  ok(await run(() => window.__bp.stalks()) === 2, 'both stalks stand on the board');
  await snap('07-rival');
  await page.keyboard.press('t');
  ok((await page.$$('.stalk-row')).length === 2, 'the card shows both');
  await snap('08-card');
  await page.keyboard.press('Escape');
  // the moon
  await growTo(3999);
  await cardFor('.menu.watch');
  await watch(4.2);
  await page.waitForTimeout(200);
  await snap('09-climb');
  await watch(4.6);
  await page.waitForTimeout(100);
  await snap('10-moon');
  await watch(3);
  await page.waitForSelector('.menu.victory', { timeout: 15000 });
  ok(/stood on the moon/.test(await text('.menu.victory')) && await run(() => window.__bp.state().over.how) === 'climb', 'your people won by the beanstalk');
  await snap('11-won');
  ok(!errors.length, `no errors ${errors.slice(0, 3).join(' | ')}`);
} catch (e) {
  console.error('FAILED', e.message, errors.slice(0, 3));
  await snap('failed');
  process.exitCode = 1;
}
await browser.close();
