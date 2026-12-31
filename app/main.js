const { app, BaseWindow, BrowserWindow, ImageView, WebContentsView, Menu, clipboard, dialog, globalShortcut,
  ipcMain, nativeImage, nativeTheme, screen, session, systemPreferences } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { toUrl, toSite } = require('./address');
const adblock = require('./adblock');
const appicon = require('./appicon');
const mute = require('./mute');
const memory = require('./memory');
const ping = require('./ping');
const chat = require('./chat');
const downloads = require('./downloads');
const extensions = require('./extensions');
const history = require('./history');
const popups = require('./popups');
const signin = require('./signin');
const stay = require('./stay');
const overlay = require('./overlay');
const twitch = require('./twitch');
const scores = require('./scores');
const sides = require('./sides');
const { THEMES, themeOf } = require('./themes');
const install = require('./swap');
const update = require('./update');
const unread = require('./unread');

const MAC = process.platform === 'darwin';
// A panel can sit over full-screen apps on a Mac; Windows has no such kind.
const KIND = MAC ? { type: 'panel' } : { autoHideMenuBar: true };
const home = () => state.home || 'https://www.google.com/';
const TOGGLE = 'Alt+Shift+Space';
const stripHeight = () => (state.windowButtons === false ? 16 : 28); // the bar the window is dragged by
const toolbarHeight = () => (state.twoRows ? 72 : 36); // extra height when the toolbar is open
const SIDEBAR = 220, SIDEBAR_LOW = 84; // its width, or its height along the bottom; strip.html uses the same
const SLIDE = 220; // milliseconds; strip.html uses the same
const MAX_BOOKMARKS = 40;
const MAX_PINNED = 3; // bookmarks on the toolbar itself; the rest are in its dropdown
const ACTIONS = ['screens', 'reload', 'home', 'pin', 'sidebar', 'mute', 'ads', 'popups', 'stay', 'overlay', 'chat', 'history', 'incognito']; // buttons that can move into a dropdown
const HIDEABLE = ['messenger', 'youtube', 'back', 'forward', 'url', ...ACTIONS, 'bookmarks', 'add', 'update', 'settings', 'ping', 'memory'];
const ADDED = /^(ext:[a-p]{32}|site-[a-z0-9]{1,16})$/; // extensions and added sites are placed like the other buttons
const placedIn = (list, known) => (Array.isArray(list) ? [...known.filter((id) => list.includes(id)), ...new Set(list.filter((id) => ADDED.test(id)))] : []);
const BOX = { width: 584, height: 68 };
const MENU = { width: 264, wide: 440, row: 34, around: 36, most: 12, field: 50 }; // sizes from box.html
const MOST_SCREENS = 4;
const GAP = 2; // between screens; the window's color shows through
const file = (name) => path.join(__dirname, name);

if (process.env.PERCH_DATA) app.setPath('userData', process.env.PERCH_DATA); // tests
if (!app.requestSingleInstanceLock()) app.exit();
if (!MAC) app.setAppUserModelId('ca.dezc.perch');

// Don't keep an empty page process waiting in memory.
app.commandLine.appendSwitch('disable-features', 'SpareRendererForSitePerProcess');

// Look like plain Chrome, so sites don't serve a cut-down page.
app.userAgentFallback = app.userAgentFallback.replace(/ (Electron|perch)\/\S+/gi, '');

const shells = new Set(); // the windows; see newShell
let last = null; // the window used most recently

// ---------- saved size, position and page ----------

const statePath = () => path.join(app.getPath('userData'), 'window.json');
let state = {};
let saveTimer;
function readState() {
  // The very first launch starts from defaults.json; after that it is never
  // read again, so nothing a person changes or removes comes back.
  if (!fs.existsSync(statePath())) {
    const { extensions: toAdd, ...rest } = require('./defaults.json');
    state = { ...rest, toAdd };
    return writeState();
  }
  try { state = JSON.parse(fs.readFileSync(statePath(), 'utf8')) || {}; } catch { state = {}; }
}
function writeState() {
  clearTimeout(saveTimer);
  try { fs.writeFileSync(statePath(), JSON.stringify(state)); } catch (e) { console.error(e); }
}
// Covers the whole display. A Mac's own full screen would lose the floating.
const isFilled = (win) => (MAC ? win.isSimpleFullScreen() : win.isMaximized() || win.isFullScreen());
function fill(shell) {
  const { win } = shell, on = !isFilled(win);
  if (MAC) win.setSimpleFullScreen(on);
  else if (on) win.maximize();
  else win.unmaximize();
  if (!on) { shell.risen = false; float(win); if (shell.tip) float(shell.tip); }
  shell.layout();
  shell.draw();
}
// Full-screen video covers the display, or as set in Settings only its own screen.
function filmed(pane, on) {
  const { shell } = pane;
  if (shell.win.isDestroyed()) return;
  pane.full = on;
  if (on && !state.videoInWindow) {
    select(shell, pane);
    shell.film = pane;
    if (!covers(shell.win)) { cover(shell.win, true); shell.grown = true; }
    rise(shell, true);
  }
  endFilm(shell);
  shell.layout();
  shell.draw();
}
// Once the video has left full screen, or something else took its place.
function endFilm(shell) {
  const { film } = shell;
  if (!film || (film.full && film === shell.pane)) return;
  shell.film = null;
  film.full = false;
  for (const { webContents: wc } of viewsOf(film)) if (wc && !asleep.has(wc)) wc.executeJavaScript('document.fullscreenElement && document.exitFullscreen(); 0').catch(() => {});
  if (shell.grown) cover(shell.win, false);
  rise(shell, false);
  shell.grown = false;
}
const covers = (win) => (MAC ? win.isSimpleFullScreen() : win.isFullScreen());
function cover(win, on) {
  if (MAC) return win.setSimpleFullScreen(on);
  if (on) win.setFullScreenable(true); // otherwise off, or a page could do this by itself
  win.setFullScreen(on);
  if (!on) win.setFullScreenable(false);
}
function remember(shell) {
  if (shell !== last || shell.win.isDestroyed()) return;
  if (!isFilled(shell.win) && !shell.win.isMinimized()) state.bounds = shell.win.getBounds();
  if (!shell.private) {
    const [first, ...rest] = shell.panes.map(entryOf);
    if (first.url) state.url = first.url;
    state.screens = { count: shell.panes.length, list: [first, ...rest, ...shell.spare].slice(0, MOST_SCREENS) };
  }
  clearTimeout(saveTimer);
  saveTimer = setTimeout(writeState, 400);
}
function savedBounds() {
  const b = state.bounds;
  if (!b) return { width: 640, height: 640 };
  const a = screen.getDisplayMatching(b).workArea;
  const width = Math.min(b.width, a.width), height = Math.min(b.height, a.height);
  return {
    width, height,
    x: Math.max(a.x, Math.min(b.x, a.x + a.width - width)),
    y: Math.max(a.y, Math.min(b.y, a.y + a.height - height)),
  };
}

// ---------- windows ----------

const onTop = () => state.onTop !== false;
function float(win) {
  // Above every normal window, but below dialogs and macOS permission prompts.
  win.setAlwaysOnTop(onTop(), 'floating');
  if (MAC) win.setVisibleOnAllWorkspaces(onTop(), { visibleOnFullScreen: true, skipTransformProcessType: true });
}

// In full screen the menu bar of whichever app is active drops over the toolbar
// when the pointer nears the top. Perch rises above it while the pointer is on
// the toolbar, and only then, so that dialogs are never left behind it.
function rise(shell, on) {
  if (!MAC || shell.win.isDestroyed()) return;
  on = isFilled(shell.win) && (!!on || (!!shell.film && onTop())); // a video covering the display keeps the menu bar off it
  if (on === !!shell.risen) return;
  shell.risen = on;
  for (const w of [shell.win, shell.tip]) {
    if (!w || w.isDestroyed()) continue;
    if (on) w.setAlwaysOnTop(true, 'status', 1); // the menu bar's own icons are at 'status'
    else float(w);
  }
}

// Perch's own pages hold its controls, so nothing may ever replace them.
function lock(wc) {
  wc.on('will-navigate', (d) => d.preventDefault());
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
}

// ---------- screens ----------

