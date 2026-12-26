const $ = (id) => document.getElementById(id);
const HINT = `New windows open here. ${navigator.platform.startsWith('Win') ? 'Ctrl+Shift' : 'Shift+Cmd'}+H goes home.`;
// What the toolbar can hold, in its order. The ones marked true can also go in its dropdown.
const ITEMS = [['messenger', 'Messenger', 'messenger-logo'], ['youtube', 'YouTube', 'youtube-logo'], ['back', 'Back', 'arrow-left'], ['forward', 'Forward', 'arrow-right'], ['reload', 'Refresh', 'arrow-clockwise', true],
  ['home', 'Home', 'house', true], ['url', 'Address', 'globe'], ['pin', 'Float on top', 'push-pin-fill', true], ['sidebar', 'Sidebar', 'sidebar-simple', true], ['mute', 'Mute other apps', 'headphones', true],
  ['ads', 'Ad blocker', 'shield-check', true], ['popups', 'Pop-up blocker', 'prohibit', true], ['chat', 'Hide chat', 'chat-circle', true],
  ['history', 'History', 'clock-counter-clockwise', true], ['incognito', 'Incognito', 'detective', true],
  ['bookmarks', 'Bookmarks', 'bookmarks-simple'], ['add', 'Add bookmark', 'plus'], ['update', 'New version', 'download-simple'], ['settings', 'Settings', 'gear-six']];
const PLACES = [['bar', 'Toolbar'], ['menu', 'Dropdown'], ['off', 'Hidden']];
let items = ITEMS; // with the extensions, once they are known
function drawItems(extensions) {
  const next = extensions.map((x) => ['ext:' + x.id, x.title, 'puzzle-piece', true, x.icon]);
  const at = ITEMS.findIndex(([id]) => id === 'bookmarks');
  const all = [...ITEMS.slice(0, at), ...next, ...ITEMS.slice(at)];
  if (String(all) === String(items) && $('actions').children.length) return;
  const picks = Object.fromEntries(items.map(([id]) => [id, picked('place-' + id)]));
  items = all;
  $('actions').replaceChildren(...items.map(itemRow));
  for (const [id] of items) place(id, picks[id] || placeOf(id));
}
const placeOf = (id) => (saved.hidden.includes(id) ? 'off' : saved.unpinned.includes(id) ? 'menu' : 'bar');
const place = (id, where) => { document.querySelector(`[name="place-${id}"][value=${where}]`).checked = true; };
function itemRow([id, name, icon, menu, image]) {
  const row = $('action').content.cloneNode(true).firstElementChild;
  row.setAttribute('aria-label', name);
  if (image) row.querySelector('svg').replaceWith(Object.assign(new Image(), { src: image, alt: '' }));
  else row.querySelector('use').setAttribute('href', '#' + icon);
  row.querySelector('span').textContent = row.title = name;
  row.querySelector('.places').append(...PLACES.filter(([place]) => menu || place !== 'menu').map(([place, text]) => {
    const label = document.createElement('label');
    label.append(Object.assign(document.createElement('input'), { type: 'radio', name: 'place-' + id, value: place }), text);
    return label;
  }));
  return row;
}
const placed = (place) => items.map(([id]) => id).filter((id) => picked('place-' + id) === place);

