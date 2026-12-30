const $ = (id) => document.getElementById(id);
const icon = (el, name) => el.querySelector('use').setAttribute('href', '#' + name);
const label = (el, text) => { el.dataset.tip = text; el.setAttribute('aria-label', text); };
// The site's own icon, or a globe when it has none.
function markIcon(m) {
  if (m.icon) return Object.assign(new Image(), { src: m.icon, alt: '' });
  const svg = $('home').querySelector('svg').cloneNode(true);
  svg.querySelector('use').setAttribute('href', '#globe');
  return svg;
}
// Taken out of the layout once shut, or it would still act as a drag handle.
let shutting;
function fold(open) {
  const bar = $('bar');
  clearTimeout(shutting);
  if (open) {
    bar.hidden = false;
    bar.offsetWidth; // start the transition from the shut state
  } else shutting = setTimeout(() => { bar.hidden = true; }, 220);
  bar.classList.toggle('shut', !open);
}
const NAMES = { home: 'Home', history: 'History' };
const SCREENS = [['One screen', 'square'], ['Two side by side', 'square-split-horizontal'], ['Two above, one below', 'grid-three'], ['Four screens', 'grid-four']];
const quads = [...$('quads').querySelectorAll('.quad > :first-child')];
const buttonOf = (id) => [...$('extensions').shadowRoot.querySelectorAll('.action')].find((b) => b.id === id);
let drawn = null, open = null, shut = { kind: null, at: 0 };
const extensionsIn = (place) => extensionsAt(drawn, place);
// The library draws every button itself, so the rest are taken out by style. One
// in the dropdown keeps a place, as its pop-up opens beside it.
const extensionStyle = new CSSStyleSheet();
function placeExtensions() {
  const rule = (place, css) => extensionsIn(place).map((id) => `[id="${id}"] { ${css} }`).join('');
  extensionStyle.replaceSync(rule('off', 'display: none !important;') + rule('menu', 'position: absolute !important; right: 12px; visibility: hidden;'));
  const root = $('extensions').shadowRoot;
  if (!root.adoptedStyleSheets.includes(extensionStyle)) root.adoptedStyleSheets = [...root.adoptedStyleSheets, extensionStyle];
  const bar = extensionsIn('bar').length, menu = extensionsIn('menu').length;
  $('extensions').classList.toggle('none', !bar && !menu);
  $('extensions').classList.toggle('tucked', !bar && !!menu);
}
// Everything about the selected screen, under its address.
function screenItems() {
  const button = (id, more) => ({ id, label: NAMES[id] || $(id).dataset.tip, icon: $(id).querySelector('use').getAttribute('href').slice(1), disabled: $(id).disabled, ...more });
  const beside = drawn.side === 'messenger';
  return [...drawn.sites.filter((s) => !drawn.hidden.includes(s.id)).map(({ id, name, icon }, i) => ({ id: 'side:' + id, label: name, sub: drawn.mutedSites.includes(id) ? 'Muted' : i < 9 ? drawn.siteKeys + (i + 1) : '', icon, pressed: drawn.side === id })),
    ...(beside ? [] : [button('back'), button('forward')]), button('reload'), ...(drawn.side === 'browser' ? [button('home')] : []), ...(beside ? [] : [button('chat', { pressed: drawn.chatOff })]),
    { id: 'sound', label: 'Keep the sound on this screen', icon: 'speaker-high', pressed: drawn.held && drawn.heard === drawn.at },
    { id: 'enlarge', label: drawn.big ? 'Show all screens' : 'Fill the window', icon: drawn.big ? 'grid-four' : 'corners-out' },
    { id: 'close-screen', label: 'Close this screen', icon: 'x' }];
}
function menuItems(kind) {
  if (kind === 'marks') {
    return [...drawn.marks.map((m, i) => ({ id: 'mark:' + i, label: m.title, image: m.icon, icon: 'globe', shown: shownMarks.has(i) })).filter((m) => !m.shown),
      ...(canAdd(drawn) ? [{ id: 'add', label: 'Bookmark this page', icon: 'plus' }] : [])];
  }
  if (kind === 'screens') return SCREENS.map(([label, icon], i) => ({ id: 'screens:' + (i + 1), label, icon, pressed: drawn.screens === i + 1 }));
  if (kind === 'screen') return screenItems();
  if (kind === 'hear') {
    return [{ id: 'hear:-1', label: 'Whichever screen I pick', icon: 'speaker-high', pressed: !drawn.held },
      ...drawn.names.map((name, i) => ({ id: 'hear:' + i, label: `Q${i + 1}${name ? ': ' + name : ''}`, icon: 'speaker-high', pressed: drawn.held && drawn.heard === i }))];
  }
  const items = drawn.sites.filter(({ id }) => ($(id).hidden && !drawn.hidden.includes(id)) || (id === 'browser' && $('sides').hidden && drawn.mutedSites.includes(id))).map(({ id, name, icon }) => ({ id: 'side:' + id, label: name, icon, sub: drawn.mutedSites.includes(id) ? 'Muted' : '' }));
  items.push(...actionsHere(drawn).filter((id) => $(id).hidden).map((id) => ({
    id, label: NAMES[id] || $(id).dataset.tip, icon: $(id).querySelector('use').getAttribute('href').slice(1),
    pressed: $(id).getAttribute('aria-pressed') === null ? null : $(id).getAttribute('aria-pressed') === 'true',
  })));
  const tucked = extensionsIn('menu');
  if (tucked.length) {
    for (const b of $('extensions').shadowRoot.querySelectorAll('.action')) {
      if (tucked.includes(b.id)) items.push({ id: 'ext:' + b.id, label: tipOf(b), icon: 'puzzle-piece', image: /url\("(.+)"\)/.exec(getComputedStyle(b).backgroundImage)?.[1] });
    }
  }
  return items;
}
let shownMarks = new Set();
function arrange() {
  const { sides, places, acts, marks, more, moreMarks, add, line } = fit(drawn, innerWidth);
  for (const id of ACTIONS) $(id).hidden = !acts.includes(id);
  for (const id in places) $(id).hidden = !places[id];
  for (const { id } of drawn.sites) $(id).hidden = id !== 'browser' && !sides.includes(id);
  $('sides').hidden = !sides.length;
  $('more').hidden = !more;
  $('more-marks').hidden = !moreMarks;
  $('add').hidden = !add;
  $('line').hidden = !line;
  $('gap').hidden = places.url;
  shownMarks = new Set(marks);
}
function showMenu(kind, refresh) {
  const own = kind === 'screen' ? quads[drawn.at] : $({ marks: 'more-marks', history: 'history', actions: 'more', screens: 'screens', hear: 'hear' }[kind]);
  const r = (own.hidden ? $('more') : own).getBoundingClientRect();
  perch.send('menu', { kind, refresh, center: r.left + r.width / 2, items: kind === 'history' ? [] : menuItems(kind) }); // the app keeps the history
}
function toggleMenu(kind) {
  // Pressing the button already closed an open dropdown, by taking the focus.
  if (shut.kind === kind && performance.now() - shut.at < 400) return void (shut.kind = null);
  open = kind;
  showMenu(kind);
}
perch.onMenuClosed(() => { shut = { kind: open, at: performance.now() }; open = null; });
perch.onPick(({ id, right }) => {
  const [kind, rest] = id.split(/:(.*)/);
  if (kind === 'mark') perch.send(right ? 'mark-menu' : 'visit', Number(rest));
  else if (kind === 'side' && right) perch.send('side-menu', rest);
  else if (right) return;
  else if (kind === 'ext') buttonOf(rest)?.click();
  else if (kind === 'side') perch.send('side', rest);
  else if (kind === 'screens' && rest) perch.send('screens', Number(rest));
  else if (kind === 'hear') perch.send('hear', Number(rest));
  else if (['sound', 'enlarge', 'close-screen'].includes(kind)) perch.send(kind);
  else $(id).click();
});
let address = '';
let was = innerWidth;
addEventListener('resize', () => { if (drawn && innerWidth !== was) { was = innerWidth; draw(drawn); } });
perch.onDraw(draw);
// Out of sight until there is a number.
const stats = { memory: $('memory-used'), ping: $('ping-now') };
const drawStats = () => { for (const [id, el] of Object.entries(stats)) el.hidden = !el.textContent || !drawn || drawn.hidden.includes(id); };
const setStat = (id) => (text) => { stats[id].querySelector('b').textContent = text; drawStats(); };
perch.onMemory(setStat('memory'));
perch.onPing(setStat('ping'));
// Suspended pages, each until it is pressed.
perch.onBlanks((list) => $('blanks').replaceChildren(...list.map(({ x, y, width, height, at, title }) => {
  const b = Object.assign(document.createElement('button'), { className: 'blank' });
  Object.assign(b.style, { left: x + 'px', top: y + 'px', width: width + 'px', height: height + 'px' });
  b.append(Object.assign(document.createElement('b'), { textContent: title || '' }), Object.assign(document.createElement('span'), { textContent: 'Suspended. Click to load it again.' }));
  b.onclick = () => perch.send('wake', at);
  return b;
})));
const dotMenu = (e) => { const b = e.currentTarget; if (b.classList.contains('new')) { e.preventDefault(); perch.send('dot-menu', b.id); } };
let sitesDrawn = '';
function siteButton({ id, name, icon: glyph }) {
  const b = document.createElement('button'), svg = $('home').querySelector('svg').cloneNode(true);
  b.id = id;
  const quiet = svg.cloneNode(true);
  quiet.classList.add('quiet');
  quiet.querySelector('use').setAttribute('href', '#speaker-slash-bold');
  b.append(svg, quiet);
  icon(b, glyph);
  b.onclick = () => perch.send('side', id);
  b.oncontextmenu = (e) => { e.preventDefault(); perch.send('side-menu', id); };
  return b;
}
function draw(d) {
  drawn = d;
  document.body.classList.toggle('dark', d.dark);
  fold(d.open);
  label($('fold'), d.open ? 'Hide toolbar' : 'Show toolbar');
  $('fold').setAttribute('aria-expanded', d.open);
  $('lights').hidden = !d.windowButtons;
  drawStats();
  $('drag').style.height = d.strip + 'px';
  $('bar').classList.toggle('two', d.twoRows);
  document.body.classList.toggle('filled', d.filled);
  if (!d.filled) over = false;
  icon($('fill'), d.filled ? 'arrows-in-simple-bold' : 'arrows-out-simple-bold');
  label($('fill'), d.filled ? 'Leave full screen' : 'Full screen');
  icon($('ads'), d.ads ? 'shield-check-fill' : 'shield-slash');
  label($('ads'), d.ads ? 'Ad blocker is on' : 'Ad blocker is off');
  $('ads').setAttribute('aria-pressed', d.ads);
  icon($('mute'), d.muted ? 'headphones-fill' : 'headphones');
  icon($('popups'), d.popupsBlocked ? 'prohibit-fill' : 'prohibit');
  icon($('stay'), d.staying ? 'lock-simple-fill' : 'lock-simple-open');
  label($('mute'), d.muted ? 'Other apps are muted' : 'Mute other apps');
  $('mute').setAttribute('aria-pressed', d.muted);
  icon($('chat'), d.chatOff ? 'chat-circle-slash-fill' : 'chat-circle');
  label($('chat'), d.chatOff ? 'Chat is hidden on this site' : 'Hide chat on this site');
  $('chat').setAttribute('aria-pressed', d.chatOff);
  const sites = JSON.stringify(d.sites);
  if (sites !== sitesDrawn) {
    sitesDrawn = sites;
    $('sides').replaceChildren(...d.sites.map(siteButton));
  }
  for (const { id, name } of d.sites) {
    const muted = d.mutedSites.includes(id);
    $(id).setAttribute('aria-pressed', d.side === id);
    $(id).classList.toggle('muted', muted);
    label($(id), [name + (id === 'messenger' && d.unread ? ': new message' : ''), ...(muted ? ['muted'] : []), ...(d.asleepSites.includes(id) ? ['suspended'] : [])].join(', '));
  }
  $('messenger').classList.toggle('new', d.unread);
  $('quads').hidden = d.screens < 2;
  quads.forEach((b, i) => {
    b.parentElement.hidden = i >= d.screens;
    b.setAttribute('aria-pressed', i === d.at);
    label(b, `Screen ${i + 1}${d.names[i] ? ': ' + d.names[i] : ''}`);
    label(b.nextElementSibling, `Close screen ${i + 1}`);
  });
  label($('hear'), `Sound: Q${d.heard + 1}${d.held ? '' : ', the screen you picked'}`);
  icon($('screens'), SCREENS[d.screens - 1][1]);
  label($('screens'), 'Screens');
  $('extensions').setAttribute('tab', d.tab);
  placeExtensions();
  label($('history'), 'History');
  icon($('incognito'), d.incognito ? 'detective-fill' : 'detective');
  label($('incognito'), d.incognito ? 'Incognito is on' : 'Incognito is off');
  $('incognito').setAttribute('aria-pressed', d.incognito);
  label($('more'), 'More buttons');
  label($('more-marks'), 'Bookmarks');
  arrange();
  icon($('sidebar'), d.sidebarOn ? 'sidebar-simple-fill' : 'sidebar-simple');
  label($('sidebar'), d.sidebarOn ? 'Hide sidebar' : 'Show sidebar');
  $('sidebar').setAttribute('aria-pressed', d.sidebarOn);
  document.body.classList.toggle('left', d.sidebarSide === 'left');
  document.body.classList.toggle('bottom', d.sidebarSide === 'bottom');
  drawSidebar(d);
  icon($('pin'), d.onTop ? 'push-pin-fill' : 'push-pin-slash');
  label($('pin'), d.onTop ? 'Floats above everything' : 'Acts like a normal window');
  $('pin').setAttribute('aria-pressed', d.onTop);
  label($('popups'), d.popupsBlocked ? 'New tabs and windows are blocked' : 'New tabs and windows are allowed');
  $('popups').setAttribute('aria-pressed', d.popupsBlocked);
  label($('stay'), d.staying ? 'Pages only change when you click' : 'Pages can change by themselves');
  $('stay').setAttribute('aria-pressed', d.staying);
  label($('overlay'), 'Clear what covers the page');
  // Sized to the bar, so a gradient isn't stretched down behind the page.
  document.body.style.background = d.theme ? `${d.theme} 0 0 / 100% ${d.strip + d.bar}px no-repeat` : '';
  $('back').disabled = !d.canBack;
  $('forward').disabled = !d.canForward;
  address = d.address;
  if (document.activeElement !== $('url')) $('url').value = address;
  $('marks').replaceChildren(...d.marks.flatMap((m, i) => {
    if (!shownMarks.has(i)) return [];
    const b = document.createElement('button');
    label(b, m.title);
    b.append(markIcon(m));
    b.onclick = () => perch.send('visit', i);
    b.oncontextmenu = (e) => { e.preventDefault(); perch.send('mark-menu', i); };
    return b;
  }));
  drawUpdate(d.update);
  if (open) showMenu(open, true);
}
// A red dot until it is pressed, then filling from the left while it downloads.
function drawUpdate({ version, state, done, seen, byHand }) {
  $('update').classList.toggle('new', state === 'new' && !seen);
  icon($('update'), state === 'ready' ? 'folder-open' : 'download-simple');
  label($('update'), { new: byHand ? `Download Perch ${version}` : `Update to Perch ${version} and restart`, busy: `Downloading Perch ${version}: ${done}%`,
    opening: `Opening Perch ${version}`, ready: `Perch ${version} is in your Downloads`, failed: `Perch ${version} didn\u2019t download. Try again` }[state]);
  $('update').style.backgroundImage = state === 'busy' ? `linear-gradient(90deg, color-mix(in srgb, currentColor 35%, transparent) ${done}%, transparent ${done}%)` : '';
}
// A screen's button selects it, then opens its dropdown. Pressed twice, it fills
// the window. Dragged onto another, the two trade places.
let waiting, dragged = null;
quads.forEach((b, i) => {
  b.onclick = (e) => {
    clearTimeout(waiting);
    if (e.detail === 2) { if (i !== drawn.at) perch.send('screen', i); return perch.send('enlarge'); }
    if (i !== drawn.at) return perch.send('screen', i);
    if (shut.kind === 'screen' && performance.now() - shut.at < 400) return void (shut.kind = null); // this press closed it
    if (e.detail === 0) return toggleMenu('screen'); // from the keyboard
    waiting = setTimeout(() => toggleMenu('screen'), 220);
  };
  b.onpointerdown = (e) => { if (e.button === 0) dragged = i; };
  b.parentElement.oncontextmenu = (e) => { e.preventDefault(); perch.send('screen-menu', i); };
  // Only the first of a double press, or the next screen's X slides under the pointer and closes that too.
  b.nextElementSibling.onclick = (e) => { if (e.detail < 2) perch.send('close-screen', i); };
});
const quadAt = (e) => quads.indexOf(e.target.closest?.('.quad')?.firstElementChild);
addEventListener('pointermove', (e) => { for (const [i, b] of quads.entries()) b.classList.toggle('onto', dragged !== null && i !== dragged && i === quadAt(e)); });
addEventListener('pointerup', (e) => {
  const to = quadAt(e);
  if (dragged !== null && to >= 0 && to !== dragged) perch.send('swap', [dragged, to]);
  dragged = null;
  for (const b of quads) b.classList.remove('onto');
});
$('screens').onclick = () => toggleMenu('screens');
$('hear').onclick = () => toggleMenu('hear');
$('fold').onclick = () => perch.send('fold');
// Whether the pointer is on the toolbar, which in full screen keeps the Mac's menu bar off it.
let over = false;
function setOver(on) {
  if (on === over || (on && !drawn?.filled)) return;
  over = on;
  perch.send('over', on);
}
document.addEventListener('mousemove', (e) => setOver(!!e.target.closest?.('#drag, #bar')));
document.documentElement.addEventListener('mouseleave', () => setOver(false));
for (const id of ['close', 'minimize', 'fill']) $(id).onclick = () => perch.send(id);
$('ads').onclick = () => perch.send('ads');
$('sidebar').onclick = () => perch.send('sidebar');
$('pin').onclick = () => perch.send('pin');
$('mute').onclick = () => perch.send('mute');
$('popups').onclick = () => perch.send('popups');
$('stay').onclick = () => perch.send('stay');
$('overlay').onclick = () => perch.send('overlay');
$('chat').onclick = () => perch.send('chat');
$('more').onclick = () => toggleMenu('actions');
$('history').onclick = () => toggleMenu('history');
$('incognito').onclick = () => perch.send('incognito');
$('more-marks').onclick = () => toggleMenu('marks');
$('update').oncontextmenu = dotMenu;
$('update').onclick = () => perch.send('update');
$('settings').onclick = () => perch.send('settings');
$('add').onclick = () => perch.send('add');
$('home').onclick = () => perch.send('home');
$('back').onclick = () => perch.send('back');
$('forward').onclick = () => perch.send('forward');
$('reload').onclick = () => perch.send('reload');
perch.onType(() => { $('url').focus(); $('url').select(); });
// While an address is typed, its field covers the buttons to its right.
function typing(on) {
  const field = $('url'), before = field.offsetWidth;
  $('bar').classList.toggle('typing', on);
  const grew = field.offsetWidth - before;
  if (grew > 0 && !matchMedia('(prefers-reduced-motion: reduce)').matches) field.animate([{ marginRight: grew + 'px' }, { marginRight: 0 }], { duration: 180, easing: 'ease-out' });
}
$('url').onfocus = () => { $('url').select(); typing(true); };
$('url').onblur = () => { $('url').value = address; typing(false); };
$('url').onkeydown = (e) => {
  if (e.isComposing) return;
  if (e.key === 'Enter' && $('url').value.trim()) { perch.send('type', $('url').value); $('url').blur(); }
  if (e.key === 'Escape') { $('url').blur(); perch.send('leave'); }
};