// A window holds one to four screens ("panes"), each with a web page and its own
// Messenger, YouTube and so on. One is selected: the toolbar and the shortcuts act
// on it, so for them a window's page, side and so on are that screen's.
function newShell(win, ses) {
  return { win, panes: [], at: 0, big: false /* the selected screen fills the window */, held: null /* the screen that keeps the sound */, film: null /* the one whose video covers the display */, grown: false /* and the window grew for it */, spare: [] /* what closed screens showed */,
    private: ses, box: null, menu: null, top: null,
    get pane() { return this.panes[this.at]; },
    get page() { return this.pane.page; },
    get sides() { return this.pane.sides; },
    get side() { return this.pane.side; },
    get alone() { return this.panes.length === 1 || this.big || !!this.film; }, // one screen has the whole window
    get full() { return this.alone && this.pane.full; } };
}
const newPane = (shell, entry) => ({ shell, entry, page: null, sides: {}, side: 'browser', full: false, theme: null, icon: null, before: null });
const paneOf = (wc) => { for (const s of shells) for (const p of s.panes) if (viewsOf(p).some((v) => v.webContents === wc)) return p; };
const viewsOf = (pane) => [pane.page, ...Object.values(pane.sides)];
const heard = (shell) => (shell.panes.includes(shell.held) ? shell.held : shell.pane);
const titleOf = (pane) => { const wc = front(pane).webContents; return asleep.get(wc)?.title || wc.getTitle() || hostOf(wc); };
// What to open again next time: the page, what the switch was on, and where that was.
function entryOf(pane) {
  const web = (view, meant) => [addressOf(view.webContents), meant].find((url) => /^https?:/.test(url || '')) || null; // meant: until it has loaded
  return { url: web(pane.page, pane.entry.url), side: pane.side, at: pane.side === 'browser' ? null : web(front(pane), pane.entry.at) };
}
// Where each screen goes: 1, 2 side by side, 2 above 1, or 4 quarters.
function places(count, { x, y, width, height }) {
  if (count === 1) return [{ x, y, width, height }];
  const left = Math.floor((width - GAP) / 2), above = Math.floor((height - GAP) / 2);
  const cols = [{ x, width: left }, { x: x + left + GAP, width: width - left - GAP }];
  if (count === 2) return cols.map((c) => ({ ...c, y, height }));
  const low = { y: y + above + GAP, height: height - above - GAP };
  return [...cols.map((c) => ({ ...c, y, height: above })), ...(count === 3 ? [{ x, width, ...low }] : cols.map((c) => ({ ...c, ...low })))];
}
// One screen at a time is heard: the selected one, unless another keeps the sound.
// Whatever is muted in the switch is silent in every screen.
function hush(shell) {
  for (const p of shell.panes) for (const [id, v] of [['browser', p.page], ...Object.entries(p.sides)]) v.webContents.setAudioMuted((shell.panes.length > 1 && p !== heard(shell)) || isMuted(id));
}
// The browser can't be muted while it's alone, as the switch isn't there to undo it.
const isMuted = (id) => Array.isArray(state.mutedSites) && state.mutedSites.includes(id) && (id !== 'browser' || switchable().length > 1);
function muteSite(id) {
  const now = sites().map((s) => s.id).filter(isMuted);
  change({ mutedSites: now.includes(id) ? now.filter((s) => s !== id) : [...now, id] });
  for (const s of shells) hush(s);
}
// After the screens, or which is selected, change.
function settle(shell) {
  endFilm(shell);
  shell.layout();
  hush(shell);
  selectFront(shell);
  shell.win.setTitle(titleOf(shell.pane) || 'Perch');
  shell.paint();
  drawSettings();
  remember(shell);
}
function select(shell, pane) {
  if (!shell.panes.includes(pane) || pane === shell.pane) return;
  hideBox(shell);
  shell.at = shell.panes.indexOf(pane);
  settle(shell);
  focusFront(shell);
}
function addPane(shell, entry = {}) {
  const pane = newPane(shell, entry);
  shell.panes.push(pane);
  newPage(pane);
  pane.page.webContents.loadURL(entry.url || home()).catch(() => {});
  // Messenger is in one screen at a time, so it doesn't come back by itself.
  if (entry.side && !['browser', 'messenger'].includes(entry.side) && siteOf(entry.side) && !isHidden(entry.side)) {
    pane.sides[entry.side] = newSide(pane, sides.open(siteOf(entry.side)), entry.at);
    pane.side = entry.side;
  }
  return pane;
}
function closePane(pane) {
  const { shell } = pane, selected = shell.pane;
  const other = shell.panes.find((p) => p !== pane);
  if (!other) return;
  if (pane.sides.messenger) moveMessenger(pane, selected === pane ? other : selected); // or no message would be noticed
  const i = shell.panes.indexOf(pane);
  shell.panes.splice(i, 1);
  shell.at = selected === pane ? Math.min(i, shell.panes.length - 1) : shell.panes.indexOf(selected); // or the one that takes its place
  if (shell.held === pane) shell.held = null;
  if (shell.panes.length === 1) shell.big = false;
  for (const v of viewsOf(pane)) { shell.win.contentView.removeChildView(v); v.webContents.close(); }
}
function moveMessenger(from, to) {
  if (from.side === 'messenger') from.side = 'browser';
  to.sides.messenger = from.sides.messenger;
  delete from.sides.messenger;
}
function setScreens(shell, count) {
  count = Math.max(1, Math.min(MOST_SCREENS, Math.round(Number(count)) || 1));
  if (count === shell.panes.length) return;
  closeBox(shell);
  const gone = [];
  while (shell.panes.length > count) { // the last go first, but the selected one stays
    const pane = shell.panes.findLast((p) => p !== shell.pane);
    gone.unshift(entryOf(pane));
    closePane(pane);
  }
  shell.spare.unshift(...gone);
  while (shell.panes.length < count) addPane(shell, shell.spare.shift());
  shell.big = false;
  makeRoom();
  settle(shell);
  focusFront(shell);
}
// One of several. What it showed comes back when a screen is added.
function closeScreen(shell, pane) {
  if (shell.panes.length === 1 || !shell.panes.includes(pane)) return;
  closeBox(shell);
  shell.spare = [entryOf(pane), ...shell.spare].slice(0, MOST_SCREENS);
  closePane(pane);
  makeRoom();
  settle(shell);
  focusFront(shell);
}
// The screen to hear, whichever is selected. None: the selected one.
function hear(shell, pane) {
  shell.held = pane || null;
  hush(shell);
  shell.draw();
}
function enlarge(shell) {
  if (shell.panes.length === 1) return;
  closeBox(shell);
  shell.big = !shell.big;
  settle(shell);
}
function swap(shell, a, b) {
  const { panes, pane } = shell;
  if (!panes[a] || !panes[b] || a === b) return;
  [panes[a], panes[b]] = [panes[b], panes[a]];
  shell.at = panes.indexOf(pane);
  settle(shell);
}

// The web page itself. A screen gets a new one when incognito is switched.
function newPage(pane) {
  const { shell } = pane, { win } = shell;
  const page = new WebContentsView({ webPreferences: { focusOnNavigation: false, ...(shell.private && { session: shell.private }) } });
  const wc = page.webContents;
  pane.page = page;
  pane.icon = pane.theme = null;
  const hidden = !!shell.private; // fixed now: the window can switch before this page is gone
  win.contentView.addChildView(page);
  if (shell.box) win.contentView.addChildView(shell.box); // back on top
  if (!shell.private) selectFront(shell, wc);
  wc.on('did-change-theme-color', (_e, color) => { pane.theme = color; shell.paint(); });
  wc.on('page-favicon-updated', (_e, urls) => {
    pane.icon = urls[0];
    const mark = bookmarks().find((b) => !b.icon && b.url === wc.getURL());
    if (mark) fillIcon(mark, pane.icon);
  });
  wc.on('did-start-navigation', (d) => { if (d.isMainFrame && !d.isSameDocument) pane.icon = null; });
  wireChat(shell, wc);
  wc.on('page-title-updated', (_e, title) => {
    if (pane === shell.pane && pane.side === 'browser') win.setTitle(title);
    if (shell.panes.length > 1) shell.draw(); // the screens' buttons are named after their pages
    if (!hidden) history.name(wc.getURL(), title);
  });
  const arrived = (url, title) => {
    if (pane.page !== page) return; // the page being replaced
    if (!hidden) { history.add(url, title); history.lookForGame(wc, url).catch(console.error); }
    remember(shell);
    shell.draw();
  };
  wc.on('did-navigate', (_e, url) => arrived(url)); // its title comes later
  wc.on('did-navigate-in-page', (_e, url, isMain) => { if (isMain) arrived(url, wc.getTitle()); });
  wc.on('enter-html-full-screen', () => { if (pane.page === page) filmed(pane, true); });
  wc.on('leave-html-full-screen', () => { if (pane.page === page) filmed(pane, false); });
  outlive(page);
  wirePage(wc, win);
}
// A page can close itself (window.close), which would leave a screen without one.
// It is suspended instead: a press loads it again.
function outlive(view) {
  const wc = view.webContents;
  let was = {};
  for (const e of ['did-navigate', 'did-navigate-in-page', 'page-title-updated']) wc.on(e, () => { if (!asleep.has(wc)) was = { url: addressOf(wc), title: wc.getTitle() }; });
  wc.once('destroyed', () => {
    for (const shell of shells) for (const pane of shell.panes) {
      const id = ['browser', ...Object.keys(pane.sides)].find((k) => viewOf(pane, k) === view);
      if (!id || shell.win.isDestroyed()) continue; // one Perch closed has already left its screen
      if (id === 'browser') newPage(pane); else pane.sides[id] = newSide(pane, sides.open(siteOf(id)), null, true);
      asleep.set(viewOf(pane, id).webContents, { title: was.title, url: was.url || home() });
      if (pane.side === id) pane.full = false;
      settle(shell);
    }
  });
}

// Incognito: one session, shared by private windows, that lives only in memory.
// It is emptied when the last of them closes or switches back.
let privateSession = null, privateCount = 0;
function startPrivate() {
  if (!privateSession) {
    privateSession = session.fromPartition('incognito-' + ++privateCount);
    adblock.join(privateSession);
    wirePermissions(privateSession);
    signin.join(privateSession);
    downloads.watch(privateSession);
  }
  return privateSession;
}
function tidyPrivate() {
  const old = privateSession;
  if (!old || [...shells].some((s) => s.private)) return;
  privateSession = null;
  privateChat = [];
  adblock.leave(old);
  Promise.all([old.clearStorageData(), old.clearCache(), old.clearAuthCache()]).catch(console.error);
}
function switchIncognito(shell) {
  closeBox(shell);
  const old = shell.panes.map((p) => p.page), leaving = !!shell.private;
  // Going private keeps the pages; coming back returns to the last normal ones.
  const urls = shell.panes.map((p) => (leaving ? p.before : addressOf(p.page.webContents)) || '');
  shell.private = leaving ? null : startPrivate();
  if (leaving) shell.spare = []; // may hold private pages
  shell.panes.forEach((p, i) => { p.before = leaving ? null : urls[i]; p.full = false; });
  for (const p of new Set([shell.pane, ...shell.panes])) newPage(p); // the selected one first: extensions are told of it, and may not see a private page
  shell.layout();
  hush(shell);
  shell.paint();
  for (const page of old) { shell.win.contentView.removeChildView(page); page.webContents.close(); }
  tidyPrivate();
  shell.panes.forEach((p, i) => p.page.webContents.loadURL(/^https?:/.test(urls[i]) ? urls[i] : home()).catch(() => {}));
  shell.page.webContents.focus();
}

