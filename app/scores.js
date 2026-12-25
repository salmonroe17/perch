// Today's NBA games, from ESPN's free scoreboard. No key and no account.
const { net } = require('electron');
const URL_ = process.env.PERCH_SCORES || 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard';
const LOGO = 'https://a.espncdn.com/combiner/i?w=64&h=64&img=/i/teamlogos/nba/500';
// ESPN shortens a few teams its own way; these are the usual three letters.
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

function when(status) {
  const { state, name, shortDetail } = status.type;
  if (state !== 'in' || /HALFTIME|END_PERIOD|DELAY/.test(name)) return shortDetail;
  const quarter = status.period <= 4 ? 'Q' + status.period : status.period === 5 ? 'OT' : `${status.period - 4}OT`;
  return `${quarter} ${status.displayClock}`;
}
async function team(side, started) {
  const id = String(side?.team?.abbreviation || '').toUpperCase(), file = `/${encodeURIComponent(id.toLowerCase())}.png`;
  const [onDark, onLight] = process.env.PERCH_SCORES ? [null, null] : await Promise.all([logo(`${LOGO}/scoreboard${file}`), logo(LOGO + file)]);
  return { code: CODES[id] || id, name: String(side?.team?.displayName || id), score: started ? String(side?.score ?? '') : '', onDark, onLight };
}
async function game(e) {
  const c = e.competitions[0], state = e.status.type.state;
  const [away, home] = ['away', 'home'].map((h) => c.competitors.find((t) => t.homeAway === h));
  const started = state !== 'pre' && !/POSTPONED|CANCEL/.test(e.status.type.name);
  return { state, start: Date.parse(e.date), when: when(e.status), teams: await Promise.all([team(away, started), team(home, started)]) };
}

const now = { games: null, failed: false, busy: false };
let at = 0; // when they were last asked for
async function load(changed) {
  if (now.busy) return;
  now.busy = true;
  at = Date.now();
  changed();
  try {
    const res = await net.fetch(URL_, { credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error('ESPN answered ' + res.status);
    now.games = await Promise.all(((await res.json()).events || []).map(game));
    now.failed = false;
  } catch (e) {
    console.error('Scores:', e.message);
    now.failed = true;
  }
  now.busy = false;
  changed();
}
// Often during games, seldom otherwise.
const due = () => {
  const live = now.failed || now.games?.some((g) => g.state === 'in' || (g.state === 'pre' && g.start <= Date.now()));
  return Date.now() - at >= (live ? 20000 : 300000) - 500;
};
module.exports = { now, load, due };
