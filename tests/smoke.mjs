// A quick look at the game in a real browser: title, a new game, the board, founding a city, choosing research and
// a build, ending turns, a Gardener's farm, a reload, and (further down) planet projects, retiring a Factory, a
// Gardener that keeps working, and the World Garden waiting.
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
/** Ends turns; picks research when asked (the first tech offered), answers rival leaders (their first button), and
 * closes news of a rival's wonder. */
const endTurns = async (n) => {
  for (let k = 0; k < n; k++) {
    await bp('endTurn');
    for (let m = 0; m < 6 && (await bp('menuOpen')); m++) {
      if (await page.isVisible('.menu.research')) await page.click('.menu.research .tech.can');
      else if (await page.isVisible('.menu.speech')) await page.click('.menu.speech .items button');
      else if (await page.isVisible('.menu.wonder-msg')) await page.click('.menu.wonder-msg .items button.primary');
      else if (await page.isVisible('.menu.over')) fail('the game ended');
      else break;
    }
  }
};

try {
  step('title');
  await page.goto(URL + '?profile=smoke', { waitUntil: 'load' });
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForSelector('.menu.title');
  await snap('title');

  step('new game');
  await page.evaluate(() => window.__bp.start(5));
  // (old places and great places bring cards of their own: finds.mjs)
  await page.evaluate(() => Object.assign(window.__bp.state(), { finds: [], sights: [] }));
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

  step('the big button asks for research; pick Farming');
  const endText = await page.textContent('#end');
  if (!/Choose research/.test(endText)) fail(`end button should ask for research: ${endText}`);
  await page.click('#end');
  await page.waitForSelector('.menu.research');
  await snap('research');
  await page.click('[data-tech="farming"]');
  await page.waitForTimeout(200);
  s = await st();
  if (s.players[0].research !== 'farming') fail(`research not set: ${s.players[0].research}`);
  if (await bp('menuOpen')) fail('the picker should close after a choice');
  if (!/Farming/.test(await page.textContent('.top .research-chip'))) fail('the top bar should show the research');

  step('the city panel: build a scout');
  if ((await bp('sel'))?.kind !== 'city') fail('the new city should be picked');
  await page.click('[data-build="scout"]');
  s = await st();
  if (s.cities.find((c) => c.owner === 0).build !== 'scout') fail('build not set');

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
  await endTurns(6);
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

  step('a Gardener builds a farm');
  const gid = await page.evaluate(() => {
    const s = window.__bp.state();
    if (!s.players[0].known.includes('farming')) s.players[0].known.push('farming');
    if (s.players[0].research === 'farming') s.players[0].research = null;
    const c = s.cities.find((x) => x.owner === 0);
    c.build = 'gardener';
    c.work = 100;
    return c.id;
  });
  await endTurns(1);
  s = await st();
  const gardener = s.units.find((u) => u.owner === 0 && u.kind === 'gardener');
  if (!gardener) fail(`no gardener built in city ${gid}`);
  const field = await page.evaluate((id) => {
    const s = window.__bp.state(), u = s.units.find((x) => x.id === id), w = s.w;
    const c = u.at % w, r = Math.floor(u.at / w), odd = r & 1;
    const nb = [[1, 0], [-1, 0], [odd ? 1 : 0, -1], [odd ? 0 : -1, -1], [odd ? 1 : 0, 1], [odd ? 0 : -1, 1]];
    for (const [dc, dr] of nb) {
      const i = (r + dr) * w + c + dc;
      const t = s.tiles[i];
      if (t && ['meadow', 'plains', 'hills'].includes(t.t) && !t.imp && !s.cities.some((x) => x.at === i)) { u.at = i; return i; }
    }
    // no open field by this city: make one out of a forest (setup only; clearing is tested in the rules tests)
    for (const [dc, dr] of nb) {
      const i = (r + dr) * w + c + dc;
      const t = s.tiles[i];
      if (t && ['forest', 'marsh', 'desert', 'snow'].includes(t.t) && !s.cities.some((x) => x.at === i)) { t.t = 'plains'; u.at = i; return i; }
    }
    return -1;
  }, gardener.id);
  if (field < 0) fail(`no farmable tile next to the city: ${await page.evaluate((id) => { const s = window.__bp.state(), u = s.units.find((x) => x.id === id); return JSON.stringify({ at: u.at, w: s.w, city: s.cities.map((c) => [c.owner, c.at]) }); }, gardener.id)}`);
  await bp('lookAt', field);
  await page.waitForTimeout(300);
  const gp = await bp('screenOf', field);
  for (let k = 0; k < 4 && (await bp('sel'))?.id !== gardener.id; k++) await page.mouse.click(gp.x, gp.y);
  if ((await bp('sel'))?.id !== gardener.id) fail('could not pick the gardener');
  await page.click('[data-job="farm"]');
  s = await st();
  if (s.units.find((u) => u.id === gardener.id).job?.kind !== 'farm') fail('the farm job did not start');
  await endTurns(4);
  s = await st();
  if (s.tiles[field].imp !== 'farm') fail('no farm after four turns');
  await bp('lookAt', field);
  await page.waitForTimeout(500);
  await snap('farm');

  step('a Fava stick-bean next to yours: war, odds, a fight');
  const duel = await page.evaluate(() => {
    const s = window.__bp.state();
    const city = s.cities.find((c) => c.owner === 0);
    const w = s.w, r0 = Math.floor(city.at / w), c0 = city.at % w;
    const ring = (at) => {
      const r = Math.floor(at / w), c = at % w, odd = r & 1;
      return [[1, 0], [-1, 0], [odd ? 1 : 0, -1], [odd ? 0 : -1, -1], [odd ? 1 : 0, 1], [odd ? 0 : -1, 1]]
        .map(([dc, dr]) => (r + dr) * w + c + dc).filter((i) => i >= 0 && i < s.tiles.length);
    };
    const open = (i) => s.tiles[i] && ['meadow', 'plains', 'forest', 'hills', 'desert'].includes(s.tiles[i].t) && !s.cities.some((c) => c.at === i) && !s.units.some((u) => u.at === i);
    void r0; void c0;
    for (const a of ring(city.at)) {
      if (!open(a)) continue;
      const b = ring(a).find((j) => j !== city.at && open(j));
      if (b === undefined) continue;
      for (const i of [a, b]) { s.tiles[i].t = 'plains'; s.tiles[i].river = false; }
      const mk = (owner, at) => ({ id: s.nextId++, owner, kind: owner === 0 ? 'crawler' : 'stick', at, moves: owner === 0 ? 2 : 1, hp: 10, fortified: false, skip: false, goal: -1, job: null, aboard: -1 });
      const mine = mk(0, a), theirs = mk(2, b);
      s.units.push(mine, theirs);
      return { mine: mine.id, theirs: theirs.id, a, b };
    }
    return null;
  });
  if (!duel) fail('no room for a duel next to the city');
  await bp('redraw');
  await bp('lookAt', duel.a);
  await page.waitForTimeout(400);
  const ap = await bp('screenOf', duel.a);
  for (let k = 0; k < 5 && (await bp('sel'))?.id !== duel.mine; k++) await page.mouse.click(ap.x, ap.y);
  if ((await bp('sel'))?.id !== duel.mine) fail('could not pick the crawler');
  const bpos = await bp('screenOf', duel.b);
  await page.mouse.click(bpos.x, bpos.y);
  await page.waitForTimeout(200);
  if (!/at peace/.test(await page.textContent('.panel'))) fail('the panel should say you are at peace');
  await page.mouse.click(bpos.x, bpos.y);
  await page.waitForSelector('.menu .card h1');
  if (!/War with/.test(await page.textContent('.menu h1'))) fail('a second click should ask about war');
  await snap('war-question');
  await page.click('.menu .items button:nth-child(2)');
  await page.waitForTimeout(300);
  s = await st();
  if (!s.players[2].dip.war) fail('war not declared');
  const panelText = await page.textContent('.panel');
  if (!/likely win|risky|likely loss/.test(panelText)) fail(`odds not shown: ${panelText}`);
  await snap('attack-odds');
  await page.mouse.click(bpos.x, bpos.y);
  await page.waitForTimeout(350);
  await snap('fight');
  s = await st();
  const left = [duel.mine, duel.theirs].filter((id) => s.units.some((u) => u.id === id));
  if (left.length !== 1) fail(`one of the two should be gone: ${left}`);
  await page.waitForTimeout(900);

  // a won fight brings a star, and a card to spend it
  await page.waitForTimeout(900);
  if (await page.isVisible('.menu.star')) await page.click('.menu.star button.use');
  await page.waitForTimeout(200);
  step('the peoples card');
  await page.keyboard.press('p');
  await page.waitForSelector('.menu.peoples');
  const cards = await page.$$eval('.people-card', (els) => els.map((e) => e.textContent));
  if (!cards.some((c) => /Fava/.test(c) && /At war/.test(c))) fail(`the Fava Folk should show at war: ${cards}`);
  await snap('peoples');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  if (await bp('menuOpen')) fail('Esc should close the peoples card');

  step('a few turns at war');
  await endTurns(4);
  s = await st();
  await snap('war-turns');

  step('reload continues the game');
  await page.reload();
  await page.waitForSelector('.menu.title');
  const label = await page.textContent('.menu .items button');
  const turnNow = s.turn;
  if (!label.includes(`Continue (turn ${turnNow})`)) fail(`continue button wrong: ${label}`);
  await page.click('.menu .items button');
  await page.waitForTimeout(1000);
  s = await st();
  if (s.turn !== turnNow || s.cities.filter((c) => c.owner === 0).length !== 1 || !s.tiles.some((t) => t.imp === 'farm')) fail('save not loaded');
  await snap('continued');

  step('the planet gets sick: a stage message, the planet card, the city line');
  const cityAt = await page.evaluate(() => {
    const s = window.__bp.state();
    const c = s.cities.find((x) => x.owner === 0);
    c.size = 8;
    c.blds.push('factory', 'windsun', 'park', 'recycler');
    s.health = 51.5;
    s.stage = 0;
    return c.at;
  });
  await bp('redraw');
  await bp('lookAt', cityAt);
  await bp('endTurn');
  await page.waitForSelector('.menu.planet-msg');
  if (!/getting sick/.test(await page.textContent('.menu.planet-msg'))) fail('the stage message should say the planet is getting sick');
  await snap('planet-stage');
  await page.click('.menu.planet-msg .items button:nth-child(2)');
  await page.waitForSelector('.menu.planet');
  const card = await page.textContent('.menu.planet');
  if (!/Health: \d+ of 100/.test(card) || !/You/.test(card) || !/Forests/.test(card)) fail(`planet card incomplete: ${card}`);
  await snap('planet-card');
  await page.keyboard.press('Escape');
  for (let m = 0; m < 6 && (await bp('menuOpen')); m++) {
    if (await page.isVisible('.menu.speech')) await page.click('.menu.speech .items button');
    else if (await page.isVisible('.menu.research')) await page.click('.menu.research .tech.can');
    else break;
  }
  if (!/Planet \d+/.test(await page.textContent('.top'))) fail('the planet chip should be in the top bar');
  const cpos = await bp('screenOf', cityAt);
  // Shift: pick what is on the tile instead of walking the picked unit there
  await page.keyboard.down('Shift');
  for (let k = 0; k < 8 && (await bp('sel'))?.kind !== 'city'; k++) await page.mouse.click(cpos.x, cpos.y);
  await page.keyboard.up('Shift');
  if (!/Planet: .* every 10 turns/.test(await page.textContent('.panel'))) fail('the city panel should show its footprint');
  await page.mouse.move(cpos.x, cpos.y);
  for (let k = 0; k < 6; k++) await page.mouse.wheel(0, -300);
  await page.waitForTimeout(1200);
  await snap('city-props');

  step('a very sick sky');
  await page.evaluate(() => { window.__bp.state().health = 25; });
  for (let k = 0; k < 6; k++) await page.mouse.wheel(0, 300);
  await page.waitForTimeout(3000);
  await snap('sick-sky');
  await page.evaluate(() => { window.__bp.state().health = 51; });

  step('a Green Pact offer');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);
  if (await bp('menuOpen')) await page.keyboard.press('Escape');
  await page.evaluate(() => window.__bp.event({ kind: 'pactOffer', owner: 1, city: -1 }));
  await page.waitForSelector('.menu.speech');
  if (!/Green Pact/.test(await page.textContent('.menu.speech'))) fail('the pact offer should name the Green Pact');
  await snap('pact-offer');
  await page.click('.menu.speech .items button');
  await page.waitForTimeout(200);
  s = await st();
  if (!s.players[1].dip.pact) fail('accepting should make a pact');

  step('asks: Old Fava asks for work (say no), Lady Lima for a forest (say yes)');
  await page.evaluate(() => {
    const s = window.__bp.state(), c = s.cities.find((x) => x.owner === 0);
    c.work = 30;
    // the war from before is over: asks come in peace
    Object.assign(s.players[2].dip, { war: false, since: s.turn - 10, mood: 0 });
    s.players[2].dip.open = { id: 'tribute', turn: s.turn, city: c.id, n: 20 };
    window.__bp.event({ kind: 'ask', owner: 2, ask: 'tribute', city: -1 });
  });
  await page.waitForSelector('.menu.speech .ask-if');
  const fava = await page.textContent('.menu.speech');
  if (!/Send 20 work/.test(fava) || !/If you say yes/.test(fava) || !/If you say no/.test(fava) || !/may start a war/.test(fava)) fail(`the ask should say what each answer brings: ${fava}`);
  if ((await page.$$('.menu.speech .items button')).length !== 2) fail('an ask has two buttons');
  await snap('ask-fava');
  await page.click('.menu.speech .items button:nth-child(2)');
  await page.waitForTimeout(300);
  s = await st();
  if (s.players[2].dip.threat?.why !== 'no' || s.players[2].dip.open) fail(`saying no to Fava should bring a threat: ${JSON.stringify(s.players[2].dip.threat)}`);
  if (!/is angry/.test(await page.textContent('.toasts'))) fail('a toast should say Fava is angry');
  await page.evaluate(() => {
    const s = window.__bp.state();
    s.players[1].dip.open = { id: 'forest', turn: s.turn, n: 25 };
    window.__bp.event({ kind: 'ask', owner: 1, ask: 'forest', city: -1 });
  });
  await page.waitForSelector('.menu.speech .ask-if');
  if (!/plant a new forest/.test(await page.textContent('.menu.speech'))) fail('Lima should ask for a forest');
  await snap('ask-lima');
  await page.click('.menu.speech .items button.primary');
  await page.waitForTimeout(300);
  s = await st();
  if (s.players[1].dip.promise?.id !== 'forest') fail('saying yes to Lima should make a promise');
  await page.evaluate(() => { for (const p of window.__bp.state().players) p.seen.fill(1); });
  await bp('redraw');
  await bp('peoples');
  await page.waitForSelector('.menu.peoples');
  const ppl = await page.textContent('.menu.peoples');
  if (!/Your promise: plant a forest/.test(ppl) || !/They threatened you/.test(ppl)) fail(`the Peoples card should show the promise and the threat: ${ppl}`);
  await snap('peoples-promise');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);
  await page.evaluate(() => {
    const s = window.__bp.state();
    s.players[1].dip.promise = null;
    s.players[2].dip.threat = null;
  });

  step('a wonder: the city panel offers it, the city finishes it');
  await page.evaluate(() => {
    const s = window.__bp.state();
    s.players[0].known.push(...['fire', 'stone', 'wheel', 'bronze', 'clay', 'letters', 'boats'].filter((k) => !s.players[0].known.includes(k)));
  });
  await bp('redraw');
  for (let k = 0; k < 8 && (await bp('sel'))?.kind !== 'city'; k++) {
    await page.keyboard.down('Shift');
    await page.mouse.click(cpos.x, cpos.y);
    await page.keyboard.up('Shift');
  }
  await page.waitForSelector('.panel [data-build="pod"]');
  await page.click('.panel [data-build="pod"]');
  await page.evaluate(() => { const s = window.__bp.state(); s.cities.find((c) => c.owner === 0).work = 200; });
  await endTurns(1);
  s = await st();
  if (!s.cities.find((c) => c.owner === 0).wonders.includes('pod')) fail('the Great Pod should be finished');
  await page.evaluate(() => { const c = window.__bp.state().cities.find((x) => x.owner === 0); c.wonders.push('lantern', 'storytree', 'clockwork', 'vault'); });
  await bp('redraw');
  await page.waitForTimeout(800);
  await snap('wonders-city');

  step('the ways to win (V)');
  await page.keyboard.press('v');
  await page.waitForSelector('.menu.winning');
  const win = await page.textContent('.menu.winning');
  if (!/By care/.test(win) || !/By conquest/.test(win) || !/By score/.test(win) || !/The Great Pod/.test(win)) fail(`winning card incomplete: ${win}`);
  await snap('winning');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);

  step('a win by care, then keep playing');
  await page.evaluate(() => { const s = window.__bp.state(); s.health = 85; s.cities.find((c) => c.owner === 0).wonders.push('garden'); });
  await bp('redraw');
  await bp('endTurn');
  // other news of the turn (the planet is fresh again, rivals speaking) comes first
  for (let m = 0; m < 8 && !(await page.isVisible('.menu.victory')); m++) {
    if (await page.isVisible('.menu.planet-msg')) await page.click('.menu.planet-msg .items button');
    else if (await page.isVisible('.menu.speech')) await page.click('.menu.speech .items button');
    else if (await page.isVisible('.menu.research')) await page.click('.menu.research .tech.can');
    else await page.waitForTimeout(200);
  }
  await page.waitForSelector('.menu.victory');
  if (!/You won/.test(await page.textContent('.menu.victory'))) fail('the victory screen should say you won');
  await snap('victory');
  await page.click('.menu.victory .items button');
  for (let m = 0; m < 6 && (await bp('menuOpen')); m++) {
    if (await page.isVisible('.menu.speech')) await page.click('.menu.speech .items button');
    else if (await page.isVisible('.menu.research')) await page.click('.menu.research .tech.can');
    else break;
  }
  await endTurns(1);
  if (await page.isVisible('.menu.victory')) fail('the victory screen should come once');

  step('a canoe: a bean steps in, the canoe carries it');
  const sea = await page.evaluate(() => {
    const s = window.__bp.state();
    const c = s.cities.find((x) => x.owner === 0);
    const w = s.w, odd = (Math.floor(c.at / w)) & 1;
    const ring = (at) => {
      const r = Math.floor(at / w), cc = at % w, o = r & 1;
      return [[1, 0], [-1, 0], [o ? 1 : 0, -1], [o ? 0 : -1, -1], [o ? 1 : 0, 1], [o ? 0 : -1, 1]]
        .map(([dc, dr]) => (r + dr) * w + cc + dc).filter((i) => i >= 0 && i < s.tiles.length);
    };
    void odd;
    // a little bay next to the city (the test makes the sea)
    const near = ring(c.at);
    const bay = near.find((j) => !s.units.some((u) => u.at === j));
    const more = ring(bay).filter((j) => j !== c.at && !near.includes(j) && !s.cities.some((x) => x.at === j) && !s.units.some((u) => u.at === j));
    for (const j of [bay, ...more]) { s.tiles[j].t = 'coast'; s.tiles[j].river = false; s.tiles[j].imp = null; s.tiles[j].road = false; }
    s.players[0].known.push('boats');
    const mk = (kind, at) => { const u = { id: s.nextId++, owner: 0, kind, at, moves: kind === 'canoe' ? 3 : 1, hp: 10, fortified: false, skip: false, goal: -1, job: null, aboard: -1 }; s.units.push(u); return u; };
    const boat = mk('canoe', bay);
    const bean = mk('stick', c.at);
    return { bay, next: more[0], boat: boat.id, bean: bean.id, city: c.at };
  });
  await page.evaluate(() => window.__bp.rebuild());
  await bp('redraw');
  await bp('lookAt', sea.bay);
  await page.waitForTimeout(500);
  const hp = await bp('screenOf', sea.city);
  for (let k = 0; k < 10 && (await bp('sel'))?.id !== sea.bean; k++) {
    await page.keyboard.down('Shift');
    await page.mouse.click(hp.x, hp.y);
    await page.keyboard.up('Shift');
  }
  if ((await bp('sel'))?.id !== sea.bean) fail('could not pick the bean in the city');
  const bayPos = await bp('screenOf', sea.bay);
  await page.mouse.click(bayPos.x, bayPos.y);
  await page.mouse.click(bayPos.x, bayPos.y);
  await page.waitForTimeout(500);
  s = await st();
  if (s.units.find((u) => u.id === sea.bean).aboard !== sea.boat) fail('the bean should be in the canoe');
  if (sea.next !== undefined) {
    for (let k = 0; k < 6 && (await bp('sel'))?.id !== sea.boat; k++) await page.mouse.click(bayPos.x, bayPos.y);
    if ((await bp('sel'))?.id !== sea.boat) fail('could not pick the canoe');
    if (!/Carries 1 of 2/.test(await page.textContent('.panel'))) fail('the canoe should say it carries one');
    const np = await bp('screenOf', sea.next);
    await page.mouse.click(np.x, np.y);
    await page.mouse.click(np.x, np.y);
    await page.waitForTimeout(700);
    s = await st();
    if (s.units.find((u) => u.id === sea.bean).at !== sea.next) fail('the canoe should carry the bean');
  }
  await snap('canoe');

  step('the new units, and an upgrade with U');
  await page.evaluate((city) => {
    const s = window.__bp.state();
    s.players[0].known.push(...['fire', 'stone', 'wheel', 'bronze', 'iron', 'steam'].filter((k) => !s.players[0].known.includes(k)));
    const c = s.cities.find((x) => x.owner === 0);
    c.work = 200;
    const land = s.tiles.map((t, i) => i).filter((i) => ['meadow', 'plains', 'hills', 'desert'].includes(s.tiles[i].t) && !s.units.some((u) => u.at === i) && !s.cities.some((x) => x.at === i));
    const near = land.sort((a, b) => Math.abs(a % s.w - city % s.w) + Math.abs(Math.floor(a / s.w) - Math.floor(city / s.w)) - (Math.abs(b % s.w - city % s.w) + Math.abs(Math.floor(b / s.w) - Math.floor(city / s.w))));
    const mk = (kind, at) => s.units.push({ id: s.nextId++, owner: 0, kind, at, moves: 1, hp: 10, fortified: false, skip: false, goal: -1, job: null, aboard: -1 });
    mk('rider', near[0]);
    mk('flinger', near[1]);
    const water = s.tiles.map((t, i) => i).find((i) => s.tiles[i].t === 'coast' && !s.units.some((u) => u.at === i));
    if (water !== undefined) mk('steamer', water);
    mk('stick', city);
  }, sea.city);
  await bp('redraw');
  await page.waitForTimeout(600);
  await snap('new-units');
  const oldStick = (await st()).units.filter((u) => u.kind === 'stick' && u.at === sea.city && u.owner === 0).at(-1);
  for (let k = 0; k < 10 && (await bp('sel'))?.id !== oldStick.id; k++) {
    await page.keyboard.down('Shift');
    await page.mouse.click(hp.x, hp.y);
    await page.keyboard.up('Shift');
  }
  if ((await bp('sel'))?.id !== oldStick.id) fail('could not pick the stick-bean in the city');
  if (!/Upgrade to Bronze guard/.test(await page.textContent('.panel'))) fail(`the upgrade button should offer the newest: ${await page.textContent('.panel')}`);
  await snap('upgrade');
  await page.keyboard.press('u');
  await page.waitForTimeout(300);
  s = await st();
  if (s.units.find((u) => u.id === oldStick.id).kind !== 'guard') fail('U should upgrade the bean');

  step('planet projects: the city panel lists them first, and one finishes');
  const pickMyCity = async () => {
    const c = (await st()).cities.find((x) => x.owner === 0);
    await bp('lookAt', c.at);
    await page.waitForTimeout(300);
    const p = await bp('screenOf', c.at);
    for (let k = 0; k < 8 && (await bp('sel'))?.kind !== 'city'; k++) {
      await page.keyboard.down('Shift');
      await page.mouse.click(p.x, p.y);
      await page.keyboard.up('Shift');
    }
    if ((await bp('sel'))?.kind !== 'city') fail('could not pick the city');
    return c;
  };
  await page.evaluate(() => {
    const s = window.__bp.state();
    s.players[0].known.push(...['press', 'medicine', 'iron', 'steam', 'factories', 'spark'].filter((k) => !s.players[0].known.includes(k)));
    s.cities.find((c) => c.owner === 0).build = null;
  });
  await bp('redraw');
  const pc = await pickMyCity();
  await page.waitForSelector('.panel [data-build="riverclean"]');
  if (!(await page.isVisible('.panel [data-build="seeddrones"]'))) fail('Seed Drones should be offered with Spark');
  const order = await page.evaluate(() => [...document.querySelectorAll('.panel .builds button')].map((b) => b.dataset.build));
  if (order.indexOf('riverclean') > order.indexOf('stick')) fail(`projects should come before units: ${order.join(',')}`);
  await snap('projects');
  await page.click('.panel [data-build="riverclean"]');
  await page.evaluate(() => { const s = window.__bp.state(); s.cities.find((c) => c.owner === 0).work = 400; });
  await endTurns(1);
  s = await st();
  if (!s.players[0].projects.includes('riverclean')) fail('the River Clean-up should be done');
  await pickMyCity();
  if (await page.isVisible('.panel [data-build="riverclean"]')) fail('a finished project should not be offered again');

  step('retire a Factory: it asks first');
  await page.evaluate(() => { const c = window.__bp.state().cities.find((x) => x.owner === 0); if (!c.blds.includes('factory')) c.blds.push('factory'); });
  await bp('redraw');
  await pickMyCity();
  await page.click('.panel [data-act="retire"]');
  await page.waitForSelector('.menu.retire-msg');
  if (!/work/.test(await page.textContent('.menu.retire-msg'))) fail('the retire question should say what it costs');
  await snap('retire-ask');
  await page.click('.menu.retire-msg .items button.primary');
  await page.waitForTimeout(300);
  s = await st();
  const rc = s.cities.find((c) => c.id === pc.id);
  if (rc.blds.includes('factory') || !rc.retired) fail('the Factory should be retired');
  if (await page.isVisible('.panel [data-build="factory"]')) fail('a retired Factory should not be offered again');
  await snap('retired');

  step('a Gardener keeps working: the toggle and K');
  const gid2 = await page.evaluate(() => {
    const s = window.__bp.state(), c = s.cities.find((x) => x.owner === 0);
    const u = { id: s.nextId++, owner: 0, kind: 'gardener', at: c.at, moves: 1, hp: 10, fortified: false, skip: false, goal: -1, job: null, aboard: -1, keep: true };
    s.units.push(u);
    return u.id;
  });
  await bp('redraw');
  const gpos = await bp('screenOf', pc.at);
  for (let k = 0; k < 10 && (await bp('sel'))?.id !== gid2; k++) await page.mouse.click(gpos.x, gpos.y);
  if ((await bp('sel'))?.id !== gid2) fail('could not pick the new Gardener');
  if (!/Keep working: on/.test(await page.textContent('.panel [data-act="keep"]'))) fail('Keep working should be on for a new Gardener');
  await snap('keep-working');
  await page.keyboard.press('k');
  await page.waitForTimeout(200);
  if ((await st()).units.find((u) => u.id === gid2).keep !== false) fail('K should turn Keep working off');
  if (!/Keep working: off/.test(await page.textContent('.panel [data-act="keep"]'))) fail('the toggle should say off');
  await page.click('.panel [data-act="keep"]');
  await page.waitForTimeout(200);
  if ((await st()).units.find((u) => u.id === gid2).keep !== true) fail('the toggle should turn it on again');

  step('a walk over several turns takes its steps when the turn ends');
  const walk = await page.evaluate(() => {
    const s = window.__bp.state(), c = s.cities.find((x) => x.owner === 0);
    const land = (i) => ['meadow', 'plains', 'desert', 'forest', 'hills'].includes(s.tiles[i].t) && !s.units.some((o) => o.at === i) && !s.cities.some((x) => x.at === i);
    const at = [...s.tiles.keys()].find((i) => land(i) && Math.abs((i % s.w) - (c.at % s.w)) <= 2 && Math.abs(Math.floor(i / s.w) - Math.floor(c.at / s.w)) <= 2);
    const u = { id: s.nextId++, owner: 0, kind: 'stick', at, moves: 0, hp: 10, fortified: false, skip: false, goal: -1, job: null, aboard: -1 };
    s.units.push(u);
    // a tile 4 to 6 steps away: two or more turns for a Stick-bean
    const goal = [...s.tiles.keys()].find((i) => land(i) && Math.abs((i % s.w) - (at % s.w)) >= 4 && Math.abs((i % s.w) - (at % s.w)) <= 6 && Math.floor(i / s.w) === Math.floor(at / s.w));
    u.goal = goal ?? -1;
    return { id: u.id, at, goal: u.goal };
  });
  await bp('redraw');
  if (walk.goal >= 0) {
    await endTurns(1);
    let w = (await st()).units.find((u) => u.id === walk.id);
    // it used no moves this turn: it waits, with its moves, where it stood (walked 0 steps at the start of this turn)
    if (w.at !== walk.at) fail('a walk should not step at the start of a turn');
    if (w.moves <= 0) fail('a bean on the way should start the turn with its moves');
    await endTurns(1);
    w = (await st()).units.find((u) => u.id === walk.id);
    if (w.at === walk.at) fail('the walk should take its steps when the turn ends');
    if (w.moves <= 0) fail('the start of the next turn gives its moves back');
    // pick it: the rest of its way is shown, and it can still be stopped
    await bp('lookAt', w.at);
    await page.waitForTimeout(300);
    const wp = await bp('screenOf', w.at);
    for (let k = 0; k < 8 && (await bp('sel'))?.id !== walk.id; k++) await page.mouse.click(wp.x, wp.y);
    if ((await bp('sel'))?.id !== walk.id) fail('could not pick the walking bean');
    if (!(await page.isVisible('.panel [data-act="stop"]'))) fail('a bean on the way should offer Stop walking');
    if (!/On the way/.test(await page.textContent('.panel .status'))) fail('the panel should say it is on the way');
    await snap('walk-next-turn');
    // it stays picked (the next unit comes only after the bean you just moved)
    await page.waitForTimeout(1500);
    if ((await bp('sel'))?.id !== walk.id) fail('the picked bean on the way should stay picked');
    await page.click('.panel [data-act="stop"]');
    if ((await st()).units.find((u) => u.id === walk.id).goal !== -1) fail('Stop walking should stop it');
  }

  step('a Scout explores by itself (K), and says when it stops');
  const sid = await page.evaluate(() => {
    const s = window.__bp.state(), c = s.cities.find((x) => x.owner === 0);
    const u = { id: s.nextId++, owner: 0, kind: 'scout', at: c.at, moves: 3, hp: 10, fortified: false, skip: false, goal: -1, job: null, aboard: -1 };
    s.units.push(u);
    // forget a little of the map so there is something left to explore
    for (let i = 0; i < s.tiles.length; i++) if (Math.abs((i % s.w) - (c.at % s.w)) > 6 && !s.cities.some((x) => x.at === i)) s.players[0].seen[i] = 0;
    return u.id;
  });
  await bp('redraw');
  await bp('lookAt', pc.at);
  await page.waitForTimeout(300);
  const spos = await bp('screenOf', pc.at);
  for (let k = 0; k < 12 && (await bp('sel'))?.id !== sid; k++) await page.mouse.click(spos.x, spos.y);
  if ((await bp('sel'))?.id !== sid) fail('could not pick the new Scout');
  if (!/Explore: off/.test(await page.textContent('.panel [data-act="keep"]'))) fail('a new Scout should not explore by itself');
  await page.keyboard.press('k');
  await page.waitForTimeout(200);
  if ((await st()).units.find((u) => u.id === sid).explore !== true) fail('K should turn exploring on for a Scout');
  if (!/Explore: on/.test(await page.textContent('.panel [data-act="keep"]'))) fail('the toggle should say on');
  await snap('scout-explore');
  const seenBefore = (await st()).players[0].seen.filter(Boolean).length;
  await endTurns(2);
  const seenAfter = (await st()).players[0].seen.filter(Boolean).length;
  if (seenAfter <= seenBefore) fail(`the exploring Scout should see more: ${seenBefore} -> ${seenAfter}`);
  await bp('event', { kind: 'explored', city: -1, owner: 0, unit: 'scout', at: pc.at, stop: 'met', other: 1 });
  await page.waitForTimeout(200);
  if (!/stopped exploring/.test(await page.textContent('.toasts'))) fail('a Scout that stops exploring should say so');

  step('a rival finishes a wonder: a card says who, which, and what it means');
  const fc = await page.evaluate((pcId) => {
    const s = window.__bp.state(), f = s.cities.find((x) => x.owner === 2);
    s.cities.find((x) => x.id === pcId).build = null;
    return f.id;
  }, pc.id);
  await bp('event', { kind: 'wonder', city: fc, owner: 2, wonder: 'lantern', lost: [pc.id] });
  await page.waitForSelector('.menu.wonder-msg');
  const wcard = await page.textContent('.menu.wonder-msg');
  if (!/Fava Folk/.test(wcard) || !/Lantern Tower/.test(wcard) || !/nobody else can build it/.test(wcard)) fail(`the wonder card should say who, which, and what it means: ${wcard}`);
  if (!/keeps its work/.test(wcard)) fail('the wonder card should say your city keeps its work');
  await snap('wonder-card');
  await page.click('.menu.wonder-msg .items button.primary');
  await page.waitForTimeout(200);
  if (await page.isVisible('.menu.wonder-msg')) fail('OK should close the wonder card');

  step('the World Garden waits for the planet, and says so');
  const over = await page.evaluate(() => { const s = window.__bp.state(), o = s.over; s.over = null; s.health = 60; return o; });
  await bp('redraw');
  if (!/75/.test(await page.textContent('.top .planet-btn'))) fail('the top bar should show the 75 goal while the Garden waits');
  await bp('event', { kind: 'gardenWaits', city: pc.id, owner: 0, wonder: 'garden' });
  await page.waitForSelector('.menu.garden-msg');
  if (!/75 or more/.test(await page.textContent('.menu.garden-msg'))) fail('the Garden message should say what it waits for');
  await snap('garden-waits');
  await page.click('.menu.garden-msg .items button.primary');
  await page.keyboard.press('v');
  await page.waitForSelector('.menu.winning');
  if (!/waiting for health 75/.test(await page.textContent('.menu.winning'))) fail('the ways to win should say the Garden waits');
  if (!/Projects/.test(await page.textContent('.menu.winning .scores'))) fail('the points should count planet projects');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  await page.evaluate((o) => { const s = window.__bp.state(); s.over = o; s.health = 85; }, over);
  await bp('redraw');

  step('zoomed out');
  await page.mouse.move(640, 360);
  for (let k = 0; k < 8; k++) await page.mouse.wheel(0, 300);
  await page.waitForTimeout(800);
  await snap('wide');

  step('the island hears what was done: at the save, and from an old save after a reload');
  const heard = () => page.evaluate(() => JSON.parse(localStorage.getItem('p.smoke.island.from.beanopocene')));
  const did = await page.evaluate(() => { const s = window.__bp.state(); s.over = { player: 0, how: 'care' }; return s.cities.some((c) => c.owner === 0 && c.orig === 0 && c.wonders.length); });
  await bp('endTurn');
  const first = await heard();
  if (first?.v !== 1 || !first.done.win || !first.done.winCare || !!first.done.wonder !== did) fail(`the island should hear of the caring win: ${JSON.stringify(first)}`);
  await page.reload();
  await page.waitForSelector('.menu.title');
  if (JSON.stringify(await heard()) !== JSON.stringify(first)) fail('the first times should stay after a reload');
  await page.evaluate(() => localStorage.removeItem('p.smoke.island.from.beanopocene'));
  await page.reload();
  await page.waitForSelector('.menu.title');
  if (Object.keys((await heard())?.done ?? {}).sort().join() !== Object.keys(first.done).sort().join()) fail('an old save should fill the list in');
} catch (e) {
  errors.push(`test: ${e.message}`);
  await snap('failure');
}
console.log(errors.length ? `\n${errors.length} problem(s):\n${errors.join('\n')}` : '\nOK: no console errors');
await browser.close();
process.exit(errors.length ? 1 : 0);