// ---------- Messenger, YouTube and added sites, beside the web page ----------

const sites = () => sides.list(state.sites);
const siteOf = (id) => sites().find((s) => s.id === id);
const front = (at) => (at && (at.sides[at.side] || at.page)); // of a screen, or of a window's selected one
// Extensions act on whichever page shows, but never on an incognito one.
const seenByExtensions = (shell) => !shell.private || shell.side !== 'browser';
let telling = false; // Perch is telling the extensions, not the other way round
function selectFront(shell, added) {
  telling = true;
  try {
    if (added) extensions.addTab(added, shell.win); // this also selects it, so the one on show is selected again
    if (seenByExtensions(shell)) extensions.selectTab(front(shell).webContents);
  } finally { telling = false; }
}
// A suspended page is replaced by an empty one, which takes no process, until it is
// pressed or sent somewhere. This holds what it showed. The toolbar's page, which is
// behind all the others, draws what is seen in its place.
const asleep = new WeakMap();
const focusFront = (shell) => (asleep.has(front(shell).webContents) ? shell.win : front(shell)).webContents.focus(); // an empty page hears no keys
const viewOf = (pane, id) => (id === 'browser' ? pane.page : pane?.sides[id]);
const canSuspend = (view) => !!view && !asleep.has(view.webContents) && /^https?:/.test(addressOf(view.webContents));
function suspend(pane, id) {
  const { shell } = pane, old = viewOf(pane, id);
  if (!canSuspend(old)) return;
  hideBox(shell);
  const wc = old.webContents, past = wc.navigationHistory, { theme, icon } = pane;
  const was = { url: addressOf(wc), title: wc.getTitle(), ...(/^https?:/.test(wc.getURL()) && { entries: past.getAllEntries(), index: past.getActiveIndex() }) };
  if (id === 'browser') { newPage(pane); Object.assign(pane, { theme, icon }); } else pane.sides[id] = newSide(pane, sides.open(siteOf(id)), null, true);
  asleep.set(viewOf(pane, id).webContents, was);
  if (pane.side === id) pane.full = false;
  shell.win.contentView.removeChildView(old);
  wc.close();
  settle(shell);
  focusFront(shell);
}
function wake(wc) {
  const was = asleep.get(wc), pane = paneOf(wc);
  if (!was || !pane) return;
  roused(wc);
  (was.entries ? wc.navigationHistory.restore(was) : wc.loadURL(was.url)).catch(() => {});
  if (front(pane.shell).webContents === wc) wc.focus();
}
function roused(wc) {
  if (!asleep.delete(wc)) return;
  const shell = paneOf(wc)?.shell;
  shell?.layout();
  shell?.draw();
}
const reload = (wc) => (asleep.has(wc) ? wake(wc) : wc.reload());
const pagesOf = (shell) => shell.panes.flatMap(viewsOf).map((v) => v.webContents);
function show(shell, side, pane = shell?.pane) {
  if (!shell || pane.side === side || !siteOf(side)) return;
  closeBox(shell);
  const holder = side === 'messenger' && shell.panes.find((p) => p !== pane && p.sides.messenger);
  if (holder) moveMessenger(holder, pane);
  if (side !== 'browser') pane.sides[side] ||= newSide(pane, sides.open(siteOf(side))); // made on first use
  pane.full = false;
  pane.side = side; // the one it covers goes on playing, but isn't drawn
  settle(shell);
  if (pane === shell.pane) focusFront(shell);
}
// Once signed in, one window keeps Messenger loaded, or no message would be noticed.
const hasMessenger = () => [...shells].some((s) => s.panes.some((p) => p.sides.messenger));
async function listenForMessages() {
  if (isHidden('messenger') || hasMessenger() || !(await sides.messenger.signedIn(session.defaultSession.cookies))) return;
  const shell = last;
  if (shell && !shell.win.isDestroyed() && !hasMessenger()) { shell.sides.messenger = newSide(shell.pane, sides.open(siteOf('messenger'))); hush(shell); }
}
const goFrom = new WeakMap(); // sends a page beside the browser to an address typed for it
function newSide(pane, site, url, empty) {
  const { shell } = pane, own = () => paneOf(wc) || pane; // Messenger can move to another screen
  const view = new WebContentsView({ webPreferences: { focusOnNavigation: false } });
  const wc = view.webContents;
  view.setVisible(false); // until it is switched to
  view.setBounds(front(pane).getBounds());
  shell.win.contentView.addChildView(view);
  if (shell.box) shell.win.contentView.addChildView(shell.box); // back on top
  outlive(view);
  wirePage(wc, shell.win);
  selectFront(shell, wc);
  if (site.isNew) unread.watch(wc, site.isNew, redraw); // a red dot on the switch, in every window
  const is = (test, url) => { const u = sides.parse(url); return !!u && !!test?.(u); };
  const leave = (url) => {
    const to = /^https?:/.test(url) && site.real(sides.parse(url));
    if (!to || adblock.isAd(to, wc.getURL())) return;
    show(shell, 'browser', own());
    own().page.webContents.loadURL(to).catch(() => {});
  };
  goFrom.set(wc, (to) => { if (!is(site.belongs, to)) return leave(to); wc.loadURL(to).catch(() => {}); wc.focus(); });
  wc.setWindowOpenHandler(({ url }) => {
    if (is(site.pops, url)) return { action: 'allow', overrideBrowserWindowOptions: { fullscreenable: false, alwaysOnTop: onTop(), autoHideMenuBar: true } };
    if (is(site.belongs, url)) wc.loadURL(url).catch(() => {});
    else leave(url);
    return { action: 'deny' };
  });
  wc.on('will-navigate', (d) => {
    if (!d.isMainFrame || is(site.belongs, d.url)) return;
    d.preventDefault();
    leave(d.url);
  });
  // These sites also change pages without a real navigation.
  wc.on('did-navigate-in-page', (_e, url, isMain) => {
    if (!isMain) return;
    if (is(site.belongs, url)) { remember(shell); return shell.draw(); }
    wc.navigationHistory.goBack();
    leave(url);
  });
  wc.on('did-navigate', async (_e, url) => {
    remember(shell);
    shell.draw();
    if (await site.astray?.(sides.parse(url), wc.session.cookies)) wc.loadURL(site.home).catch(() => {});
  });
  wc.on('dom-ready', () => { if (is(site.styled, wc.getURL())) wc.insertCSS(site.css).catch(() => {}); });
  wireChat(shell, wc);
  wc.on('page-title-updated', () => { if (shell.panes.length > 1) shell.draw(); });
  wc.on('enter-html-full-screen', () => filmed(own(), true));
  wc.on('leave-html-full-screen', () => filmed(own(), false));
  if (!empty) wc.loadURL(is(site.belongs, url) ? url : site.home).catch(() => {});
  return view;
}

// ---------- sidebar ----------

const sidebarSide = () => (['left', 'bottom'].includes(state.sidebarSide) ? state.sidebarSide : 'right');
const leastWidth = (count) => (count > 1 ? 480 : 360) + (state.sidebar && sidebarSide() !== 'bottom' ? SIDEBAR : 0);
const leastHeight = (count) => (count > 2 ? 300 : 160) + (state.sidebar && sidebarSide() === 'bottom' ? SIDEBAR_LOW : 0);
// Windows too small for the sidebar or their screens grow.
function makeRoom() {
  for (const { win, panes } of shells) {
    const w = leastWidth(panes.length), h = leastHeight(panes.length);
    win.setMinimumSize(w, h);
    const b = win.getBounds(), width = Math.max(b.width, w), height = Math.max(b.height, h);
    if ((width === b.width && height === b.height) || isFilled(win)) continue;
    const area = screen.getDisplayMatching(b).workArea;
    win.setBounds({ width, height, x: Math.max(area.x, Math.min(b.x, area.x + area.width - width)), y: Math.max(area.y, Math.min(b.y, area.y + area.height - height)) });
  }
}
function setSidebar(on) {
  state.sidebar = on;
  makeRoom();
  change({});
  keepScores();
}
const leagues = () => scores.known(Array.isArray(state.leagues) ? state.leagues : ['nba']);
const scoresShut = () => (Array.isArray(state.scoresShut) ? state.scoresShut : state.scoresOpen === false ? ['nba'] : []); // before there were several
// Asked for only while someone can see them.
const drawAll = () => { for (const s of shells) s.draw(); };
const scoresSeen = () => state.sidebar && [...shells].some(({ win }) => win.isVisible() && !win.isMinimized());
let scoreTimer;
function keepScores() {
  if (!state.sidebar) { clearInterval(scoreTimer); scoreTimer = null; return; }
  scoreTimer ||= setInterval(keepScores, 20000);
  if (scoresSeen()) for (const id of leagues()) if (!scoresShut().includes(id) && scores.due(id)) scores.load(id, drawAll);
}