// Tooltips. The page covers everything below the toolbar, so the box is drawn
// here as a picture and the app shows it on top of the page.
const tips = new WeakMap();
let tipTimer, tipFor = null;
function tipOf(el) {
  if (el.title) { tips.set(el, el.title); el.title = ''; } // extension buttons carry a plain title
  return el.dataset.tip || tips.get(el) || '';
}
function drawTip(text) {
  const c = document.createElement('canvas'), g = c.getContext('2d'), scale = Math.max(2, devicePixelRatio);
  const font = '500 12px system-ui';
  g.font = font;
  while (text.length > 4 && g.measureText(text).width > 260) text = text.replace(/.…?$/, '') + '…';
  const width = Math.ceil(g.measureText(text).width) + 20, height = 28;
  c.width = width * scale;
  c.height = height * scale;
  g.scale(scale, scale);
  g.beginPath();
  g.roundRect(0.5, 0.5, width - 1, height - 1, 7);
  g.fillStyle = '#17171a';
  g.fill();
  g.strokeStyle = '#ffffff40';
  g.stroke();
  g.font = font;
  g.fillStyle = '#fff';
  g.textBaseline = 'middle';
  g.fillText(text, 10, height / 2 + 0.5);
  return { image: c.toDataURL(), scale, width, height };
}
function hideTip() {
  clearTimeout(tipTimer);
  if (tipFor) perch.send('tip', null);
  tipFor = null;
}
function wantTip(e, delay) {
  const el = e.composedPath().find((n) => n instanceof HTMLButtonElement);
  if (el === tipFor && el) return;
  hideTip();
  const text = el && tipOf(el);
  if (!text) return;
  tipTimer = setTimeout(() => {
    const r = el.getBoundingClientRect();
    tipFor = el;
    perch.send('tip', { ...drawTip(text), center: r.left + r.width / 2 });
  }, delay);
}
addEventListener('pointerover', (e) => wantTip(e, 350));
addEventListener('focusin', (e) => { if (e.target.matches(':focus-visible')) wantTip(e, 0); });
for (const name of ['pointerdown', 'keydown', 'focusout', 'blur']) addEventListener(name, hideTip);
document.documentElement.addEventListener('pointerleave', hideTip);
