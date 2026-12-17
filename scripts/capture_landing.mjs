/**
 * Re-shoots the landing page's product previews from the running app.
 *
 *   npm run dev            # in one terminal
 *   npm run capture-landing
 *   npm run capture-landing -- --only watch-record,stats-flag
 *
 * Every shot is taken as a signed-out visitor, so players who opted out of the public
 * pages (src/lib/hiddenPlayers.ts) are never baked into an image. If someone opts out
 * later, re-run this — an image can't filter itself.
 *
 * Read-only: it never saves an event. The Record panel is unlocked by patching one line
 * of the dev-served App.tsx inside this browser only; drafts stay in this browser's own profile.
 *
 * The video panel is left empty: no game footage goes into these images. The game is a
 * USQ one (CAPTURE_GAME, CAPTURE_TIME override it).
 *
 * Needs Google Chrome installed (CHROME_PATH overrides the location).
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'public/landing');
const FACTS = path.join(ROOT, 'src/components/landing/facts.json');
const BASE = process.env.CAPTURE_URL || 'http://localhost:3000';
const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

// The game every watch-page shot uses: its full button text in the game list, or a prefix
// of it. Keep it a USQ game from a small tournament; the shots are public marketing.
const GAME = process.env.CAPTURE_GAME || 'Heat vs Boom TrainSpace City - Game 1';
// Where in the game the shots are parked, in video seconds.
const GAME_TIME = Number(process.env.CAPTURE_TIME || 1500);

const onlyArg = process.argv.indexOf('--only');
const only = onlyArg > -1 ? new Set(process.argv[onlyArg + 1].split(',')) : null;

// Every shot is cropped below the site header, so these heights are the preview plus that.
// The previews are laid out at 1440x835 and 390x660 (PreviewDeck.tsx); keep the ratios.
const HEADER = 65;
const TABLES = { width: 1120, height: 649 + HEADER, deviceScaleFactor: 1.6 };
const WATCH = { width: 1440, height: 835 + HEADER, deviceScaleFactor: 1.4 };
const WIDE = { width: 1860, height: 1079 + HEADER, deviceScaleFactor: 1.1 };
const PHONE = { width: 390, height: 660 + HEADER, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

const wait = ms => new Promise(r => setTimeout(r, ms));
const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  userDataDir: path.join(tmpdir(), 'quadball-capture-profile'),
  args: [
    '--mute-audio', '--hide-scrollbars',
    // e.g. CHROME_ARGS=--no-sandbox when running as root in a container.
    ...(process.env.CHROME_ARGS || '').split(' ').filter(Boolean),
  ],
});

async function open(hash, viewport, init) {
  const page = await browser.newPage();
  await page.setViewport(viewport);
  await page.bringToFront();
  if (init) await page.evaluateOnNewDocument(...init);
  await page.evaluateOnNewDocument(() => {
    // No game footage in the shots: YouTube is replaced by a stand-in player that paints an
    // empty panel and only keeps time, so the app's seek and sync code still runs.
    window.YT = {
      PlayerState: { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 },
      Player: function (el, opts = {}) {
        const host = typeof el === 'string' ? document.getElementById(el) : el;
        const blank = document.createElement('div');
        blank.style.cssText = 'width:100%;height:100%;background:#1f2937';
        host.replaceWith(blank);
        let time = 0;
        const api = {
          getIframe: () => blank,
          getCurrentTime: () => time,
          seekTo: t => { time = t; },
          getDuration: () => 3600,
          getPlayerState: () => 2,
          getPlaybackRate: () => 1,
          getVolume: () => 0,
          isMuted: () => true,
          getVideoLoadedFraction: () => 1,
          getAvailablePlaybackRates: () => [1],
          addEventListener: () => {},
          removeEventListener: () => {},
          destroy: () => {},
        };
        const player = new Proxy(api, { get: (o, k) => (k in o ? o[k] : () => {}) });
        setTimeout(() => opts.events?.onReady?.({ target: player, data: null }), 50);
        return player;
      },
    };
    // Drafts outlive a reload, so drop the goal the last run left in the queue.
    Object.keys(localStorage).filter(k => k.startsWith('qr_drafts:')).forEach(k => localStorage.removeItem(k));
    // Headless Chrome stalls smooth scrolling whenever it isn't painting.
    const scrollBy = Element.prototype.scrollBy;
    Element.prototype.scrollBy = function (o) { return scrollBy.call(this, { ...o, behavior: 'instant' }); };
    const get = Storage.prototype.getItem;
    // The guided tour would otherwise cover the first watch-page shot.
    Storage.prototype.getItem = function (key) {
      return String(key).startsWith('qr_tour_seen') ? 'seen' : get.call(this, key);
    };
  });
  await page.setRequestInterception(true);
  page.on('request', async req => {
    if (!/\/src\/App\.tsx/.test(req.url())) return req.continue();
    const source = await (await fetch(req.url())).text();
    const patched = source
      .replace(/const canRecordEvents = [^;]+;/, 'const canRecordEvents = true;')
      .replace('setPlayer(e.target)', 'setPlayer(window.__player = e.target)');
    if (!patched.includes('canRecordEvents = true') || !patched.includes('window.__player')) {
      throw new Error('App.tsx changed: canRecordEvents or setPlayer(e.target) is no longer there to patch.');
    }
    return req.respond({ contentType: 'text/javascript', body: patched });
  });
  await page.goto(`${BASE}/${hash}`);
  return page;
}

async function shoot(page, name) {
  if (only && !only.has(name.replace(/-phone$/, ''))) return;
  const { width, height } = page.viewport();
  // Clicking a tab can scroll the phone layout; start every shot from the video.
  const scrollY = await page.evaluate(() => {
    for (let el = document.querySelector('[data-tour="video-player"]'); el; el = el.parentElement) el.scrollTop = 0;
    return window.scrollY;
  });
  await page.screenshot({
    path: path.join(OUT, `${name}.webp`), type: 'webp', quality: 80,
    clip: { x: 0, y: scrollY + HEADER, width, height: height - HEADER },
  });
  console.log(`  ${name}.webp`);
}

/** Clicks the first element whose own text matches exactly (or starts with, for `prefix`). */
async function click(page, text, { prefix = false } = {}) {
  const ok = await page.evaluate((text, prefix) => {
    const nodes = [...document.querySelectorAll('button, [data-tour^="tab-"]')];
    const hit = nodes.find(n => {
      const t = n.textContent.trim();
      return prefix ? t.startsWith(text) : t.replace(/\d+$/, '') === text;
    });
    hit?.click();
    return !!hit;
  }, text, prefix);
  if (!ok) throw new Error(`Nothing to click matching "${text}"`);
  await wait(700);
}