// `ses` is the incognito session, for a private window.
function openWindow(url, ses = null) {
  const bounds = savedBounds();
  if (last && !last.win.isDestroyed()) { bounds.x += 28; bounds.y += 28; }
  // The last window's screens come back only in a window opened without an address.
  const kept = !url && !ses && state.screens?.list?.length ? state.screens : { count: 1, list: [] };
  const count = Math.max(1, Math.min(MOST_SCREENS, Number(kept.count) || 1)), entries = kept.list.filter(Boolean).slice(0, MOST_SCREENS);
  bounds.width = Math.max(bounds.width, leastWidth(count));
  bounds.height = Math.max(bounds.height, leastHeight(count));
  const win = new BrowserWindow({
    ...bounds, minWidth: leastWidth(count), minHeight: leastHeight(count), show: false,
    webPreferences: { preload: file('strip-preload.js'), sandbox: false } /* our own page; the preload needs a module */,
    ...KIND, ...appicon.options(), frame: false, fullscreenable: false, title: 'Perch',
  });
  float(win);
  const shell = newShell(win, ses);
  shells.add(shell);
  last = shell;

  let settling, blanksDrawn = '[]';
  const drawBlanks = (always) => {
    const now = JSON.stringify(shell.blanks);
    if (now === blanksDrawn && !always) return;
    blanksDrawn = now;
    win.webContents.send('blanks', shell.blanks);
  };
  // The pages slide, and are resized only once, so a playing video stays smooth.
  const layout = (slide) => {
    const [w, h] = win.getContentSize();
    const top = shell.full ? 0 : stripHeight() + (state.toolbar !== false ? toolbarHeight() : 0);
    const side = state.sidebar && !shell.full && sidebarSide();
    const x = side === 'left' ? SIDEBAR : 0, width = w - (side && side !== 'bottom' ? SIDEBAR : 0), bottom = h - (side === 'bottom' ? SIDEBAR_LOW : 0); // for the pages
    const place = [x, width, bottom, shell.panes.length, shell.big].join();
    if (slide && top === shell.top && place === shell.place) return;
    clearTimeout(settling);
    const seen = shell.alone ? [shell.pane] : shell.panes;
    const put = (y, height, how) => places(seen.length, { x, y, width, height }).forEach((r, i) => front(seen[i]).setBounds(r, how));
    if (slide && top !== shell.top && !systemPreferences.getAnimationSettings().prefersReducedMotion) {
      const height = bottom - Math.min(top, shell.top);
      put(shell.top, height);
      put(top, height, { animate: { duration: SLIDE, easing: 'ease-in-out' } });
      settling = setTimeout(() => { if (!win.isDestroyed()) layout(); }, SLIDE + 20);
    } else put(top, bottom - top);
    for (const p of shell.panes) for (const v of viewsOf(p)) v.setVisible(v === front(p) && seen.includes(p) && !asleep.has(v.webContents));
    shell.blanks = places(seen.length, { x, y: top, width, height: bottom - top }).map((r, i) => ({ ...r, at: shell.panes.indexOf(seen[i]), title: asleep.get(front(seen[i]).webContents)?.title }))
      .filter((r) => asleep.has(front(shell.panes[r.at]).webContents));
    drawBlanks();
    shell.top = top;
    shell.place = place;
    if (shell.menu) {
      const { items, wide, field, center } = shell.menu;
      const width = Math.min(wide ? MENU.wide : MENU.width, w), height = Math.min(Math.min(items.length, field == null ? MENU.most : 14) * MENU.row + MENU.around + (field == null ? 0 : MENU.field), h - top);
      return shell.box.setBounds({ x: Math.round(Math.max(0, Math.min(center - width / 2, w - width))), y: top, width, height });
    }
    const over = shell.alone ? { x: 0, y: top, width: w } : front(shell).getBounds(); // the find box is over its own screen
    const bw = Math.min(BOX.width, over.width);
    shell.box?.setBounds({ x: Math.round(over.x + (over.width - bw) / 2), y: over.y, width: bw, height: BOX.height });
  };
  const paint = () => {
    const theme = themeOf(state.theme);
    const { color, dark } = theme || siteColor(shell);
    win.setBackgroundColor(color);
    shell.dark = dark;
    shell.draw();
  };
  shell.layout = layout;
  shell.paint = paint;
  shell.draw = () => {
    if (win.isDestroyed()) return;
    win.webContents.send('draw', {
      open: state.toolbar !== false, strip: stripHeight(), bar: toolbarHeight(), ads: state.blockAds !== false, muted, chatOff: chatOff(shell), onTop: onTop(), filled: isFilled(win), ...toolbarChoices(), theme: themeOf(state.theme)?.css || null, popupsBlocked: popupsBlocked(), staying: staying(), tab: front(shell).webContents.id, side: shell.side, screens: shell.panes.length, at: shell.at, big: shell.big, heard: shell.panes.indexOf(heard(shell)), held: heard(shell) === shell.held, names: shell.panes.length > 1 ? shell.panes.map(titleOf) : [], siteKeys: MAC ? '\u2325\u2318' : 'Alt+', sites: sites(), unread: unread.any(), sidebarOn: !!state.sidebar, sidebar: !!state.sidebar && !shell.full, sidebarSide: sidebarSide(), scoresShut: scoresShut(), scores: scores.list(leagues()), update: { ...update.now, byHand: !!state.updateByHand || !install.possible, seen: update.now.version === state.updateSeen }, extensions: seenByExtensions(shell) ? extensions.ids() : [], incognito: !!shell.private, dark: shell.dark,
      address: addressOf(front(shell).webContents), mutedSites: sites().map((s) => s.id).filter(isMuted), asleepSites: sites().map((s) => s.id).filter((id) => asleep.has(viewOf(shell.pane, id)?.webContents)),
      canBack: front(shell).webContents.navigationHistory.canGoBack(), canForward: front(shell).webContents.navigationHistory.canGoForward(),
      marks: drawnMarks(), canAdd: bookmarks().length < MAX_BOOKMARKS,
    });
  };
  win.webContents.on('did-finish-load', () => { shell.draw(); drawBlanks(true); if (memoryText) win.webContents.send('memory', memoryText); if (pingText) win.webContents.send('ping', pingText); });
  const goHome = state.start === 'home', first = entries[0] || {};
  // One screen starts on the browser; several start as they were.
  addPane(shell, url ? { url } : { ...(count > 1 && !goHome ? first : {}), url: goHome ? null : state.url });
  for (let i = 1; i < count; i++) addPane(shell, goHome ? {} : entries[i]);
  shell.spare = entries.slice(count);
  layout();
  hush(shell);
  selectFront(shell);
  paint();
  nativeTheme.on('updated', paint);
  win.on('resize', () => { layout(); remember(shell); if (last === shell) settings?.webContents.send('width', win.getContentSize()[0]); });
  for (const e of ['maximize', 'unmaximize']) win.on(e, () => {
    layout();
    shell.draw();
    setTimeout(() => { if (!win.isDestroyed()) layout(); }, 200); // Windows settles on the size a little later
  });
  win.on('move', () => { shell.tip?.hide(); remember(shell); });
  win.on('focus', () => {
    last = shell;
    selectFront(shell);
    if (shell.box?.getVisible()) shell.box.webContents.focus(); else focusFront(shell);
  });
  win.on('closed', () => {
    nativeTheme.off('updated', paint);
    shells.delete(shell);
    if (last === shell) last = [...shells].at(-1) || null;
    for (const view of shell.panes.flatMap(viewsOf)) view.webContents?.close();
    if (shells.size) listenForMessages().catch(console.error);
    tidyPrivate();
    clearTimeout(settling);
    if (shell.tip && !shell.tip.isDestroyed()) shell.tip.destroy();
    shell.box?.webContents?.close();
  });

  wireKeys(win.webContents, win);
  // Back and forward buttons on Windows mice and keyboards.
  win.on('app-command', (_e, name) => {
    const wc = front(shell).webContents;
    if (name === 'browser-backward') wc.navigationHistory.goBack();
    if (name === 'browser-forward') wc.navigationHistory.goForward();
  });

  lock(win.webContents);
  win.loadFile(file('strip.html'));
  win.show();
  focusFront(shell);
  return shell;
}

function toggle() {
  const all = [...shells];
  if (!all.length) return openWindow();
  if (all.some((s) => s.win.isVisible() && !s.win.isMinimized())) all.forEach((s) => s.win.hide());
  else {
    all.forEach((s) => s.win.showInactive());
    bring(last.win);
  }
}

// ---------- address and find box ----------

