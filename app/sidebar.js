// The sidebar, drawn in the toolbar's own page so that it costs no extra process.
function team(t, dark) {
  const row = document.createElement('div');
  row.className = 'team';
  row.title = t.name;
  const src = dark ? t.onDark : t.onLight;
  const logo = src ? Object.assign(new Image(), { src, alt: '' }) : document.createElement('i');
  const code = Object.assign(document.createElement('b'), { textContent: t.code });
  row.append(logo, code, Object.assign(document.createElement('span'), { textContent: t.score }));
  return row;
}
function gameRow(g, dark) {
  const li = document.createElement('li');
  const teams = document.createElement('div');
  teams.append(...g.teams.map((t) => team(t, dark)));
  const when = g.state === 'pre' ? new Date(g.start).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : g.when;
  li.append(teams, Object.assign(document.createElement('div'), { className: 'when', textContent: when }));
  return li;
}
let gamesDrawn = '';
function drawSidebar(d) {
  $('sidebar-panel').hidden = !d.sidebar;
  $('sidebar-panel').style.top = `${d.strip + (d.open ? d.bar : 0)}px`;
  if (!d.sidebar) return;
  const { games, failed, busy } = d.scores;
  $('scores-toggle').setAttribute('aria-expanded', d.scoresOpen);
  $('scores-body').hidden = $('scores-refresh').hidden = !d.scoresOpen;
  $('scores-refresh').classList.toggle('busy', busy);
  $('scores-note').textContent = failed ? 'The scores didn\u2019t load.' : !games ? 'Loading\u2026' : games.length ? '' : 'No games today.';
  $('scores-note').hidden = !$('scores-note').textContent;
  const now = JSON.stringify([games, d.dark]);
  if (now === gamesDrawn) return;
  gamesDrawn = now;
  $('games').replaceChildren(...(games || []).map((g) => gameRow(g, d.dark)));
}
$('scores-toggle').onclick = () => perch.send('scores-open');
$('scores-refresh').onclick = () => perch.send('scores-refresh');
