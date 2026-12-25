// Sprout's help in a real browser: a new game from the title (level menu, Sprout on), then each of Sprout's steps
// done by hand the way a player would (move the scout, found a city, choose a build and research, end the turn),
// skipping the help, the pause menu's switches, and the sound key.
// Run against a server: URL=http://127.0.0.1:4190/ CHROME=/path/to/chromium node tests/sprout.mjs
import { chromium } from 'playwright-core';

const URL = process.env.URL || 'http://127.0.0.1:4190/';
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/opt/pw-browsers/chromium',
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(`page: ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
let n = 0;
const snap = async (name) => page.screenshot({ path: `tests/shots/sprout-${String(++n).padStart(2, '0')}-${name}.png` });
const bp = (f, ...a) => page.evaluate(([f, a]) => window.__bp[f](...a), [f, a]);
const st = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__bp.state())));
const step = (s) => console.log('•', s);
const fail = (m) => { throw new Error(m); };
const said = async () => ((await page.isVisible('.sprout')) ? (await page.textContent('.sprout p')) : '');
const expectSaid = async (bit) => {
  await page.waitForTimeout(250);
  const text = await said();
  if (!text.includes(bit)) fail(`Sprout should say "${bit}", says "${text}"`);
};
/** Clicks a tile until the wanted unit is picked (Shift: pick, never walk). */
const pick = async (u) => {
  const pos = await bp('screenOf', u.at);
  for (let k = 0; k < 4; k++) {
    await page.keyboard.down('Shift');
    await page.mouse.click(pos.x, pos.y);
    await page.keyboard.up('Shift');
    const sel = await bp('sel');
    if (sel?.kind === 'unit' && sel.id === u.id) return;
  }
  fail(`could not pick ${u.kind}`);
};

try {
  step('title, then the level menu');
  await page.goto(URL + '?profile=sprout', { waitUntil: 'load' });
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForSelector('.menu.title');
  await page.click('.menu.title .items button.primary');
  await page.waitForSelector('.menu.levels');
  if (!(await page.isVisible('.menu.levels button.toggle.on'))) fail('Sprout should help by default');
  await snap('levels');
  // off and on again: the choice is remembered
  await page.click('.menu.levels button.toggle');
  if (await page.isVisible('.menu.levels button.toggle.on')) fail('the toggle should turn Sprout off');
  await page.click('.menu.levels button.toggle');
  await page.click('.menu.levels button.level.easy');
  // (old places and great places bring cards of their own: finds.mjs)
  await page.evaluate(() => Object.assign(window.__bp.state(), { finds: [], sights: [] }));
  await page.waitForTimeout(1500);
  let s = await st();
  if (s.level !== 'easy') fail(`level should be easy, is ${s.level}`);
  if (s.help !== 0) fail(`help should start at 0, is ${s.help}`);
  await expectSaid('Click your Scout');
  await snap('sprout-move');

  step('move the scout: pick it, then click a tile twice');
  const scout = s.units.find((u) => u.owner === 0 && u.kind === 'scout');
  await pick(scout);
  const to = (await page.evaluate(([at, w, h]) => {
    // a land tile two steps away
    const s = window.__bp.state();
    const r = Math.floor(at / w), c = at % w;
    for (const [dr, dc] of [[0, 2], [0, -2], [2, 1], [-2, 1], [2, -1], [-2, -1]]) {
      const rr = r + dr, cc = c + dc;
      if (rr < 0 || cc < 0 || rr >= h || cc >= w) continue;
      const i = rr * w + cc, t = s.tiles[i];
      if (!['coast', 'ocean', 'mountains'].includes(t.t) && !s.units.some((u) => u.at === i) && !s.cities.some((x) => x.at === i)) return i;
    }
    return -1;
  }, [scout.at, s.w, s.h]));
  if (to < 0) fail('no tile to walk to');
  const tp = await bp('screenOf', to);
  await page.mouse.click(tp.x, tp.y);
  await page.waitForTimeout(200);
  await page.mouse.click(tp.x, tp.y);
  await page.waitForTimeout(900);
  s = await st();
  if (s.units.find((u) => u.id === scout.id).at === scout.at) fail('the scout did not move');
  await expectSaid('Found city');

  step('found the city: the button glows');
  await pick(s.units.find((u) => u.owner === 0 && u.kind === 'seeder'));
  if (!(await page.isVisible('[data-act="found"].glow'))) fail('Found city should glow');
  await snap('sprout-found');
  await page.click('[data-act="found"]');
  await page.waitForTimeout(500);
  await expectSaid('first city');
  if (!(await page.isVisible('.panel .builds.glow'))) fail('the build list should glow');
  await snap('sprout-build');

  step('choose a build, then research');
  await page.click('.panel [data-build="seeder"]');
  await expectSaid('💡');
  if (!(await page.isVisible('.research-chip.glow'))) fail('the research button should glow');
  await page.click('.research-chip');
  await page.waitForSelector('.menu.research');
  await page.click('.menu.research .tech.can');
  await expectSaid('End turn');
  await expectSaid('Fortify');
  if (!(await page.isVisible('#end.glow'))) fail('the end button should glow');
  await snap('sprout-end');

  step('end the turn with the big button');
  // the button goes to each bean that needs orders: the Stick-bean is told to guard (F), as Sprout says
  for (let k = 0; k < 8 && (await st()).turn === 1; k++) {
    await page.click('#end');
    await page.waitForTimeout(300);
    if ((await st()).turn === 1 && (await page.textContent('#end')).includes('Next')) await page.keyboard.press('f');
  }
  if ((await st()).turn !== 2) fail('the turn should have ended');
  await expectSaid('Every turn');
  await snap('sprout-explore');
  await page.click('.sprout .ok');
  await page.waitForTimeout(200);
  s = await st();
  if (s.help !== 6) fail(`the next tip (met) should wait, help is ${s.help}`);

  step('a tip comes when its time comes; skip turns the help off');
  await page.evaluate(() => { for (const p of window.__bp.state().players) p.seen.fill(1); window.__bp.redraw(); });
  await expectSaid('You met');
  await page.click('.sprout .skip');
  await page.waitForTimeout(200);
  if (await page.isVisible('.sprout')) fail('Sprout should be gone after Skip');
  if ((await st()).help !== -1) fail('help should be -1 after Skip');

  step('the pause menu turns help and sound on and off; M toggles sound');
  await page.keyboard.press('Escape');
  await page.waitForSelector('.menu .items');
  const labels = await page.$$eval('.menu .items button', (b) => b.map((x) => x.textContent));
  if (!labels.some((l) => l.includes("Sprout's help: off"))) fail(`pause should offer Sprout's help: ${labels}`);
  await page.click('.menu .items button:has-text("Sprout\'s help")');
  await page.waitForTimeout(200);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  if (!(await page.isVisible('.sprout'))) fail('Sprout should be back');
  await page.keyboard.press('m');
  await page.waitForTimeout(200);
  if (await page.evaluate(() => localStorage.getItem(Object.keys(localStorage).find((k) => k.endsWith('beanopocene.sound')))) !== 'off') fail('M should turn the sound off');
  await page.keyboard.press('m');
  await snap('sprout-back');

  step('a reload keeps the level and the step');
  const before = await st();
  await page.reload();
  await page.waitForSelector('.menu.title');
  await page.click('.menu.title .items button.primary');
  await page.waitForTimeout(1200);
  const after = await st();
  if (after.level !== 'easy' || after.help !== before.help) fail('level and help should be saved');

  if (errors.length) fail(`errors:\n${errors.join('\n')}`);
  console.log('OK: no console errors');
} catch (e) {
  await snap('fail').catch(() => {});
  console.error('FAILED:', e.message, errors.length ? `\n${errors.join('\n')}` : '');
  process.exitCode = 1;
} finally {
  await browser.close();
}
