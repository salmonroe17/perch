const $ = (id) => document.getElementById(id);
const HINT = `New windows open here. ${navigator.platform.startsWith('Win') ? 'Ctrl+Shift' : 'Shift+Cmd'}+H goes home.`;
const ACTIONS = [['home', 'Home', 'house'], ['pin', 'Float above everything', 'push-pin-fill'], ['mute', 'Mute other apps', 'headphones'],
  ['ads', 'Ad blocker', 'shield-check'], ['popups', 'Pop-up blocker', 'prohibit'], ['chat', 'Hide chat', 'chat-circle'],
  ['history', 'History', 'clock-counter-clockwise'], ['incognito', 'Incognito', 'detective']];
$('actions').replaceChildren(...ACTIONS.map(([id, name, icon]) => {
  const row = $('action').content.cloneNode(true).firstElementChild;
  row.querySelector('input').value = id;
  row.querySelector('use').setAttribute('href', '#' + icon);
  row.querySelector('span').textContent = name;
  return row;
}));
let saved = { home: '', start: 'last', theme: 'site' };
let maxPinned = 3;
let themes = [];
let drawn = false;
const note = (text, bad) => { $('note').textContent = text; $('note').classList.toggle('bad', !!bad); };
note(HINT);
perch.onDraw((d) => {
  const untouched = !drawn || !changed();
  const wanted = untouched ? null : current().pinnedMarks;
  maxPinned = d.maxPinned;
  saved = { home: d.home, start: d.start, theme: d.theme, unpinned: d.unpinned, groupActions: d.groupActions, groupMarks: d.groupMarks, windowButtons: d.windowButtons,
    pinnedMarks: d.marks.filter((m) => m.pinned).map((m) => m.url) };
  drawMarks(d.marks, wanted || saved.pinnedMarks);
  if (!drawn) drawThemes(d.themes);
  drawn = true;
  if (untouched) fill(); // keep edits that haven't been applied yet
  update();
  $('extensions').replaceChildren(...d.extensions.map((x) => {
    const row = $('extension').content.cloneNode(true).firstElementChild;
    if (x.icon) row.querySelector('svg').replaceWith(Object.assign(new Image(), { src: x.icon, alt: '' }));
    row.querySelector('span').textContent = row.title = x.title;
    const [options, remove] = row.querySelectorAll('button');
    options.style.display = x.options ? '' : 'none';
    options.setAttribute('aria-label', `Options for ${x.title}`);
    options.onclick = () => perch.openOptions(x.id);
    remove.setAttribute('aria-label', `Remove ${x.title}`);
    remove.onclick = () => perch.removeExtension(x.id);
    return row;
  }));
});
function drawMarks(marks, pinned) {
  $('none').hidden = marks.length > 0;
  $('marks').replaceChildren(...marks.map((m, i) => {
    const row = $('row').content.cloneNode(true).firstElementChild;
    if (m.icon) row.querySelector('svg').replaceWith(Object.assign(new Image(), { src: m.icon, alt: '' }));
    row.querySelector('span').textContent = row.title = m.title;
    const pin = row.querySelector('input');
    pin.value = m.url;
    pin.checked = pinned.includes(m.url);
    pin.setAttribute('aria-label', `Show ${m.title} on the toolbar`);
    const button = row.querySelector('button');
    button.title = 'Remove';
    button.setAttribute('aria-label', 'Remove ' + m.title);
    button.onclick = () => perch.remove(i);
    return row;
  }));
  $('marks-hint').hidden = !marks.length;
  $('marks-hint').textContent = `Check up to ${maxPinned} to keep on the toolbar. The rest go in its dropdown.`;
  $('group-marks').parentElement.hidden = !marks.length;
}
function drawThemes(list) {
  themes = [{ id: 'site', name: 'Match the site', css: 'linear-gradient(135deg, #f1f1ee 50%, #26272b 50%)' }, ...list];
  $('themes').replaceChildren(...themes.map((t) => {
    const label = document.createElement('label');
    label.style.background = t.css;
    label.title = t.name;
    const radio = Object.assign(document.createElement('input'), { type: 'radio', name: 'theme', value: t.id });
    radio.setAttribute('aria-label', t.name);
    label.append(radio);
    return label;
  }));
}
const picked = (name) => document.querySelector(`[name=${name}]:checked`)?.value;
const boxes = (list, on) => [...document.querySelectorAll(`#${list} input`)].filter((b) => b.checked === on).map((b) => b.value);
const current = () => ({ home: $('home').value, start: picked('start'), theme: picked('theme'), unpinned: boxes('actions', false),
  groupActions: $('group-actions').checked, groupMarks: $('group-marks').checked, windowButtons: $('window-buttons').checked, pinnedMarks: boxes('marks', true) });
const changed = () => Object.entries(current()).some(([k, v]) => String(v) !== String(saved[k]));
function fill() {
  $('home').value = saved.home;
  document.querySelector(`[name=start][value=${saved.start}]`).checked = true;
  document.querySelector(`[name=theme][value=${saved.theme}]`).checked = true;
  for (const b of document.querySelectorAll('#actions input')) b.checked = !saved.unpinned.includes(b.value);
  for (const b of document.querySelectorAll('#marks input')) b.checked = saved.pinnedMarks.includes(b.value);
  $('group-actions').checked = saved.groupActions;
  $('group-marks').checked = saved.groupMarks;
  $('window-buttons').checked = saved.windowButtons;
}
function update() {
  for (const list of ['actions', 'marks']) {
    const grouped = $('group-' + list).checked, full = list === 'marks' && boxes(list, true).length >= maxPinned;
    $(list).classList.toggle('off', grouped);
    for (const b of document.querySelectorAll(`#${list} input`)) b.disabled = grouped || (full && !b.checked);
  }
  $('apply').disabled = !changed();
  $('theme-name').textContent = themes.find((t) => t.id === picked('theme'))?.name || '';
}
async function apply() {
  if (!changed()) return;
  const home = await perch.apply(current());
  if (!home) {
    $('home').focus();
    return note('That isn\u2019t a web address. Try something like nba.com', true);
  }
  saved = { ...current(), home };
  fill();
  update();
  note(HINT);
  $('done').textContent = 'Applied';
}
document.oninput = () => { note(HINT); $('done').textContent = ''; update(); };
$('apply').onclick = apply;
$('home').onkeydown = (e) => { if (e.key === 'Enter') apply(); };
$('store').onclick = () => perch.openStore();
