// The planet you can see and hear, in a real browser: the land wears out and recovers, smog and life follow, land
// events play on their tile, a city clears its trees, the sea never covers land, and the music's switch is kept.
// Run against a server: URL=http://127.0.0.1:4190/ node tests/planet.mjs   (pictures: tests/shots/planet-*.png)
import { chromium } from 'playwright-core';

const URL = process.env.URL || 'http://127.0.0.1:4190/';
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/opt/pw-browsers/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1100, height: 700 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
// count what starts to sound
await page.addInitScript(() => {
  window.__osc = 0;
  const start = OscillatorNode.prototype.start;
  OscillatorNode.prototype.start = function (...a) { window.__osc++; return start.apply(this, a); };
});
const ok = (v, what) => { console.log(`${v ? 'ok  ' : 'FAIL'} ${what}`); if (!v) process.exitCode = 1; };
const bp = (f, ...a) => page.evaluate(([f, a]) => window.__bp[f](...a), [f, a]);
const snap = (n) => page.screenshot({ path: `tests/shots/planet-${n}.png` });
const set = (health, blds, size) => page.evaluate(([health, blds, size]) => {
  const s = window.__bp.state(), c = s.cities.find((x) => x.owner === 0);
  Object.assign(s, { health });
  Object.assign(c, { blds, size });
  window.__bp.redraw();
}, [health, blds, size]);

try {
  // the same music every run (each piece is composed by chance, and a slow one has fewer tones than the check expects)
await page.addInitScript(() => { let a = 7; Math.random = () => { a = (a * 1664525 + 1013904223) % 4294967296; return a / 4294967296; }; });
await page.goto(URL + '?profile=planet');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForSelector('.menu.title');
  await page.evaluate(() => { window.__bp.start(5); window.__bp.state().players[0].seen.fill(1); });
  await page.keyboard.press('b');
  await page.waitForTimeout(400);
  const at = await page.evaluate(() => window.__bp.state().cities.find((c) => c.owner === 0)?.at ?? -1);
  ok(at >= 0, 'the first city stands');
  // sound: the first piece starts by itself a few seconds after the first click or key
  await page.waitForTimeout(3500);
  const a = await page.evaluate(() => window.__osc);
  await page.waitForTimeout(4000);
  const b = await page.evaluate(() => window.__osc);
  ok(b - a > 12, `music plays (${b - a} tones in 4 s)`);
  await bp('passTime', 3);
  const fresh = await bp('look', at);
  ok(fresh.wear === 0 && fresh.bloom > 0.7 && fresh.smog === 0, `a new world is fresh: ${JSON.stringify(fresh)}`);
  await snap('fresh');

  await set(50, ['factory'], 9);
  const start = await bp('look', at);
  ok(start.wear < 0.3, `a change does not jump, it fades in (${start.wear.toFixed(2)})`);
  await bp('passTime', 6);
  const sick = await bp('look', at);
  ok(sick.wear > 0.7 && sick.bloom === 0 && sick.smog === 1, `a Factory and a sick planet show: ${JSON.stringify(sick)}`);
  await page.waitForTimeout(700);
  await snap('sick');

  await page.evaluate((at) => { for (const [kind, d] of [['dry', 1], ['storm', 3], ['flood', -2]]) window.__bp.event({ kind, at: at + d }); }, at);
  await page.waitForTimeout(900);
  await snap('events');

  // birds leave a sick planet and come back to a healthy one
  await bp('passTime', 90);
  await set(40, ['factory'], 9);
  await bp('passTime', 90);
  ok((await bp('look', at)).birds === 0, 'no birds over a sick planet');
  await set(95, ['windsun', 'park', 'recycler'], 4);
  let seen = 0, whale = null;
  for (let k = 0; k < 60 && !(seen && whale); k++) {
    await bp('passTime', 1);
    seen = Math.max(seen, (await bp('look', at)).birds);
    whale ??= (await bp('sights')).whale;
  }
  ok(seen >= 5 && whale, `birds (${seen}) and a whale come back`);
  await bp('passTime', 5);
  const well = await bp('look', at);
  ok(well.wear < 0.05 && well.bloom > 0.95 && well.smog === 0, `the land is well again: ${JSON.stringify(well)}`);
  await page.waitForTimeout(700);
  await snap('well');

  // the sea must never lie over land, from any place: a snow tile stays white, seen from everywhere on the map
  await page.mouse.move(550, 350);
  for (let k = 0; k < 6; k++) await page.mouse.wheel(0, 300);
  await page.waitForTimeout(2500);
  let blue = 0, looked = 0;
  for (const spot of await page.evaluate(() => { const s = window.__bp.state(); return [3, 6, 9, 12, 15].flatMap((r) => [6, 12, 18].map((c) => Math.min(s.h - 1, r) * s.w + c)); })) {
    await bp('lookAt', spot);
    await page.waitForTimeout(250);
    const pts = await page.evaluate(() => window.__bp.state().tiles.map((t, i) => ({ t, i })).filter(({ t }) => t.t === 'mountains' || t.t === 'snow').map(({ i }) => window.__bp.screenOf(i)).filter((p) => p.x > 270 && p.x < 1080 && p.y > 60 && p.y < 440));
    if (!pts.length) continue;
    const shot = (await page.screenshot()).toString('base64');
    const n = await page.evaluate(async ([shot, pts]) => {
      const im = new Image();
      im.src = 'data:image/png;base64,' + shot;
      await im.decode();
      const c = new OffscreenCanvas(im.width, im.height).getContext('2d');
      c.drawImage(im, 0, 0);
      return pts.filter((p) => { const [r, , b] = c.getImageData(Math.round(p.x) + 14, Math.round(p.y) + 6, 1, 1).data; return b > r + 45; }).length;
    }, [shot, pts]);
    looked += pts.length;
    blue += n;
  }
  ok(looked > 60 && blue / looked < 0.04, `no sea over mountains or snow: ${blue} blue of ${looked} looked at`);

  // the switch in the pause menu
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  if (!(await bp('menuOpen'))) await page.keyboard.press('Escape');
  await page.click('.menu button:has-text("Music: on")');
  ok(await page.isVisible('.menu button:has-text("Music: off")'), 'the pause menu turns the music off');

  await page.reload();
  await page.waitForSelector('.menu.title');
  await page.evaluate(() => window.__bp.start(5));
  await page.keyboard.press('b');
  await page.waitForTimeout(3500);
  const c = await page.evaluate(() => window.__osc);
  await page.waitForTimeout(4000);
  const d = await page.evaluate(() => window.__osc);
  ok(d - c <= 8, `with the music off only birds are left (${d - c} tones in 4 s)`);
  ok(await page.evaluate(() => Object.keys(localStorage).some((k) => k.includes('beanopocene.music') && localStorage[k] === 'off')), 'the choice is kept');
  ok(errors.length === 0, `no errors ${errors.slice(0, 3).join(' | ')}`);
} catch (e) {
  console.log('FAIL', e.message);
  process.exitCode = 1;
}
await browser.close();
