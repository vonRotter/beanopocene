// Choosing a world and a people in a real browser: from the title to the level menu, both choosers, the game that
// starts, what the tile tip and the pause menu say, the ice going back, and the trophy after a win.
// Run against a server: URL=http://127.0.0.1:4190/ CHROME=/path/to/chromium node tests/worlds.mjs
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
const snap = (name) => page.screenshot({ path: `tests/shots/worlds-${name}.png` });
const st = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__bp.state())));
const ok = (c, m) => { if (!c) throw new Error(m); console.log('•', m); };

try {
  await page.goto(URL + '?profile=worlds', { waitUntil: 'load' });
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.click('.menu.title .items button.primary');
  ok((await page.textContent('.picks')).includes('The Garden') && (await page.textContent('.picks')).includes('The Bean Folk'), 'a new player gets the Garden and the Bean Folk');
  await snap('levels');
  await page.click('[data-pick="world"]');
  ok(await page.locator('.worlds .one canvas').count() === 4, 'four worlds, each with a map');
  const maps = await page.locator('.worlds canvas').evaluateAll((l) => l.map((c) => c.toDataURL()));
  ok(new Set(maps).size === 4 && maps.every((m) => m.length > 2000), 'the maps are drawn, and differ');
  await snap('worlds');
  await page.keyboard.press('Escape');
  ok(await page.isVisible('.menu.levels'), 'Esc goes back to the level menu');
  await page.click('[data-pick="world"]');
  await page.click('.worlds .one.ice');
  await page.click('[data-pick="folk"]');
  await snap('folks');
  await page.click('.folks .one.kiln');
  ok((await page.textContent('.picks')).includes('The Long Winter') && (await page.textContent('.picks')).includes('The Kiln Folk'), 'the level menu shows what was chosen');
  await page.click('.menu.levels button.toggle');
  await page.click('.menu.levels button.level.normal');
  await page.waitForTimeout(1200);
  let s = await st();
  ok(s.world === 'ice' && s.folk === 'kiln' && s.players[0].people === 'The Kiln Folk' && s.players[0].known.includes('fire'), 'the game is that world with that people');

  // the ice: what is under it, and the thaw
  await page.evaluate(() => {
    const g = window.__bp.state();
    g.players[0].seen.fill(1);
    g.turn = 14;
    window.__bp.redraw();
  });
  const at = s.tiles.findIndex((t, i) => t.ice && i > 90 && i % 30 > 6 && i % 30 < 24);
  await page.evaluate((i) => window.__bp.lookAt(i), at);
  await page.waitForTimeout(900);
  const pos = await page.evaluate((i) => window.__bp.screenOf(i), at);
  await page.mouse.move(pos.x, pos.y);
  await page.mouse.move(pos.x + 1, pos.y);
  await page.waitForTimeout(700);
  ok(/Under the ice/.test(await page.evaluate(() => document.querySelector('.tip')?.textContent + (document.querySelector('.panel')?.textContent ?? ''))), 'pointing at the ice tells what is under it');
  await snap('ice');
  const cold = (await st()).tiles.filter((t) => t.ice).length;
  const t0 = Date.now();
  await page.evaluate(() => { window.__bp.endTurn(); });
  await page.evaluate(() => { window.__bp.endTurn(); });
  console.log('  two turns:', Date.now() - t0, 'ms');
  ok(/begun to melt/.test(await page.textContent('.toasts')), 'the first thaw is told');
  ok((await st()).tiles.filter((t) => t.ice).length === cold - 1, 'one tile has thawed');
  await page.keyboard.press('Escape');
  if (!(await page.isVisible('.menu.pause'))) await page.keyboard.press('Escape');
  ok(/The Long Winter/.test(await page.textContent('.menu.pause')) && /1 more work/.test(await page.textContent('.menu.pause')), 'the pause menu says which game this is');
  await snap('pause');
  await page.keyboard.press('Escape');

  // a win is remembered, on the cards only
  await page.evaluate(() => { window.__bp.state().over = { player: 0, how: 'care' }; window.__bp.endTurn(); });
  await page.reload();
  await page.waitForSelector('.menu.title');
  await page.locator('.menu.title .items button').nth(1).click();
  await page.locator('.menu .items button.primary').click();
  ok((await page.textContent('.picks')).includes('The Long Winter'), 'the last choice is remembered');
  await page.click('[data-pick="world"]');
  ok(/won on Normal/.test(await page.textContent('.one.ice')) && !/won on/.test(await page.textContent('.one.garden')), 'the world won has its trophy, the others do not');
  await page.keyboard.press('Escape');

  // a look at the other worlds, all of them seen
  for (const w of ['islands', 'worn', 'ice']) {
    await page.click('[data-pick="world"]');
    await page.click(`.worlds .one.${w}`);
    await page.click('.menu.levels button.level.normal');
    await page.waitForTimeout(600);
    await page.evaluate(() => { const g = window.__bp.state(); g.players[0].seen.fill(1); window.__bp.redraw(); window.__bp.lookAt(10 * 30 + 15); });
    await page.mouse.move(640, 330);
    for (let k = 0; k < 14; k++) await page.mouse.wheel(0, 240);
    await page.waitForTimeout(2500);
    await snap(w);
    await page.keyboard.press('Escape');
    if (!(await page.isVisible('.menu.pause'))) await page.keyboard.press('Escape');
    await page.locator('.menu.pause .items button', { hasText: 'title' }).first().click();
    await page.locator('.menu.title .items button').nth(1).click();
    await page.locator('.menu .items button.primary').click();
  }
  if (errors.length) throw new Error(errors.join('\n'));
  console.log('worlds: all fine');
} catch (e) {
  await snap('fail');
  console.error('FAILED:', e.message, errors.join('\n'));
  process.exitCode = 1;
} finally {
  await browser.close();
}
