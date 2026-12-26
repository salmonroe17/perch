// Today's games, from ESPN's free scoreboard. No key and no account.
const { net } = require('electron');
const SCORES = process.env.PERCH_SCORES || 'https://site.api.espn.com/apis/site/v2/sports/';
const LOGOS = 'https://a.espncdn.com';
// Each league, in the sidebar's order. `periods` is how many a game has before
// overtime and what one is called; without it ESPN's own wording is used.
const LEAGUES = [
  ['nba', 'NBA', 'basketball/nba', [4, 'Q']], ['wnba', 'WNBA', 'basketball/wnba', [4, 'Q']],
  ['ncaam', 'College basketball (M)', 'basketball/mens-college-basketball', [2, 'H']], ['ncaaw', 'College basketball (W)', 'basketball/womens-college-basketball', [4, 'Q']],
  ['nfl', 'NFL', 'football/nfl', [4, 'Q']], ['ncaaf', 'College football', 'football/college-football', [4, 'Q']],
  ['mlb', 'MLB', 'baseball/mlb'], ['nhl', 'NHL', 'hockey/nhl', [3, 'P']],
  ['epl', 'Premier League', 'soccer/eng.1'], ['ucl', 'Champions League', 'soccer/uefa.champions'], ['laliga', 'La Liga', 'soccer/esp.1'],
  ['seriea', 'Serie A', 'soccer/ita.1'], ['bundesliga', 'Bundesliga', 'soccer/ger.1'], ['mls', 'MLS', 'soccer/usa.1'], ['ligamx', 'Liga MX', 'soccer/mex.1'],
].map(([id, name, path, periods]) => ({ id, name, path, periods }));
// ESPN shortens a few NBA teams its own way; these are the usual three letters.
const CODES = { GS: 'GSW', NO: 'NOP', NY: 'NYK', SA: 'SAS', UTAH: 'UTA', WSH: 'WAS' };

const logos = new Map(); // address -> picture, kept until Perch quits
async function logo(url) {
  if (!logos.has(url)) {
    logos.set(url, net.fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(8000) }).then(async (res) => {
      const type = res.headers.get('content-type') || '';
      if (!res.ok || !type.startsWith('image/')) throw new Error('no logo');
      return `data:${type.split(';')[0]};base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}`;
    }).catch(() => { logos.delete(url); return null; }));
  }
  return logos.get(url);
}

function when({ type, period, displayClock }, league) {
  const { state, name, shortDetail } = type;
  const [regular, letter] = league.periods || [];
  if (state !== 'in' || !regular || /HALFTIME|END_PERIOD|DELAY|SHOOTOUT/.test(name)) return shortDetail;
  const extra = period - regular;
  return `${extra <= 0 ? letter + period : extra === 1 ? 'OT' : extra + 'OT'} ${displayClock}`;
}
// ESPN draws most logos twice, the second for dark backgrounds.
async function pictures(url) {
  const at = /^https:\/\/a\.espncdn\.com(\/i\/teamlogos\/\w+\/)500(\/scoreboard)?(\/[\w.-]+\.png)$/.exec(url || '');
  if (!at) return [null, null];
  const sized = (folder) => logo(`${LOGOS}/combiner/i?w=64&h=64&img=${at[1]}${folder}${at[3]}`);
  const [dark, light] = await Promise.all([sized(at[2] ? '500/scoreboard' : '500-dark'), sized('500')]);
  return [dark || light, light];
}
async function team(side, started, league) {
  const id = String(side?.team?.abbreviation || '').toUpperCase();
  const [onDark, onLight] = await pictures(side?.team?.logo);
  return { code: (league.id === 'nba' && CODES[id]) || id, name: String(side?.team?.displayName || id), score: started ? String(side?.score ?? '') : '', onDark, onLight };
}
async function game(e, league) {
  const c = e.competitions[0], state = e.status.type.state;
  const [away, home] = ['away', 'home'].map((h) => c.competitors.find((t) => t.homeAway === h));
  const started = state !== 'pre' && !/POSTPONED|CANCEL/.test(e.status.type.name);
  return { state, start: Date.parse(e.date), when: when(e.status, league), teams: await Promise.all([team(away, started, league), team(home, started, league)]) };
}
// ESPN lists a whole week for some leagues, and the nearest games out of season.
function today(e) {
  const start = Date.parse(e.date), midnight = new Date().setHours(24, 0, 0, 0);
  return e.status.type.state === 'in' || (start > Date.now() - 18 * 3600000 && start < midnight);
}

const all = new Map(LEAGUES.map((league) => [league.id, { league, at: 0, games: null, failed: false, busy: false }])); // `at` is when it was last asked for
async function load(id, changed) {
  const now = all.get(id);
  if (!now || now.busy) return;
  now.busy = true;
  now.at = Date.now();
  changed();
  try {
    const res = await net.fetch(`${SCORES}${now.league.path}/scoreboard`, { credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error('ESPN answered ' + res.status);
    now.games = await Promise.all(((await res.json()).events || []).filter(today).map((e) => game(e, now.league)));
    now.failed = false;
  } catch (e) {
    console.error('Scores:', now.league.name, e.message);
    now.failed = true;
  }
  now.busy = false;
  changed();
}
// Often during games, seldom otherwise.
const due = (id) => {
  const now = all.get(id);
  const live = now.failed || now.games?.some((g) => g.state === 'in' || (g.state === 'pre' && g.start <= Date.now()));
  return Date.now() - now.at >= (live ? 20000 : 300000) - 500;
};
const list = (ids) => ids.map((id) => all.get(id)).map(({ league, games, failed, busy }) => ({ id: league.id, name: league.name, games, failed, busy }));
const known = (ids) => LEAGUES.map((l) => l.id).filter((id) => ids.includes(id));
module.exports = { LEAGUES, list, known, load, due };