const clickTitle = async (page, title) => {
  await page.evaluate(t => document.querySelector(`button[title="${t}"]`)?.click(), title);
  await wait(700);
};

const tableReady = page => page.waitForFunction(() => document.querySelectorAll('tbody tr').length > 5, { timeout: 45000 });

async function captureStats(viewport, suffix) {
  const phone = suffix !== '';
  for (const [name, hash] of [['stats-quadball', '#/stats'], ['stats-dodgeball', '#/stats?sport=beaters'], ['stats-flag', '#/stats?sport=seekers']]) {
    const page = await open(hash, viewport);
    await tableReady(page);
    if (name === 'stats-quadball' && !phone) {
      const text = await page.evaluate(() => document.body.innerText);
      const n = label => Number((text.match(new RegExp(`([\\d,]+) ${label}`)) || [])[1]?.replace(/,/g, '') || 0);
      const facts = { events: n('events'), games: n('games'), teams: n('teams'), capturedAt: new Date().toISOString().slice(0, 10) };
      await writeFile(FACTS, JSON.stringify(facts, null, 2) + '\n');
      console.log('  facts', JSON.stringify(facts));
    }
    // The site header sticks to the top on phones and would land inside the crop.
    await page.addStyleTag({ content: 'header{position:static!important}' });
    // Start at the table's own heading, past the data-source line and filters.
    await page.evaluate(top => {
      const heading = [...document.querySelectorAll('main h2')].find(h => h.offsetParent);
      if (heading) window.scrollTo(0, heading.getBoundingClientRect().top + window.scrollY - top);
    }, HEADER + 14);
    await wait(300);
    await shoot(page, name + suffix);
    await page.close();
  }
}