// The page's address; for the error page, the address that failed.
function addressOf(wc) {
  if (asleep.has(wc)) return asleep.get(wc).url;
  const url = wc.getURL();
  if (/^(https?|chrome-extension):/.test(url)) return url;
  return (url.startsWith('file:') && new URL(url).searchParams.get('url')) || '';
}
// Made on first use: it costs a whole process.
async function boxOf(shell) {
  if (!shell.box) {
    const box = new WebContentsView({ webPreferences: { preload: file('preload.js') } });
    shell.box = box;
    box.setBackgroundColor('#00000000');
    box.setVisible(false);
    shell.win.contentView.addChildView(box);
    shell.layout();
    wireKeys(box.webContents, shell.win);
    lock(box.webContents);
    box.webContents.on('blur', () => { if (shell.menu) closeBox(shell, true); });
    shell.boxReady = box.webContents.loadFile(file('box.html'));
  }
  await shell.boxReady;
  return shell.box;
}
// Whether what is on show has the toolbar's address field: the browser unless it is
// hidden, and the others if they are set to.
const hasField = (shell) => (shell.side === 'browser' ? !isHidden('url') : !!siteOf(shell.side)?.address) && state.toolbar !== false && !shell.full;
async function openBox(shell, mode, site) {
  if (!shell || (mode === 'find' && asleep.has(front(shell).webContents))) return;
  shell.changing = site || null; // the site whose address is being changed
  if (mode === 'address' && hasField(shell)) {
    closeBox(shell);
    shell.win.webContents.focus();
    shell.win.webContents.send('type');
    return;
  }
  if (shell.menu) closeBox(shell);
  const box = await boxOf(shell);
  if (shell.win.isDestroyed()) return;
  shell.layout(); // over the selected screen
  box.setVisible(true);
  box.webContents.focus();
  box.webContents.send('open', { mode, value: site ? sides.open(site).home : mode === 'address' ? addressOf(shell.page.webContents) : '', hint: site && `New address for ${site.name}` });
}
// Without giving the keyboard back to the page.
function hideBox(shell) {
  if (shell.menu) return closeBox(shell, true);
  if (!shell.box?.getVisible()) return;
  front(shell).webContents?.stopFindInPage('keepSelection');
  shell.box.setVisible(false);
}
function closeBox(shell, leaveFocus) {
  if (!shell || shell.win.isDestroyed()) return;
  if (shell.menu) {
    shell.menu = null;
    shell.box.setVisible(false);
    shell.layout();
    shell.win.webContents.send('menu-closed');
    if (!leaveFocus) focusFront(shell);
    return;
  }
  front(shell).webContents?.stopFindInPage('keepSelection');
  shell.box?.setVisible(false);
  focusFront(shell);
}
const fromBox = (e) => [...shells].find((s) => s.box?.webContents === e.sender);
ipcMain.on('go', (e, text) => {
  const shell = fromBox(e);
  if (shell?.changing && !shell.menu) {
    if (changeAddress(shell, shell.changing.id, String(text))) return;
    return shell.box.webContents.send('open', { mode: 'site', value: '', hint: toSite(String(text)) ? `The switch holds up to ${sides.MOST}. Remove one first.` : 'That isn\u2019t a web address. Try something like reddit.com' });
  }
  const url = shell && toUrl(String(text));
  if (!url) return;
  closeBox(shell);
  show(shell, 'browser');
  shell.page.webContents.loadURL(url).catch(() => {});
});
ipcMain.on('find', (e, text, forward, fresh) => {
  const wc = front(fromBox(e))?.webContents;
  if (!wc) return;
  if (text) wc.findInPage(String(text), { forward: !!forward, findNext: !!fresh });
  else wc.stopFindInPage('clearSelection');
});
ipcMain.on('close-box', (e) => closeBox(fromBox(e)));
// A dropdown's choice goes back to the toolbar, which presses its own button.
ipcMain.on('menu-pick', (e, id, right, stay) => {
  const shell = fromBox(e);
  if (!shell?.menu) return;
  const page = /^history:(\d+)$/.exec(id) && history.all()[id.slice(8)];
  if (!stay) closeBox(shell, ['history', 'screens'].includes(id)); // these open a dropdown of their own
  if (page && !right) show(shell, 'browser');
  if (page) return right || shell.page.webContents.loadURL(page.url).catch(() => {});
  if (id === 'history-clear') return history.clear();
  shell.win.webContents.send('pick', { id: String(id), right: !!right });
});

// ---------- toolbar ----------

const bookmarks = () => (Array.isArray(state.bookmarks) ? state.bookmarks : []).slice(0, MAX_BOOKMARKS);
const pinnedMarks = () => bookmarks().filter((b) => b.pinned !== false).slice(0, MAX_PINNED);
const drawnMarks = () => bookmarks().map((b) => ({ url: b.url, title: b.title, icon: b.icon, pinned: pinnedMarks().includes(b) }));
const unpinned = () => placedIn(state.unpinned, ACTIONS);
const hidden = () => placedIn(state.hidden, HIDEABLE);
const isHidden = (id) => hidden().includes(id);
const toolbarChoices = () => ({ canMute: mute.possible, unpinned: unpinned(), hidden: hidden(), groupActions: !!state.groupActions, groupMarks: state.groupMarks !== false, windowButtons: state.windowButtons !== false, twoRows: !!state.twoRows, videoInWindow: !!state.videoInWindow, blockTwitchAds: !!state.blockTwitchAds, updateByHand: !!state.updateByHand });
const redraw = () => { for (const s of shells) { s.layout(true); s.draw(); } drawSettings(); };
function change(values) {
  Object.assign(state, values);
  writeState();
  redraw();
}
const foldToolbar = () => change({ toolbar: state.toolbar === false });
// Kept as data, so drawing the toolbar never contacts the bookmarked sites.
async function iconData(url) {
  try {
    if (!/^https?:/.test(url)) return /^data:image\//.test(url) && url.length < 200000 ? url : null;
    const res = await session.defaultSession.fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(4000) });
    const type = res.headers.get('content-type') || '';
    const data = Buffer.from(await res.arrayBuffer());
    return res.ok && type.startsWith('image/') && data.length < 200000 ? `data:${type.split(';')[0]};base64,${data.toString('base64')}` : null;
  } catch { return null; }
}
const strip = (name, run) => ipcMain.on(name, (e, i) => {
  const shell = [...shells].find((s) => s.win.webContents === e.sender);
  if (shell) run(shell, i);
});
strip('fold', (shell) => { foldToolbar(); focusFront(shell); });
let muted = false; // never remembered: Perch always starts with other apps audible
strip('mute', (shell) => mute.set(!mute.isOn(), (on) => { muted = on; redraw(); }, (why) => dialog.showMessageBox(shell.win, {
  message: 'Other apps could not be muted', detail: why || 'The helper stopped unexpectedly.',
})));
const popupsBlocked = () => state.blockPopups !== false;
strip('popups', () => change({ blockPopups: !popupsBlocked() }));
const staying = () => state.holdPages === true;
strip('stay', () => change({ holdPages: !staying() }));
strip('overlay', (shell) => overlay.clear(front(shell).webContents));
// Sites whose chat is hidden, by host name.
const hostOf = (wc) => { try { return new URL(addressOf(wc)).hostname; } catch { return ''; } };
// Incognito covers the web page only; Messenger and YouTube stay signed in.
const isPage = (shell, wc) => shell.panes.some((p) => p.page.webContents === wc);
const isPrivate = (shell, wc) => !!shell.private && isPage(shell, wc);
let privateChat = []; // the same for incognito, never saved
const chatSites = (hidden) => (hidden ? privateChat : Array.isArray(state.chatOff) ? state.chatOff : []);
const chatOff = (shell, wc = front(shell).webContents) => chatSites(isPrivate(shell, wc)).includes(hostOf(wc));
// Each frame gets this as it arrives; streams often sit in frames of their own.
function wireChat(shell, wc) {
  const hide = () => { if (chatOff(shell, wc)) chat.apply(wc, true); };
  wc.on('dom-ready', hide);
  wc.on('did-frame-finish-load', hide);
  wc.on('frame-created', (_e, { frame }) => frame?.on('dom-ready', hide));
}
strip('chat', (shell) => {
  const wc = front(shell).webContents, host = hostOf(wc), hidden = isPrivate(shell, wc);
  if (!host) return;
  const off = !chatOff(shell);
  const list = off ? [...chatSites(hidden), host] : chatSites(hidden).filter((h) => h !== host);
  if (hidden) privateChat = list;
  change(hidden ? {} : { chatOff: list });
  for (const s of shells) for (const w of pagesOf(s)) if (hostOf(w) === host && isPrivate(s, w) === hidden && !asleep.has(w)) chat.apply(w, off);
});
strip('pin', () => {
  change({ onTop: !onTop() });
  for (const win of BaseWindow.getAllWindows()) float(win);
});
function historyItems() {
  const items = history.all().slice(0, 100).map((p, i) => ({
    id: 'history:' + i, label: p.title || p.url, pill: history.gameOf(p) && 'NBA - ' + history.gameOf(p), sub: new URL(p.url).hostname.replace(/^www\./, ''), icon: 'globe',
  }));
  return items.length ? [...items, { id: 'history-clear', label: 'Clear history', icon: 'trash', foot: true }]
    : [{ id: '', label: 'No pages yet', icon: 'clock-counter-clockwise', disabled: true }];
}
strip('menu', async (shell, m) => {
  if (m.refresh && !shell.menu) return;
  const items = m.kind === 'history' ? historyItems() : m.items;
  shell.menu = { items, center: Number(m.center) || 0, wide: m.kind === 'history', field: m.kind === 'screen' ? (shell.side === 'browser' ? addressOf(shell.page.webContents) : '') : null };
  const box = await boxOf(shell);
  if (shell.win.isDestroyed() || !shell.menu) return;
  shell.layout();
  box.webContents.send('open', { mode: 'menu', items, refresh: !!m.refresh, field: shell.menu.field });
  if (m.refresh) return;
  box.setVisible(true);
  box.webContents.focus();
});
// The red button closes the app with its last window.
strip('close', (shell) => {
  shell.win.once('closed', () => { if (!shells.size) app.quit(); });
  shell.win.close();
});
strip('sidebar', () => setSidebar(!state.sidebar));
strip('scores-open', (_shell, id) => { change({ scoresShut: scoresShut().includes(id) ? scoresShut().filter((l) => l !== id) : scores.known([...scoresShut(), id]) }); keepScores(); });
// Right-clicking a red dot takes it away.
strip('dot-menu', (shell, id) => Menu.buildFromTemplate([{ label: 'Mark as Read', click: () => {
  if (id === 'update') change({ updateSeen: update.now.version });
} }]).popup({ window: shell.win }));
strip('update', () => update.download(drawAll, !!state.updateByHand));
strip('scores-refresh', (_shell, id) => scores.load(id, drawAll));
strip('minimize', (shell) => shell.win.minimize());
strip('fill', fill);
strip('over', rise);
strip('side', (shell, id) => { if (id === shell.side) wake(front(shell).webContents); else show(shell, id); });
strip('wake', (shell, i) => { const pane = shell.panes[i]; if (pane) { select(shell, pane); wake(front(pane).webContents); } });
strip('side-menu', (shell, id) => {
  const site = siteOf(id);
  if (!site) return;
  const pane = id === 'messenger' ? shell.panes.find((p) => p.sides.messenger) : shell.pane, view = pane && viewOf(pane, id), sep = { type: 'separator' };
  Menu.buildFromTemplate([
    ...(id === 'messenger' && unread.any() ? [{ label: 'Mark as Read', click: () => unread.markRead(redraw) }, sep] : []),
    { label: 'Change Address\u2026', click: () => { if (id !== 'browser') return openBox(shell, 'site', site); show(shell, id); openBox(shell, 'address'); } },
    { label: 'Mute', type: 'checkbox', checked: isMuted(id), click: () => muteSite(id) },
    asleep.has(view?.webContents) ? { label: 'Load Again', click: () => wake(view.webContents) } : { label: 'Suspend', enabled: canSuspend(view), click: () => { if (shell.panes.includes(pane)) suspend(pane, id); } },
    ...(id === 'browser' ? [] : [sep, { label: 'Hide', click: () => { change({ hidden: [...hidden(), id] }); tidySites(); } }]),
    ...(site.url ? [{ label: 'Remove', click: () => { change({ sites: sites().filter((s) => s.id !== id) }); tidySites(); } }] : []),
  ]).popup({ window: shell.win });
});
strip('screens', setScreens);
strip('screen', (shell, i) => { select(shell, shell.panes[i]); focusFront(shell); });
strip('swap', (shell, [a, b]) => swap(shell, a, b));
strip('enlarge', enlarge);
strip('close-screen', (shell, i) => closeScreen(shell, shell.panes[i] || shell.pane));
strip('sound', (shell) => hear(shell, shell.held !== shell.pane && shell.pane));
strip('hear', (shell, i) => { closeBox(shell); hear(shell, shell.panes[i]); });
strip('screen-menu', (shell, i) => {
  const pane = shell.panes[i], held = pane && shell.held === pane;
  if (pane) Menu.buildFromTemplate([
    { label: 'Keep the Sound on This Screen', type: 'checkbox', checked: held, click: () => hear(shell, !held && pane) },
    { label: 'Close This Screen', click: () => closeScreen(shell, pane) },
  ]).popup({ window: shell.win });
});
strip('incognito', switchIncognito);
strip('settings', () => openSettings());
strip('tip', (shell, tip) => {
  if (!tip || !shell.win.isVisible()) return shell.tip?.hide();
  const png = Buffer.from(String(tip.image).split(',')[1] || '', 'base64');
  const image = nativeImage.createFromBuffer(png, { scaleFactor: tip.scale });
  if (image.isEmpty()) return;
  if (!shell.tip) {
    // Pages always cover drawings in their own window, so this is a window of
    // its own. It holds a picture, not a web page, so it costs no process.
    shell.tip = new BaseWindow({
      parent: shell.win, ...KIND, skipTaskbar: true, frame: false, transparent: true, hasShadow: false, focusable: false,
      resizable: false, roundedCorners: false, show: false,
    });
    shell.tip.setIgnoreMouseEvents(true);
    shell.tip.setContentView(new ImageView());
    float(shell.tip);
    if (shell.risen) shell.tip.setAlwaysOnTop(true, 'status', 1);
  }
  const b = shell.win.getBounds();
  const x = Math.round(Math.max(6, Math.min(tip.center - tip.width / 2, b.width - tip.width - 6)));
  shell.tip.setBounds({ x: b.x + x, y: b.y + shell.top + 4, width: tip.width, height: tip.height });
  shell.tip.contentView.setImage(image);
  shell.tip.showInactive();
});
const goingOn = (run) => (shell) => { run(front(shell).webContents); focusFront(shell); };
strip('home', (shell) => { shell.page.webContents.loadURL(home()).catch(() => {}); shell.page.webContents.focus(); });
strip('back', goingOn((wc) => wc.navigationHistory.goBack()));
strip('forward', goingOn((wc) => wc.navigationHistory.goForward()));
strip('reload', goingOn(reload));
strip('leave', (shell) => focusFront(shell));
strip('type', (shell, text) => {
  const url = toUrl(String(text));
  if (!url) return;
  if (shell.side !== 'browser') return goFrom.get(front(shell).webContents)?.(url);
  shell.page.webContents.loadURL(url).catch(() => {});
  shell.page.webContents.focus();
});
strip('ads', () => {
  change({ blockAds: state.blockAds === false });
  adblock.setEnabled(state.blockAds);
  for (const s of shells) for (const wc of pagesOf(s)) if (!asleep.has(wc)) wc.reload();
});
// Uses the icon the page names, else the site's usual /favicon.ico.
async function fillIcon(mark, named) {
  const icon = (named && await iconData(named)) || await iconData(new URL('/favicon.ico', mark.url).href);
  if (!icon || !bookmarks().includes(mark)) return;
  mark.icon = icon;
  change({});
}
// Gives back why it couldn't be added, if so.
function addBookmark(url, title, icon) {
  if (!/^https?:/.test(url)) return 'address';
  if (bookmarks().some((b) => b.url === url)) return 'have';
  if (bookmarks().length >= MAX_BOOKMARKS) return 'full';
  const mark = { url, title, icon: null, pinned: pinnedMarks().length < MAX_PINNED };
  change({ bookmarks: [...bookmarks(), mark] });
  fillIcon(mark, icon);
  return null;
}
strip('add', (shell) => {
  const wc = shell.page.webContents;
  const was = asleep.get(wc), url = was?.url || wc.getURL();
  addBookmark(url, was?.title || wc.getTitle() || hostOf(wc), shell.pane.icon);
});
strip('visit', (shell, i) => {
  const mark = bookmarks()[i];
  if (!mark) return;
  show(shell, 'browser');
  shell.page.webContents.loadURL(mark.url).catch(() => {});
  shell.page.webContents.focus();
});
const removeBookmark = (mark) => change({ bookmarks: bookmarks().filter((b) => b !== mark) });
strip('mark-menu', (shell, i) => {
  const mark = bookmarks()[i];
  if (mark) Menu.buildFromTemplate([{ label: 'Copy Link', click: () => clipboard.writeText(mark.url) }, { label: 'Remove Bookmark', click: () => removeBookmark(mark) }]).popup({ window: shell.win });
});