const tabs = [...document.querySelectorAll('[role=tab]')];
function openTab(tab, focus) {
  for (const t of tabs) {
    t.setAttribute('aria-selected', t === tab);
    t.tabIndex = t === tab ? 0 : -1;
    $(t.getAttribute('aria-controls')).hidden = t !== tab;
  }
  if (focus) tab.focus();
}
for (const [i, tab] of tabs.entries()) {
  tab.onclick = () => openTab(tab);
  tab.onkeydown = (e) => {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (by) openTab(tabs[(i + by + tabs.length) % tabs.length], true);
  };
}
openTab(tabs[0]);
let saved = { home: '', start: 'last', theme: 'site', icon: 'black' };
let maxPinned = 3;
let themes = [], icons = [];
let drawn = false;
const note = (text, bad) => { $('note').textContent = text; $('note').classList.toggle('bad', !!bad); };
note(HINT);
perch.onDraw((d) => {
  const untouched = !drawn || !changed();
  const wanted = untouched ? null : current().pinnedMarks;
  maxPinned = d.maxPinned;
  known = d;
  wide = d.width;
  saved = { home: d.home, start: d.start, theme: d.theme, icon: d.icon, unpinned: d.unpinned, hidden: d.hidden, groupActions: d.groupActions, groupMarks: d.groupMarks, windowButtons: d.windowButtons, twoRows: d.twoRows,
    pinnedMarks: d.marks.filter((m) => m.pinned).map((m) => m.url) };
  drawItems(d.extensions);
  saved.hidden = items.map(([id]) => id).filter((id) => d.hidden.includes(id));
  saved.unpinned = items.map(([id]) => id).filter((id) => d.unpinned.includes(id) && !d.hidden.includes(id));
  drawMarks(d.marks, wanted || saved.pinnedMarks);
  if (!drawn) { drawThemes(d.themes); drawIcons(d.icons); }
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
function drawIcons(list) {
  icons = list;
  $('icons').replaceChildren(...icons.map((i) => {
    const label = document.createElement('label');
    label.title = i.name;
    const radio = Object.assign(document.createElement('input'), { type: 'radio', name: 'icon', value: i.id });
    radio.setAttribute('aria-label', i.name);
    label.append(Object.assign(new Image(), { src: i.image, alt: '' }), radio);
    return label;
  }));
}
const picked = (name) => document.querySelector(`[name="${name}"]:checked`)?.value;
const boxes = (list, on) => [...document.querySelectorAll(`#${list} input`)].filter((b) => b.checked === on).map((b) => b.value);
const current = () => ({ home: $('home').value, start: picked('start'), theme: picked('theme'), icon: picked('icon'), unpinned: placed('menu'), hidden: placed('off'),
  groupActions: $('group-actions').checked, groupMarks: $('group-marks').checked, windowButtons: $('window-buttons').checked, twoRows: $('two-rows').checked, pinnedMarks: boxes('marks', true) });
const changed = () => Object.entries(current()).some(([k, v]) => String(v) !== String(saved[k]));
function fill() {
  $('home').value = saved.home;
  document.querySelector(`[name=start][value=${saved.start}]`).checked = true;
  document.querySelector(`[name=theme][value=${saved.theme}]`).checked = true;
  document.querySelector(`[name=icon][value=${saved.icon}]`).checked = true;
  for (const [id] of items) place(id, placeOf(id));
  for (const b of document.querySelectorAll('#marks input')) b.checked = saved.pinnedMarks.includes(b.value);
  $('group-actions').checked = saved.groupActions;
  $('group-marks').checked = saved.groupMarks;
  $('window-buttons').checked = saved.windowButtons;
  $('two-rows').checked = saved.twoRows;
}
function update() {
  const grouped = $('group-marks').checked, full = boxes('marks', true).length >= maxPinned;
  $('marks').classList.toggle('off', grouped);
  for (const b of document.querySelectorAll('#marks input')) b.disabled = grouped || (full && !b.checked);
  $('apply').disabled = !changed();
  $('theme-name').textContent = themes.find((t) => t.id === picked('theme'))?.name || '';
  drawPreview();
  $('icon-name').textContent = 'App icon: ' + (icons.find((i) => i.id === picked('icon'))?.name || '');
}
// Drawn from what is picked now, applied or not.
let known = null, wide = 700; // the last window's width
const has = (tag, className, ...inside) => { const el = Object.assign(document.createElement(tag), { className }); el.append(...inside); return el; };
function glyph(name, image) {
  if (image) return has('b', '', Object.assign(new Image(), { src: image, alt: '' }));
  const svg = $('action').content.querySelector('svg').cloneNode(true);
  svg.querySelector('use').setAttribute('href', '#' + name);
  return has('b', '', svg);
}
function drawPreview() {
  if (!known) return;
  const now = current(), theme = themes.find((t) => t.id === now.theme), site = now.theme === 'site';
  const d = { ...now, side: 'browser', canAdd: known.canAdd, update: known.update, extensions: known.extensions.map((x) => x.id), marks: known.marks.map((m) => ({ ...m, pinned: now.pinnedMarks.includes(m.url) })) };
  const f = fit(d, wide), on = (yes, ...of) => (yes ? of : []);
  // In a wide window the spare room is left out, or the icons would be too small to read.
  let width = wide;
  while (width > 420 && JSON.stringify(fit(d, width - 20)) === JSON.stringify(f)) width -= 20;
  const button = (id) => glyph(ITEMS.find((i) => i[0] === id)[2]);
  const acts = (first) => f.acts.filter((id) => id !== 'sidebar' && FIRST_ROW.includes(id) === first).map(button);
  const start = [...on(f.sides.length, has('div', 'sides', glyph('globe'), ...f.sides.map(button))), ...['back', 'forward'].filter((id) => f.places[id]).map(button),
    ...acts(true), has('div', f.places.url ? 'url' : 'gap')];
  const rest = [...acts(false), ...['sidebar'].filter((id) => f.acts.includes(id)).map(button), /* last of them, as in strip.html */ ...extensionsAt(d, 'bar').map((id) => glyph('puzzle-piece', known.extensions.find((x) => x.id === id).icon)), ...on(f.more, glyph('dots-three')),
    ...on(f.line, has('div', 'line')), ...f.marks.map((i) => glyph('globe', d.marks[i].icon)), ...on(f.moreMarks, glyph('bookmarks-simple')), ...on(f.add, glyph('plus')),
    ...on(now.twoRows, has('div', 'gap')), ...['update', 'settings'].filter((id) => f.places[id]).map(button)];
  const top = has('div', now.windowButtons ? 'top tall' : 'top', ...on(now.windowButtons, ...['#ff5f57', '#febc2e', '#28c840'].map((c) => { const i = has('i', ''); i.style.background = c; return i; })));
  const sample = $('sample');
  sample.replaceChildren(top, ...(now.twoRows ? [has('div', '', ...start), has('div', '', ...rest)] : [has('div', '', ...start, ...rest)]));
  sample.style.cssText = `width: ${width}px; zoom: ${Math.min(1, $('preview').clientWidth / width)}`;
  $('preview').style.background = site ? known.site.color : theme.css;
  $('preview').style.color = (site ? known.site.dark : theme.dark) ? '#f2f2f4' : '#1c1c1e';
}
addEventListener('resize', drawPreview);
perch.onWidth((w) => { wide = w; drawPreview(); });
async function apply() {
  if (!changed()) return;
  const home = await perch.apply(current());
  if (!home) {
    openTab(tabs[0]);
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