/**
 * The Player pages shot shows a made-up player, so no real person is singled out on the
 * landing page. It loads a real page with the same shape (one USQ season, two games) for the
 * layout, then swaps every name and number on screen for the ones below. Nothing is written
 * anywhere: the swap lives in this headless browser's DOM only.
 */
const LAYOUT_PLAYER = process.env.CAPTURE_LAYOUT_PLAYER || '2EBJCCjYvr';
const STAGED = {
  name: 'Jane Doe',
  number: '#12',
  // PLAYER GP MIN G A PTS M S% TO CTRL%
  season: ['Jane Doe', '2', '59.3', '5', '2', '7', '5', '50.0%', '1', '43.6%'],
  // The Scoring Profile chart (components/ui/ScoringProfile.tsx): Shot 1/4, Drive 4/6 with one KO,
  // matching the season row (5 goals, 5 misses). `field` is a made-up "everyone in these games" for the average ticks.
  scoring: {
    counts: { shotGoals: 1, shotMisses: 3, dunkGoals: 4, driveMisses: 1, koMisses: 1, untaggedGoals: 0, untaggedMisses: 0 },
    field: { shotGoals: 30, shotMisses: 49, dunkGoals: 61, driveMisses: 32, koMisses: 18, untaggedGoals: 0, untaggedMisses: 0 },
  },
  // opponent, label, then GP MIN G A TO + − +/−
  games: [
    ['Washington Generals', 'Game 1', '1', '31.4', '3', '1', '0', '12', '14', '-2'],
    ['Washington Generals', 'Game 2', '1', '27.9', '2', '1', '1', '11', '12', '-1'],
  ],
};