// ---------- memory and internet speed ----------

let memoryText = '';
let pingText = '';
// While they can be seen.
const lookedAt = (id) => !isHidden(id) && [...shells].some(({ win }) => win.isVisible() && !win.isMinimized());
function measurePing() {
  if (lookedAt('ping')) ping.ask((text) => {
    if (text === pingText) return;
    pingText = text;
    for (const { win } of shells) if (!win.isDestroyed()) win.webContents.send('ping', text);
  });
}
function countMemory() {
  if (!lookedAt('memory')) return;
  memory.ask((bytes) => {
    if (memory.text(bytes) === memoryText) return;
    memoryText = memory.text(bytes);
    for (const { win } of shells) if (!win.isDestroyed()) win.webContents.send('memory', memoryText);
  });
}

// ---------- settings window ----------

let settings = null;
// The toolbar's color with no theme picked: the page's own.
function siteColor(shell) {
  const color = shell?.pane.theme || (nativeTheme.shouldUseDarkColors ? '#202124' : '#ffffff');
  const [red, green, blue] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  return { color, dark: red * 0.299 + green * 0.587 + blue * 0.114 < 150 };
}
function drawSettings() {
  settings?.webContents.send('draw', { home: home(), start: state.start === 'home' ? 'home' : 'last', theme: themeOf(state.theme)?.id || 'site', themes: THEMES, icon: appicon.idOf(state.icon), icons: appicon.list(), ...toolbarChoices(), screens: last?.panes.length || 1, maxPinned: MAX_PINNED, marks: drawnMarks(), extensions: extensions.list(), sites: sites(), maxSites: sides.MOST, leagues: leagues(), allLeagues: scores.LEAGUES.map(({ id, name }) => ({ id, name })), sidebarSide: sidebarSide(),
    width: last ? last.win.getContentSize()[0] : 700, site: siteColor(last), canAdd: bookmarks().length < MAX_BOOKMARKS, update: update.now, memory: memoryText, ping: pingText }); // for the preview
}
function openSettings() {
  if (settings) return settings.show();
  settings = new BrowserWindow({
    width: 600, height: 720, minWidth: 360, minHeight: 320, minimizable: false, maximizable: false, fullscreenable: false, show: false,
    ...KIND, ...appicon.options(), title: 'Perch Settings', webPreferences: { preload: file('settings-preload.js') },
  });
  float(settings);
  wireKeys(settings.webContents, settings);
  settings.webContents.on('did-finish-load', () => { drawSettings(); settings.show(); });
  settings.on('closed', () => { settings = null; });
  lock(settings.webContents);
  settings.loadFile(file('settings.html'));
}
function dropSide(pane, id) {
  const { shell } = pane, view = pane.sides[id];
  if (pane.side === id) show(shell, 'browser', pane);
  delete pane.sides[id];
  shell.win.contentView.removeChildView(view);
  view.webContents.close();
}
// After what the switch holds changes. A hidden side is closed, not just out of sight.
function tidySites() {
  for (const s of shells) {
    for (const p of s.panes) for (const id of Object.keys(p.sides)) if (isHidden(id) || !siteOf(id)) dropSide(p, id);
    hush(s);
  }
  buildMenu(); // it names the sites
}
// Another site in Messenger's or YouTube's place. The old one is only hidden, so
// Settings can bring it back.
function replaceSite(shell, id, url) {
  if (sites().length >= sides.MOST) return false;
  closeBox(shell);
  const site = { id: 'site-' + Math.random().toString(36).slice(2, 10), name: sides.nameFor(url), icon: 'globe', url };
  change({ sites: sites().flatMap((s) => (s.id === id ? [site, s] : [s])), hidden: [...hidden(), id] });
  tidySites();
  show(shell, site.id);
  return true;
}
// An added site keeps its place, and a name or icon of the person's own.
function changeAddress(shell, id, text) {
  const url = toSite(text), old = siteOf(id);
  if (!url || !old) return false;
  if (!old.url && !sides.isOwn(id, url)) return replaceSite(shell, id, url);
  closeBox(shell);
  if (!old.url) change({ sites: sites().map((s) => (s.id === id ? { ...s, start: url } : s)) });
  else change({ sites: sites().map((s) => (s.id !== id ? s : { ...s, url, name: s.name === sides.nameFor(old.url) ? sides.nameFor(url) : s.name, icon: s.icon.endsWith('-logo') ? 'globe' : s.icon })) });
  for (const s of shells) for (const p of s.panes) if (p.sides[id]) {
    const shown = p.side === id;
    dropSide(p, id);
    if (shown) show(s, id, p);
  }
  tidySites();
  show(shell, id);
  return true;
}
const fromSettings = (e) => !!settings && e.sender === settings.webContents;
ipcMain.handle('apply-settings', (e, v) => {
  if (!fromSettings(e)) return null;
  const url = toSite(String(v.home));
  if (!url) return null;
  const twitchChanged = !!v.blockTwitchAds !== !!state.blockTwitchAds;
  change({ home: url, start: v.start === 'home' ? 'home' : 'last', theme: themeOf(v.theme)?.id || 'site', icon: appicon.idOf(v.icon),
    unpinned: placedIn(v.unpinned, ACTIONS), hidden: placedIn(v.hidden, HIDEABLE), groupActions: !!v.groupActions, groupMarks: v.groupMarks !== false, windowButtons: v.windowButtons !== false, twoRows: !!v.twoRows, videoInWindow: !!v.videoInWindow, blockTwitchAds: !!v.blockTwitchAds, updateByHand: !!v.updateByHand,
    sites: sides.list(v.sites), leagues: scores.known(Array.isArray(v.leagues) ? v.leagues : []), sidebarSide: String(v.sidebarSide),
    bookmarks: bookmarks().map((b) => Object.assign(b, { pinned: !!v.pinnedMarks?.includes(b.url) })) });
  appicon.use(state.icon, BrowserWindow.getAllWindows());
  twitch.setEnabled(!!state.blockTwitchAds);
  if (twitchChanged) for (const s of shells) for (const wc of pagesOf(s)) if (twitch.isTwitch(hostOf(wc)) && !asleep.has(wc)) wc.reload();
  tidySites();
  if (state.sidebar && isHidden('sidebar')) setSidebar(false);
  makeRoom();
  keepScores();
  listenForMessages().catch(console.error);
  for (const s of shells) s.paint();
  return url;
});
// The address and name of a site someone wants in the switch, or null.
ipcMain.handle('read-site', (e, text) => { const url = fromSettings(e) && toSite(String(text)); return url ? { url, name: sides.nameFor(url) } : null; });
ipcMain.on('open-store', (e) => { if (fromSettings(e)) openWindow(extensions.STORE); });
ipcMain.on('extension-options', (e, id) => {
  const page = fromSettings(e) && extensions.list().find((x) => x.id === id)?.options;
  if (page) openWindow(page);
});
ipcMain.on('remove-extension', (e, id) => { if (fromSettings(e)) extensions.remove(id).catch(console.error); });
ipcMain.handle('add-mark', (e, text) => {
  const url = fromSettings(e) && toSite(String(text));
  if (!url) return 'address';
  const { href } = new URL(url); // as the browser writes it, so the same page isn't added twice
  return addBookmark(href, href.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''));
});
ipcMain.on('remove-mark', (e, i) => { if (fromSettings(e) && bookmarks()[i]) removeBookmark(bookmarks()[i]); });

