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
const sections = new Map(); // league -> its part of the sidebar, kept so that nothing flickers
function sectionFor({ id, name }) {
  const el = $('scores').content.cloneNode(true).firstElementChild;
  const [toggle, refresh] = el.querySelectorAll('button');
  toggle.append(name + (name === 'NBA' ? ' scores' : ''));
  toggle.setAttribute('aria-controls', (el.querySelector('.scores-body').id = 'scores-' + id));
  label(refresh, 'Refresh');
  refresh.setAttribute('aria-label', `Refresh ${name} scores`);
  toggle.onclick = () => perch.send('scores-open', id);
  refresh.onclick = () => perch.send('scores-refresh', id);
  el.dataset.league = id;
  return el;
}
function drawSidebar(d) {
  const panel = $('sidebar-panel');
  panel.hidden = !d.sidebar;
  panel.className = d.sidebarSide;
  panel.style.top = d.sidebarSide === 'bottom' ? '' : `${d.strip + (d.open ? d.bar : 0)}px`;
  if (!d.sidebar) return;
  $('no-sports').hidden = d.scores.length > 0;
  for (const s of d.scores) if (!sections.has(s.id)) sections.set(s.id, sectionFor(s));
  const wanted = d.scores.map((s) => sections.get(s.id));
  if ([...panel.querySelectorAll('section')].some((el, i) => el !== wanted[i]) || panel.querySelectorAll('section').length !== wanted.length) {
    for (const el of panel.querySelectorAll('section')) el.remove();
    panel.append(...wanted);
  }
  for (const s of d.scores) {
    const el = sections.get(s.id), shut = d.scoresShut.includes(s.id), note = el.querySelector('.scores-note'), [toggle, refresh] = el.querySelectorAll('button');
    toggle.setAttribute('aria-expanded', !shut);
    el.querySelector('.scores-body').hidden = refresh.hidden = shut;
    refresh.classList.toggle('busy', s.busy);
    note.textContent = s.failed ? 'The scores didn\u2019t load.' : !s.games ? 'Loading\u2026' : s.games.length ? '' : 'No games today.';
    note.hidden = !note.textContent;
    const now = JSON.stringify([s.games, d.dark]);
    if (now === el.drawn) continue;
    el.drawn = now;
    el.querySelector('.games').replaceChildren(...(s.games || []).map((g) => gameRow(g, d.dark)));
  }
}
