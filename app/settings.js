const $ = (id) => document.getElementById(id);
const HINT = `New windows open here. ${navigator.platform.startsWith('Win') ? 'Ctrl+Shift' : 'Shift+Cmd'}+H goes home.`;
// What the toolbar can hold, in its order. The ones marked true can also go in its dropdown.
const ITEMS = [['screens', 'Screens', 'grid-four', true], ['back', 'Back', 'arrow-left'], ['forward', 'Forward', 'arrow-right'], ['reload', 'Refresh', 'arrow-clockwise', true],
  ['home', 'Home', 'house', true], ['url', 'Browser\u2019s address', 'globe'], ['pin', 'Float on top', 'push-pin-fill', true], ['sidebar', 'Sidebar', 'sidebar-simple', true], ['mute', 'Mute other apps', 'headphones', true],
  ['ads', 'Ad blocker', 'shield-check', true], ['popups', 'Pop-up blocker', 'prohibit', true], ['stay', 'Page lock', 'lock-simple-open', true], ['overlay', 'Clear overlays', 'broom', true], ['chat', 'Hide chat', 'chat-circle', true],
  ['history', 'History', 'clock-counter-clockwise', true], ['incognito', 'Incognito', 'detective', true],
  ['bookmarks', 'Bookmarks', 'bookmarks-simple'], ['add', 'Add bookmark', 'plus'], ['update', 'New version', 'download-simple'], ['settings', 'Settings', 'gear-six'], ['ping', 'Internet speed (ping)', 'wifi-high'], ['memory', 'Memory used', 'memory']];