// ---------- shortcuts ----------

const shellOf = (win) => [...shells].find((s) => s.win === win);
function target() {
  const win = BrowserWindow.getFocusedWindow() || last?.win;
  if (win && win === settings) return { win, shell: null, wc: null };
  return win && { win, shell: shellOf(win), wc: front(shellOf(win))?.webContents || win.webContents };
}
const zoom = (t, by) => t.wc.setZoomLevel(by ? Math.max(-7, Math.min(9, t.wc.getZoomLevel() + by)) : 0);
// "Cmd" stands for Ctrl on Windows.
const COMMANDS = {
  address: ['Open Address Box', 'Cmd+L', (t) => { if (t.shell && !hasField(t.shell)) show(t.shell, 'browser'); openBox(t.shell, 'address'); }],
  find: ['Find on Page', 'Cmd+F', (t) => openBox(t.shell, 'find')],
  back: ['Back', 'Cmd+[', (t) => t.wc.navigationHistory.goBack()],
  forward: ['Forward', 'Cmd+]', (t) => t.wc.navigationHistory.goForward()],
  home: ['Home', 'Shift+Cmd+H', (t) => { show(t.shell, 'browser'); t.shell.page.webContents.loadURL(home()).catch(() => {}); }],
  settings: ['Settings…', 'Cmd+,', () => openSettings()],
  reload: ['Reload', 'Cmd+R', (t) => reload(t.wc)],
  zoomIn: ['Zoom In', 'Cmd+=', (t) => zoom(t, 0.5)],
  zoomOut: ['Zoom Out', 'Cmd+-', (t) => zoom(t, -0.5)],
  zoomReset: ['Actual Size', 'Cmd+0', (t) => zoom(t, 0)],
  print: ['Print…', 'Cmd+P', (t) => t.wc.print()],
  tools: ['Developer Tools', 'Alt+Cmd+I', (t) => t.wc.openDevTools({ mode: 'detach' })],
  toolbar: ['Show or Hide Toolbar', 'Shift+Cmd+B', foldToolbar],
  close: ['Close Screen or Window', 'Cmd+W', (t) => (t.shell?.panes.length > 1 ? closeScreen(t.shell, t.shell.pane) : t.win.close())],
  closeWindow: ['Close Window', 'Shift+Cmd+W', (t) => t.win.close()],
};
// Screens and the switch go by number: Cmd+1 to 4, and Option+Cmd (on Windows, Alt) + 1 to 9.
const SITE_KEYS = MAC ? 'Alt+Cmd+' : 'Alt+';
const switchable = () => sites().filter((s) => !isHidden(s.id)).slice(0, 9);
function byNumber(shell, n, isSite) {
  const it = isSite ? switchable()[n - 1]?.id : shell?.panes.length > 1 && shell.panes[n - 1];
  if (!shell || !it) return false;
  if (isSite) show(shell, it); else select(shell, it);
  return true;
}
const allowed = (id, t) => t.win !== settings || ['close', 'closeWindow', 'settings', 'toolbar'].includes(id);
// The window is a panel, which can take keys while another app owns the menu
// bar, so shortcuts are read here as well as from the menu.
function wireKeys(wc, win) {
  wc.on('before-input-event', (e, i) => {
    if (i.type !== 'keyDown') return;
    const page = !MAC && i.alt && !i.control && !i.shift && front(shellOf(win))?.webContents;
    if (page && i.key === 'ArrowLeft') { e.preventDefault(); return page.navigationHistory.goBack(); }
    if (page && i.key === 'ArrowRight') { e.preventDefault(); return page.navigationHistory.goForward(); }
    const digit = /^Digit([1-9])$/.exec(i.code)?.[1], isSite = i.alt && (MAC ? i.meta : !i.control);
    if (digit && isSite && !i.shift && (!MAC || !i.control)) { if (byNumber(shellOf(win), digit, true)) e.preventDefault(); return; }
    if (MAC ? !i.meta || i.control : !i.control || i.meta) return;
    if (digit && !i.alt && !i.shift) { if (byNumber(shellOf(win), digit, false)) e.preventDefault(); return; }
    const key = i.shift ? (i.alt ? '' : 'Shift+Cmd+' + i.code.replace('Key', '')) : i.alt ? (i.code === 'KeyI' ? 'Alt+Cmd+I' : '') : 'Cmd+' + i.key.toUpperCase();
    if (key === 'Cmd+N') { e.preventDefault(); return void openWindow(home()); }
    const id = Object.keys(COMMANDS).find((c) => COMMANDS[c][1] === key);
    if (!id || !allowed(id, { win })) return;
    const cmd = COMMANDS[id];
    e.preventDefault();
    if (id === 'close' && i.isAutoRepeat) return; // held down, it would close every screen and then the window
    const shell = shellOf(win);
    cmd[2]({ win, shell, wc: front(shell)?.webContents || win.webContents });
  });
}
function buildMenu() {
  const item = (id) => {
    const [label, accelerator, run] = COMMANDS[id];
    return { label, accelerator: accelerator.replace('Cmd', 'CmdOrCtrl'), click: () => { const t = target(); if (t && allowed(id, t)) run(t); } };
  };
  const numbered = (label, keys, n, isSite) => ({ label, accelerator: keys.replace('Cmd', 'CmdOrCtrl'), click: () => byNumber(target()?.shell, n, isSite) });
  const sep = { type: 'separator' };
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Perch', submenu: [{ role: 'about' }, sep, item('settings'), sep,
      { label: 'Show or Hide', accelerator: TOGGLE, registerAccelerator: false, click: toggle },
      sep, { role: 'quit' }] },
    { label: 'File', submenu: [
      { label: 'New Window', accelerator: 'CmdOrCtrl+N', click: () => openWindow(home()) },
      item('address'), item('print'), item('close'), item('closeWindow')] },
    { role: 'editMenu' },
    { label: 'View', submenu: [item('back'), item('forward'), item('home'), item('reload'), sep, item('find'), sep,
      item('toolbar'), sep,
      ...switchable().map((s, i) => numbered('Show ' + s.name, SITE_KEYS + (i + 1), i + 1, true)), sep,
      ...[1, 2, 3, 4].map((n) => numbered('Select Screen ' + n, 'Cmd+' + n, n, false)), sep,
      item('zoomIn'), item('zoomOut'), item('zoomReset'), sep, item('tools')] },
  ]));
}

// ---------- behaviour of web pages ----------

