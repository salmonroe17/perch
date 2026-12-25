// Finds an NBA game named in a link, a title or a heading: "Miami Heat vs Boston
// Celtics" or "/miami-heat-v-boston-celtics-401909098" gives "MIA vs BOS".
const TEAMS = `ATL atlanta hawks|BOS boston celtics|BKN brooklyn nets|CHA charlotte hornets|CHI chicago bulls|CLE cleveland cavaliers,cavs
DAL dallas mavericks,mavs|DEN denver nuggets|DET detroit pistons|GSW golden_state warriors|HOU houston rockets|IND indiana pacers|LAC los_angeles,la clippers
LAL los_angeles,la lakers|MEM memphis grizzlies|MIA miami heat|MIL milwaukee bucks|MIN minnesota timberwolves,wolves|NOP new_orleans pelicans|NYK new_york knicks
OKC oklahoma_city thunder|ORL orlando magic|PHI philadelphia 76ers,sixers|PHX phoenix suns|POR portland trail_blazers,blazers|SAC sacramento kings|SAS san_antonio spurs
TOR toronto raptors|UTA utah jazz|WAS washington wizards`.split(/[|\n]/).map((t) => {
  const [code, cities, names] = t.split(' ').map((x) => x.replace(/_/g, ' '));
  return { code, cities: cities.split(','), names: names.split(',') };
});
const full = new Map(), short = new Map(); // words -> code
for (const { code, cities, names } of TEAMS) {
  for (const n of names) {
    full.set(n, code);
    for (const c of cities) full.set(`${c} ${n}`, code);
  }
  short.set(code.toLowerCase(), code);
  // A city alone is only used where the page says NBA; Los Angeles has two teams.
  for (const c of cities) if (!/^(los angeles|la)$/.test(c)) short.set(c, code);
}
const any = (map) => [...map.keys()].sort((a, b) => b.length - a.length).join('|');
const NAMED = new RegExp(`\\b(${any(full)}) (?:(?:vs?|versus|at) )?(${any(full)})\\b`);
const SHORT = new RegExp(`\\b(${any(full)}|${any(short)}) (?:vs?|versus) (${any(full)}|${any(short)})\\b`);

function gameIn(text) {
  const words = String(text || '').toLowerCase().replace(/@/g, ' at ').replace(/[^a-z0-9]+/g, ' ');
  const found = NAMED.exec(words) || (/\bnba\b/.test(words) && SHORT.exec(words));
  if (!found) return null;
  const [a, b] = [found[1], found[2]].map((w) => full.get(w) || short.get(w));
  return a === b ? null : `${a} vs ${b}`;
}
module.exports = { gameIn };