const PLACES = [['bar', 'Toolbar'], ['menu', 'Dropdown'], ['off', 'Hidden']];
let items = ITEMS; // with the extensions, once they are known
function drawItems(extensions) {
  const next = extensions.map((x) => ['ext:' + x.id, x.title, 'puzzle-piece', true, x.icon]);
  const own = ITEMS.filter(([id]) => id !== 'mute' || known.canMute);
  const at = own.findIndex(([id]) => id === 'bookmarks');
  const all = [...own.slice(0, at), ...next, ...own.slice(at)];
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
  const fresh = d.marks.filter((m) => m.pinned && !known?.marks.some((k) => k.url === m.url)).map((m) => m.url); // just added
  const wanted = untouched ? null : [...current().pinnedMarks, ...fresh].slice(0, d.maxPinned);
  maxPinned = d.maxPinned;
  known = d;
  wide = d.width;
  saved = { home: d.home, start: d.start, theme: d.theme, icon: d.icon, unpinned: d.unpinned, hidden: d.hidden, groupActions: d.groupActions, groupMarks: d.groupMarks, windowButtons: d.windowButtons, twoRows: d.twoRows, videoInWindow: d.videoInWindow, blockTwitchAds: d.blockTwitchAds, updateByHand: d.updateByHand, sites: d.sites, leagues: d.leagues, sidebarSide: d.sidebarSide,
    pinnedMarks: d.marks.filter((m) => m.pinned).map((m) => m.url) };
  drawItems(d.extensions);
  saved.hidden = [...items.map(([id]) => id), ...d.sites.map((s) => s.id)].filter((id) => d.hidden.includes(id));
  saved.unpinned = items.map(([id]) => id).filter((id) => d.unpinned.includes(id) && !d.hidden.includes(id));
  drawMarks(d.marks, wanted || saved.pinnedMarks);
  if (!drawn) { drawThemes(d.themes); drawIcons(d.icons); drawSports(d.allLeagues); }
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
// What the switch holds: `picks` is the list being edited, and `off` what is unchecked.
const SITE_ICONS = ['globe', 'messenger-logo', 'youtube-logo', 'twitch-logo', 'discord-logo', 'whatsapp-logo', 'instagram-logo', 'x-logo', 'reddit-logo', 'tiktok-logo', 'spotify-logo', 'telegram-logo', 'facebook-logo', 'google-logo', 'github-logo',
  'basketball', 'football', 'baseball', 'hockey', 'soccer-ball', 'trophy', 'television', 'play-circle', 'film-slate', 'music-notes', 'radio', 'chat-circle', 'envelope-simple', 'calendar-blank', 'newspaper', 'shopping-cart', 'chart-line-up', 'game-controller', 'star', 'heart', 'fire', 'lightning', 'house'];
let picks = [], off = new Set(), choosing = null; // the site whose icon is being chosen
const edited = () => { $('done').textContent = ''; update(); };
const hasAddress = () => picked('place-url') !== 'off';
function drawSites() {
  $('sites').replaceChildren(...picks.flatMap((s, i) => {
    const row = $('site').content.cloneNode(true).firstElementChild;
    const [show, bar] = row.querySelectorAll('input'), [change, up, remove] = row.querySelectorAll('button');
    show.checked = !off.has(s.id);
    show.disabled = s.id === 'browser';
    show.setAttribute('aria-label', `Show ${s.name}`);
    show.oninput = () => { if (show.checked) off.delete(s.id); else off.add(s.id); };
    // The browser's is also among the toolbar's buttons.
    bar.checked = s.id === 'browser' ? hasAddress() : !!s.address;
    bar.setAttribute('aria-label', `Show the address of ${s.name}`);
    bar.oninput = () => { if (s.id === 'browser') place('url', bar.checked ? 'bar' : 'off'); else if (bar.checked) s.address = true; else delete s.address; };
    change.querySelector('use').setAttribute('href', '#' + s.icon);
    change.title = 'Change icon';
    change.setAttribute('aria-label', `Change the icon of ${s.name}`);
    change.setAttribute('aria-expanded', choosing === s.id);
    change.onclick = () => { choosing = choosing === s.id ? null : s.id; drawSites(); $('sites').children[i].querySelector('.change').focus(); };
    if (s.url) {
      const name = Object.assign(document.createElement('input'), { type: 'text', value: s.name, maxLength: 40, title: s.url });
      name.setAttribute('aria-label', `Name of ${s.url}`);
      name.oninput = () => { s.name = name.value; };
      change.after(name);
    } else change.after(Object.assign(document.createElement('span'), { textContent: s.name }));
    up.disabled = i < 2; // the browser stays first
    up.style.visibility = i ? '' : 'hidden';
    up.onclick = () => { picks.splice(i - 1, 0, ...picks.splice(i, 1)); drawSites(); edited(); $('sites').querySelectorAll('.up')[i - 1].focus(); };
    remove.style.visibility = s.url ? '' : 'hidden';
    remove.setAttribute('aria-label', `Remove ${s.name}`);
    remove.onclick = () => { picks.splice(i, 1); off.delete(s.id); drawSites(); edited(); };
    return choosing === s.id ? [row, picker(s)] : [row];
  }));
}
function picker(s) {
  const li = Object.assign(document.createElement('li'), { id: 'picker' });
  li.append(...SITE_ICONS.map((name) => {
    const b = document.createElement('button'), svg = $('action').content.querySelector('svg').cloneNode(true);
    svg.querySelector('use').setAttribute('href', '#' + name);
    b.append(svg);
    b.title = name.replace(/-(logo|simple|blank)$/, '').replaceAll('-', ' ');
    b.setAttribute('aria-label', b.title);
    b.setAttribute('aria-pressed', s.icon === name);
    b.onclick = () => { s.icon = name; choosing = null; drawSites(); edited(); };
    return b;
  }));
  return li;
}
$('add-site').onsubmit = async (e) => {
  e.preventDefault();
  const say = (text) => { $('site-note').textContent = text; };
  if (!$('site-url').value.trim()) return;
  if (picks.length >= known.maxSites) return say(`The switch holds up to ${known.maxSites}. Remove one first.`);
  const found = await perch.readSite($('site-url').value);
  if (!found) return say('That isn\u2019t a web address. Try something like reddit.com');
  const { url, name } = found, logo = name.toLowerCase() + '-logo';
  const id = 'site-' + Math.random().toString(36).slice(2, 10);
  picks.push({ id, name, icon: SITE_ICONS.includes(logo) ? logo : 'globe', url });
  $('site-url').value = '';
  say('');
  choosing = id; // its icon is the next thing to pick
  drawSites();
  edited();
};
$('add-mark').onsubmit = async (e) => {
  e.preventDefault();
  if (!$('mark-url').value.trim()) return;
  const why = await perch.addMark($('mark-url').value);
  $('mark-note').textContent = { address: 'That isn\u2019t a web address. Try something like nba.com', have: 'That\u2019s already a bookmark.', full: 'There\u2019s no room for more. Remove one first.' }[why] || '';
  if (!why) $('mark-url').value = '';
};
function drawSports(leagues) {
  $('sports').replaceChildren(...leagues.map((l) => {
    const label = document.createElement('label');
    label.append(Object.assign(document.createElement('input'), { type: 'checkbox', value: l.id }), l.name);
    return label;
  }));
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
const current = () => ({ home: $('home').value, start: picked('start'), theme: picked('theme'), icon: picked('icon'), unpinned: placed('menu'), hidden: [...placed('off'), ...picks.filter((s) => off.has(s.id)).map((s) => s.id)],
  groupActions: $('group-actions').checked, groupMarks: $('group-marks').checked, windowButtons: $('window-buttons').checked, twoRows: $('two-rows').checked, videoInWindow: $('video-in-window').checked, blockTwitchAds: $('twitch-ads').checked, updateByHand: picked('updates') === 'hand', pinnedMarks: boxes('marks', true),
  sites: picks, leagues: boxes('sports', true), sidebarSide: picked('sidebar-side') });
const changed = () => Object.entries(current()).some(([k, v]) => JSON.stringify(v) !== JSON.stringify(saved[k]));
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
  $('video-in-window').checked = saved.videoInWindow;
  $('twitch-ads').checked = saved.blockTwitchAds;
  document.querySelector(`[name=updates][value=${saved.updateByHand ? 'hand' : 'auto'}]`).checked = true;
  document.querySelector(`[name=sidebar-side][value=${saved.sidebarSide}]`).checked = true;
  for (const b of document.querySelectorAll('#sports input')) b.checked = saved.leagues.includes(b.value);
  picks = saved.sites.map((s) => ({ ...s }));
  off = new Set(picks.map((s) => s.id).filter((id) => saved.hidden.includes(id)));
  drawSites();
}
function update() {
  const grouped = $('group-marks').checked, full = boxes('marks', true).length >= maxPinned;
  $('marks').classList.toggle('off', grouped);
  for (const b of document.querySelectorAll('#marks input')) b.disabled = grouped || (full && !b.checked);
  if (picks.length) $('sites').querySelector('.has-address input').checked = hasAddress();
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
  const d = { ...now, side: 'browser', screens: known.screens, canAdd: known.canAdd, canMute: known.canMute, update: known.update, extensions: known.extensions.map((x) => x.id), marks: known.marks.map((m) => ({ ...m, pinned: now.pinnedMarks.includes(m.url) })) };
  const f = fit(d, wide), on = (yes, ...of) => (yes ? of : []);
  // In a wide window the spare room is left out, or the icons would be too small to read.
  let width = wide;
  while (width > 420 && JSON.stringify(fit(d, width - 20)) === JSON.stringify(f)) width -= 20;
  const button = (id) => glyph(ITEMS.find((i) => i[0] === id)?.[2] || now.sites.find((s) => s.id === id).icon);
  const acts = (first) => f.acts.filter((id) => !['sidebar', 'screens'].includes(id) && FIRST_ROW.includes(id) === first).map(button);
  const quads = Array.from({ length: d.screens }, (_, i) => has('b', '', 'Q' + (i + 1)));
  const start = [...on(f.acts.includes('screens'), button('screens')), ...on(d.screens > 1, has('div', 'sides', ...quads, glyph('speaker-high'))), ...on(f.sides.length, has('div', 'sides', button('browser'), ...f.sides.map(button))), ...['back', 'forward'].filter((id) => f.places[id]).map(button),
    ...acts(true), has('div', f.places.url ? 'url' : 'gap')];
  const rest = [...acts(false), ...['sidebar'].filter((id) => f.acts.includes(id)).map(button), /* last of them, as in strip.html */ ...extensionsAt(d, 'bar').map((id) => glyph('puzzle-piece', known.extensions.find((x) => x.id === id).icon)), ...on(f.more, glyph('dots-three')),
    ...on(f.line, has('div', 'line')), ...f.marks.map((i) => glyph('globe', d.marks[i].icon)), ...on(f.moreMarks, glyph('bookmarks-simple')), ...on(f.add, glyph('plus')),
    ...on(now.twoRows, has('div', 'gap')), ...['update', 'settings'].filter((id) => f.places[id]).map(button)];
  const top = has('div', now.windowButtons ? 'top tall' : 'top', ...on(now.windowButtons, ...['#ff5f57', '#febc2e', '#28c840'].map((c) => { const i = has('i', ''); i.style.background = c; return i; })), has('span', '', ...['ping', 'memory'].filter((id) => known[id] && !now.hidden.includes(id)).flatMap((id, i) => [...on(i, ' · '), glyph(ITEMS.find((x) => x[0] === id)[2]).firstChild, known[id]])));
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