function wirePage(wc, win) {
  wireKeys(wc, win);
  wc.on('did-start-navigation', (d) => { if (d.isMainFrame) roused(wc); });
  // A press inside a screen selects it. Not its focus, which a page can take by itself.
  wc.on('before-mouse-event', (_e, m) => { const pane = m.type === 'mouseDown' && paneOf(wc); if (pane) select(pane.shell, pane); });
  // Whether the page lock keeps the page here. If that isn't known yet it does, and `go` follows once it may.
  const isHeld = (url, go) => {
    const may = !staying() || !shellOf(win) || !isPage(shellOf(win), wc) || stay.mayGo(wc, url);
    if (may !== true && may) may.then((yes) => { if (yes && !wc.isDestroyed()) go(); });
    return may !== true;
  };
  const load = (url) => wc.loadURL(url).catch(() => {});
  wc.setWindowOpenHandler(({ url, disposition }) => {
    if (popupsBlocked() && !popups.isSignIn(url)) {
      const follow = () => popups.follow(wc, url);
      if (!isHeld(url, follow)) follow();
      return { action: 'deny' };
    }
    // Real pop-ups (sign-in windows) must stay linked to the page that opened them.
    if (disposition === 'new-window') {
      return { action: 'allow', overrideBrowserWindowOptions: { fullscreenable: false, alwaysOnTop: onTop(), autoHideMenuBar: true } };
    }
    if (/^https?:/.test(url)) {
      if (disposition === 'background-tab') openWindow(url, shellOf(win)?.private);
      else if (!isHeld(url, () => load(url))) load(url);
    }
    return { action: 'deny' };
  });
  wc.on('will-navigate', (d) => { if ((!shellOf(win) || isPage(shellOf(win), wc)) && popupsBlocked() && popups.isHijack(wc, d)) d.preventDefault(); });
  wc.on('will-navigate', (d) => { if (d.isMainFrame && !d.defaultPrevented && isHeld(d.url, () => load(d.url))) d.preventDefault(); });
  stay.watch(wc);
  wc.on('did-create-window', (child) => { float(child); wirePage(child.webContents, child); });
  wc.on('did-fail-load', (_e, code, why, url, isMain) => {
    if (isMain && code !== -3) wc.loadFile(file('error.html'), { query: { url, why } }).catch(() => {});
  });
  wc.on('will-prevent-unload', (e) => {
    const leave = dialog.showMessageBoxSync(win, {
      message: 'Leave this page?', detail: 'Changes you made may not be saved.',
      buttons: ['Leave', 'Stay'], defaultId: 0, cancelId: 1,
    }) === 0;
    if (leave) e.preventDefault();
  });
  wc.on('context-menu', (_e, p) => {
    const m = [];
    for (const word of p.dictionarySuggestions) m.push({ label: word, click: () => wc.replaceMisspelling(word) });
    if (m.length) m.push({ type: 'separator' });
    if (/^https?:/.test(p.linkURL)) m.push(
      { label: 'Open Link in New Window', click: () => openWindow(p.linkURL, shellOf(win)?.private) },
      { label: 'Copy Link', click: () => clipboard.writeText(p.linkURL) }, { type: 'separator' });
    if (p.mediaType === 'image' && p.hasImageContents) m.push(
      { label: 'Copy Image', click: () => wc.copyImageAt(p.x, p.y) },
      { label: 'Save Image…', click: () => wc.downloadURL(p.srcURL) }, { type: 'separator' });
    if (p.isEditable) m.push({ role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' });
    else if (p.selectionText) m.push({ role: 'copy' });
    else m.push(
      { label: 'Back', enabled: wc.navigationHistory.canGoBack(), click: () => wc.navigationHistory.goBack() },
      { label: 'Forward', enabled: wc.navigationHistory.canGoForward(), click: () => wc.navigationHistory.goForward() },
      { label: 'Reload', click: () => wc.reload() });
    const added = shellOf(win)?.private && isPrivate(shellOf(win), wc) ? [] : extensions.menuItems(wc, p);
    if (added.length) m.push({ type: 'separator' }, ...added);
    m.push({ type: 'separator' }, { label: 'Inspect', click: () => wc.inspectElement(p.x, p.y) });
    Menu.buildFromTemplate(m).popup({ window: win });
  });
}

// Electron allows every permission unless told otherwise. Ask, like Chrome does.
const HARMLESS = new Set(['fullscreen', 'pointerLock', 'clipboard-sanitized-write']);
const ASK = {
  media: 'use your camera or microphone', geolocation: 'know your location',
  notifications: 'show notifications', 'clipboard-read': 'read your clipboard',
  openExternal: 'open another app',
};
const originOf = (url) => { try { return new URL(url).origin; } catch { return ''; } };
function wirePermissions(ses) {
  const answers = new Map(); // until Perch quits
  const keyOf = (permission, origin, d) => [origin, permission,
    permission === 'media' ? [...(d.mediaTypes || [])].sort().join() : d.externalURL || ''].join('|');
  ses.setPermissionCheckHandler((_wc, permission, origin) => HARMLESS.has(permission) ||
    [...answers].some(([k, yes]) => yes && k.startsWith(`${originOf(origin)}|${permission}|`)));
  ses.setPermissionRequestHandler(async (wc, permission, done, d) => {
    if (HARMLESS.has(permission)) return done(true);
    if (!ASK[permission]) return done(false);
    const origin = originOf(d.securityOrigin || d.requestingUrl || wc.getURL());
    const key = keyOf(permission, origin, d);
    if (!answers.has(key)) {
      const win = paneOf(wc)?.shell.win || BrowserWindow.fromWebContents(wc);
      const options = {
        message: `Allow ${origin} to ${ASK[permission]}?`, detail: d.externalURL || '',
        buttons: ['Allow', 'Block'], defaultId: 1, cancelId: 1,
      };
      const { response } = await (win ? dialog.showMessageBox(win, options) : dialog.showMessageBox(options));
      answers.set(key, response === 0);
    }
    let yes = answers.get(key);
    if (yes && MAC && permission === 'media') {
      for (const t of d.mediaTypes || []) {
        yes = yes && await systemPreferences.askForMediaAccess(t === 'video' ? 'camera' : 'microphone');
      }
    }
    done(yes);
  });
}

// ---------- start ----------

// Electron's own error box freezes every window until it is dismissed.
process.on('uncaughtException', (e) => {
  console.error(e);
  if (last && !last.win.isDestroyed()) dialog.showMessageBox(last.win, { message: 'Something went wrong in Perch', detail: e.message });
});

const bring = (win) => { if (win.isMinimized()) win.restore(); win.show(); };
const reveal = () => { if (app.isReady()) last ? bring(last.win) : openWindow(); };
app.on('second-instance', reveal);
app.on('activate', reveal);
app.on('window-all-closed', () => { if (!MAC) app.quit(); }); // a Mac app stays in the Dock
app.on('before-quit', () => { if (last) remember(last); writeState(); history.flush(); });
app.whenReady().then(async () => {
  readState();
  unread.start(state.messagesRead, (n) => { state.messagesRead = n; writeState(); });
  appicon.use(state.icon, []);
  buildMenu();
  wirePermissions(session.defaultSession);
  signin.join(session.defaultSession);
  downloads.watch(session.defaultSession);
  if (!globalShortcut.register(TOGGLE, toggle)) console.error(`${TOGGLE} is taken by another app`);
  let popupUsed = 0; // when an extension's pop-up was last open
  const extensionPage = (url) => {
    const shell = last && !last.private ? last : [...shells].find((s) => !s.private);
    if (!popupsBlocked() || !shell) return openWindow(url || home());
    if (url && Date.now() - popupUsed < 1500) shell.page.webContents.loadURL(url).catch(() => {});
    return shell;
  };
  twitch.setEnabled(!!state.blockTwitchAds);
  await Promise.all([adblock.start(state.blockAds !== false), extensions.start({
    // Perch has no tabs, so an extension's new tab is a new window. While those
    // are blocked it uses this window if asked for from the extension's own
    // pop-up (its settings, say), and is ignored otherwise (welcome pages).
    createTab: async (d) => { const s = extensionPage(d.url); return [s.page.webContents, s.win]; },
    selectTab: (wc) => {
      const shell = !telling && [...shells].find((s) => pagesOf(s).includes(wc));
      if (!shell) return;
      const pane = paneOf(wc);
      select(shell, pane);
      show(shell, Object.keys(pane.sides).find((id) => pane.sides[id].webContents === wc) || 'browser');
      shell.win.show();
    },
    removeTab: (wc) => {
      const pane = paneOf(wc);
      if (!pane || pane.page.webContents !== wc) return;
      if (pane.shell.panes.length === 1) return pane.shell.win.close();
      closePane(pane);
      settle(pane.shell);
    },
    createWindow: async (d) => extensionPage([d.url].flat()[0]).win,
    removeWindow: (win) => { if (!win.isDestroyed() && shellOf(win)) win.close(); },
  }, async (name, detail, icon) => {
    const options = { message: `Add "${name}" to Perch?`, detail, icon, buttons: ['Add', 'Cancel'], defaultId: 0, cancelId: 1 };
    return (await (last ? dialog.showMessageBox(last.win, options) : dialog.showMessageBox(options))).response === 0;
  }, () => setImmediate(redraw)).catch((e) => console.error('Extensions:', e))]);
  extensions.onPopup((popup) => {
    if (!popup.browserWindow) return;
    float(popup.browserWindow);
    popupUsed = Infinity;
    popup.browserWindow.once('closed', () => { popupUsed = Date.now(); });
  });
  if (!last) openWindow();
  keepScores();
  countMemory();
  setInterval(countMemory, 2000);
  measurePing();
  setInterval(measurePing, 3000);
  install.tidy();
  update.check(drawAll);
  setInterval(() => update.check(drawAll), 6 * 60 * 60 * 1000);
  setTimeout(() => listenForMessages().catch(console.error), 4000); // after the page has had its start
  // Extensions a new copy comes with. One that fails (no internet, say) stays on
  // the list and is tried again at the next launch.
  for (const id of state.toAdd || []) {
    extensions.add(id).then(() => change({ toAdd: state.toAdd.filter((x) => x !== id) }), (e) => console.error('Extension:', id, e));
  }
});