async function stageProfile(page) {
  const missing = await page.evaluate(staged => {
    const problems = [];
    const main = document.querySelector('main') || document.body;
    const heading = main.querySelector('h2.text-3xl');
    const realName = heading?.textContent.trim();
    if (!realName) return ['no player name'];
    // Elements that read as the player's name or number, even when React split the text up.
    for (const el of [heading, ...main.querySelectorAll('*')]) {
      if ([...el.children].some(c => c.textContent.trim())) continue;
      const text = el.textContent.trim();
      if (text === realName) el.textContent = staged.name;
      else if (/^#\s*\d+$/.test(text)) el.textContent = staged.number;
    }
    if (heading.textContent.trim() !== staged.name) heading.textContent = staged.name;
    // The team chips belong to the real player; a made-up one has none.
    const other = [...main.querySelectorAll('*')].find(el => el.children.length === 0 && el.textContent.trim().toUpperCase() === 'OTHER');
    if (other) other.parentElement.style.display = 'none'; else problems.push('team chips');
    const tables = [...main.querySelectorAll('table')];
    const byHeader = text => tables.find(t => t.querySelector('thead')?.textContent.toUpperCase().includes(text));
    const fill = (cells, values) => cells.forEach((td, i) => {
      if (values[i] === undefined) return;
      const leaf = [...td.querySelectorAll('*')].reverse().find(el => el.children.length === 0 && el.textContent.trim()) || td;
      leaf.textContent = values[i];
    });
    const season = byHeader('CTRL%');
    if (season) fill([...season.querySelectorAll('tbody tr')[0].children], staged.season); else problems.push('season table');
    const log = [...tables].find(t => /\+\/−|\+\/-/.test(t.querySelector('thead')?.textContent || '') && t.querySelector('tbody a, tbody button'));
    const rows = log ? [...log.querySelectorAll('tbody tr')].filter(r => r.children.length > 3) : [];
    if (rows.length !== staged.games.length) problems.push(`game log has ${rows.length} rows, expected ${staged.games.length}`);
    rows.forEach((row, i) => {
      const [opponent, label, ...stats] = staged.games[i] || [];
      const [first, ...rest] = row.children;
      const texts = [...first.querySelectorAll('*')].filter(el => el.children.length === 0 && el.textContent.trim());
      if (texts[0]) texts[0].textContent = `vs ${opponent}`;
      if (texts[1]) texts[1].textContent = label;
      fill(rest, stats);
    });
    if (!main.querySelector('[data-scoring-profile]')) problems.push('scoring profile');
    if (main.innerText.includes(realName)) problems.push(`${realName} still on the page`);
    return problems;
  }, STAGED);
  if (missing.length) throw new Error(`Player page changed, couldn't stage: ${missing.join(', ')}`);
}

async function captureProfile(viewport, suffix) {
  const page = await open(`#/player/${LAYOUT_PLAYER}`, viewport, [s => { window.__stagedScoring = s; }, STAGED.scoring]);
  await page.waitForFunction(() => [...document.querySelectorAll('table thead')].some(t => t.textContent.toUpperCase().includes('CTRL%'))
    && document.querySelector('main h2.text-3xl'), { timeout: 45000 });
  await wait(2000);
  await stageProfile(page);
  await page.addStyleTag({ content: 'header{position:static!important}' });
  await page.evaluate(() => window.scrollTo(0, 0));
  await wait(300);
  await shoot(page, 'stats-profile' + suffix);
  await page.close();
}

/** Leaves a goal in the pending queue with its scorer picked, ready to save (never saved). */
async function draftGoal(page) {
  await page.evaluate(() => [...document.querySelectorAll('[data-tour="record-actions"] button')]
    .find(b => b.textContent.trim().toLowerCase() === 'goal').click());
  await wait(800);
  const select = '[data-tour="draft-queue"] select';
  const scorer = await page.$eval(select, el => [...el.options].find(o => /^\[C\]/.test(o.textContent.trim()))?.value);
  if (!scorer) throw new Error('No on-pitch player to credit the goal to. Are the rosters loaded?');
  await page.select(select, scorer);
  await wait(600);
}

async function captureWatch(viewport, suffix) {
  const phone = suffix !== '';
  const page = await open('#/tracker', viewport);
  await page.waitForFunction(g => [...document.querySelectorAll('button')].some(b => b.textContent.startsWith(g)), { timeout: 45000 }, GAME);
  await click(page, GAME, { prefix: true });
  await page.waitForFunction(() => [...document.querySelectorAll('button')].filter(b => b.textContent.trim().startsWith('Seek')).length > 10, { timeout: 30000 });
  await wait(4000);
  await page.evaluate(t => window.__player.seekTo(t, true), GAME_TIME);
  await page.waitForFunction(t => Math.abs(window.__player.getCurrentTime() - t) < 2, { timeout: 15000 }, GAME_TIME);
  await wait(1200);
  await clickTitle(page, 'Scroll to event nearest current time');
  await wait(2500);

  await shoot(page, 'watch-events' + suffix);

  await click(page, 'Players');
  await shoot(page, 'watch-players' + suffix);
  await click(page, 'Momentum');
  await wait(1200);
  await shoot(page, 'watch-momentum' + suffix);
  await click(page, 'Record');
  await draftGoal(page);
  await shoot(page, 'watch-record' + suffix);

  if (!phone) {
    // Pull two panels out beside the log.
    await page.setViewport(WIDE);
    await click(page, 'Events');
    for (const tour of ['tab-players', 'tab-momentum']) {
      await page.evaluate(t => document.querySelector(`[data-tour="${t}"] button`)?.click(), tour);
      await wait(600);
    }
    await clickTitle(page, 'Scroll to event nearest current time');
    await wait(1500);
    await shoot(page, 'watch-multiview');
  }
  await page.close();
}

await mkdir(OUT, { recursive: true });
await mkdir(path.dirname(FACTS), { recursive: true });
try {
  const wants = prefix => !only || [...only].some(n => n.startsWith(prefix));
  for (const suffix of ['', '-phone']) {
    console.log(suffix ? 'Phone' : 'Desktop');
    if (wants('stats')) await captureStats(suffix ? PHONE : TABLES, suffix);
    if (wants('stats-profile')) await captureProfile(suffix ? PHONE : TABLES, suffix);
    if (wants('watch')) await captureWatch(suffix ? PHONE : WATCH, suffix);
  }
} finally {
  await browser.close();
}
