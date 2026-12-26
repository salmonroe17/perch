const { app, BaseWindow, BrowserWindow, ImageView, WebContentsView, Menu, clipboard, dialog, globalShortcut,
  ipcMain, nativeImage, nativeTheme, screen, session, systemPreferences } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { toUrl, toSite } = require('./address');
const adblock = require('./adblock');
const appicon = require('./appicon');
const mute = require('./mute');
const chat = require('./chat');
const downloads = require('./downloads');
const extensions = require('./extensions');
const history = require('./history');
const popups = require('./popups');
const signin = require('./signin');
const scores = require('./scores');
const sides = require('./sides');
const { THEMES, themeOf } = require('./themes');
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
const ACTIONS = ['reload', 'home', 'pin', 'sidebar', 'mute', 'ads', 'popups', 'chat', 'history', 'incognito']; // buttons that can move into a dropdown
const HIDEABLE = ['messenger', 'youtube', 'back', 'forward', 'url', ...ACTIONS, 'bookmarks', 'add', 'update', 'settings'];
const ADDED = /^(ext:[a-p]{32}|site-[a-z0-9]{1,16})$/; // extensions and added sites are placed like the other buttons
const placedIn = (list, known) => (Array.isArray(list) ? [...known.filter((id) => list.includes(id)), ...new Set(list.filter((id) => ADDED.test(id)))] : []);
const BOX = { width: 584, height: 68 };
const MENU = { width: 264, wide: 440, row: 34, around: 36, most: 12 }; // sizes from box.html
const file = (name) => path.join(__dirname, name);

if (process.env.PERCH_DATA) app.setPath('userData', process.env.PERCH_DATA); // tests
if (!app.requestSingleInstanceLock()) app.exit();
if (!MAC) app.setAppUserModelId('ca.dezc.perch');

// Don't keep an empty page process waiting in memory.
app.commandLine.appendSwitch('disable-features', 'SpareRendererForSitePerProcess');

// Look like plain Chrome, so sites don't serve a cut-down page.
app.userAgentFallback = app.userAgentFallback.replace(/ (Electron|perch)\/\S+/gi, '');

const shells = new Set(); // { win, page, box }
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
const isFilled = (win) => (MAC ? win.isSimpleFullScreen() : win.isMaximized());
function fill(shell) {
  const { win } = shell, on = !isFilled(win);
  if (MAC) win.setSimpleFullScreen(on);
  else if (on) win.maximize();
  else win.unmaximize();
  if (!on) { shell.risen = false; float(win); if (shell.tip) float(shell.tip); }
  shell.layout();
  shell.draw();
}
function remember(shell) {
  if (shell !== last || shell.win.isDestroyed()) return;
  if (!isFilled(shell.win) && !shell.win.isMinimized()) state.bounds = shell.win.getBounds();
  const url = shell.page.webContents.getURL();
  if (!shell.private && /^https?:/.test(url)) state.url = url;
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
  on = !!on && isFilled(shell.win);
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

// The web page itself. A window gets a new one when incognito is switched.
function newPage(shell) {
  const { win } = shell;
  const page = new WebContentsView(shell.private ? { webPreferences: { session: shell.private } } : {});
  const wc = page.webContents;
  shell.page = page;
  shell.icon = shell.theme = null;
  const hidden = !!shell.private; // fixed now: the window can switch before this page is gone
  win.contentView.addChildView(page);
  if (shell.box) win.contentView.addChildView(shell.box); // back on top
  if (!shell.private) selectFront(shell, wc);
  wc.on('did-change-theme-color', (_e, color) => { shell.theme = color; shell.paint(); });
  wc.on('page-favicon-updated', (_e, urls) => {
    shell.icon = urls[0];
    const mark = bookmarks().find((b) => !b.icon && b.url === wc.getURL());
    if (mark) fillIcon(mark, shell.icon);
  });
  wc.on('did-start-navigation', (d) => { if (d.isMainFrame && !d.isSameDocument) shell.icon = null; });
  wireChat(shell, wc);
  wc.on('page-title-updated', (_e, title) => {
    win.setTitle(title);
    if (!hidden) history.name(wc.getURL(), title);
  });
  const arrived = (url, title) => {
    if (shell.page !== page) return; // the page being replaced
    if (!hidden) { history.add(url, title); history.lookForGame(wc, url).catch(console.error); }
    remember(shell);
    shell.draw();
  };
  wc.on('did-navigate', (_e, url) => arrived(url)); // its title comes later
  wc.on('did-navigate-in-page', (_e, url, isMain) => { if (isMain) arrived(url, wc.getTitle()); });
  // Full-screen video fills this window rather than the whole display.
  wc.on('enter-html-full-screen', () => { if (shell.page === page) { shell.full = true; shell.layout(); } });
  wc.on('leave-html-full-screen', () => { if (shell.page === page) { shell.full = false; shell.layout(); } });
  wirePage(wc, win);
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
  const old = shell.page;
  // Going private keeps the page; coming back returns to the last normal one.
  const url = shell.private ? shell.before : addressOf(old.webContents);
  shell.before = url;
  shell.private = shell.private ? null : startPrivate();
  shell.full = false;
  closeBox(shell);
  newPage(shell);
  shell.layout();
  shell.paint();
  shell.win.contentView.removeChildView(old);
  old.webContents.close();
  tidyPrivate();
  shell.page.webContents.loadURL(/^https?:/.test(url) ? url : home()).catch(() => {});
  shell.page.webContents.focus();
}

// ---------- Messenger, YouTube and added sites, beside the web page ----------

const sites = () => sides.list(state.sites);
const siteOf = (id) => sites().find((s) => s.id === id);
const front = (shell) => (shell && (shell.sides[shell.side] || shell.page));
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
const pagesOf = (shell) => [shell.page, ...Object.values(shell.sides)].map((v) => v.webContents);
function show(shell, side) {
  if (!shell || shell.side === side || !siteOf(side)) return;
  closeBox(shell);
  if (side !== 'browser') shell.sides[side] ||= newSide(shell, sides.open(siteOf(side))); // made on first use
  shell.full = false;
  front(shell).setVisible(false); // it goes on playing, but isn't drawn
  shell.side = side;
  shell.layout();
  front(shell).setVisible(true);
  selectFront(shell);
  shell.draw();
  front(shell).webContents.focus();
}
// Once signed in, one window keeps Messenger loaded, or no message would be noticed.
async function listenForMessages() {
  if (isHidden('messenger') || [...shells].some((s) => s.sides.messenger) || !(await sides.messenger.signedIn(session.defaultSession.cookies))) return;
  const shell = last;
  if (shell && !shell.win.isDestroyed() && ![...shells].some((s) => s.sides.messenger)) shell.sides.messenger = newSide(shell, sides.messenger);
}
function newSide(shell, site) {
  const view = new WebContentsView();
  const wc = view.webContents;
  view.setVisible(false); // until it is switched to
  view.setBounds(front(shell).getBounds());
  shell.win.contentView.addChildView(view);
  if (shell.box) shell.win.contentView.addChildView(shell.box); // back on top
  wirePage(wc, shell.win);
  selectFront(shell, wc);
  if (site.isNew) unread.watch(wc, site.isNew, redraw); // a red dot on the switch, in every window
  const is = (test, url) => { const u = sides.parse(url); return !!u && !!test?.(u); };
  const leave = (url) => {
    const to = /^https?:/.test(url) && site.real(sides.parse(url));
    if (!to || adblock.isAd(to, wc.getURL())) return;
    show(shell, 'browser');
    shell.page.webContents.loadURL(to).catch(() => {});
  };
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
    if (is(site.belongs, url)) return shell.draw();
    wc.navigationHistory.goBack();
    leave(url);
  });
  wc.on('did-navigate', async (_e, url) => {
    shell.draw();
    if (await site.astray?.(sides.parse(url), wc.session.cookies)) wc.loadURL(site.home).catch(() => {});
  });
  wc.on('dom-ready', () => { if (is(site.styled, wc.getURL())) wc.insertCSS(site.css).catch(() => {}); });
  wireChat(shell, wc);
  wc.on('enter-html-full-screen', () => { shell.full = true; shell.layout(); });
  wc.on('leave-html-full-screen', () => { shell.full = false; shell.layout(); });
  wc.loadURL(site.home).catch(() => {});
  return view;
}

// ---------- sidebar ----------

const sidebarSide = () => (['left', 'bottom'].includes(state.sidebarSide) ? state.sidebarSide : 'right');
const leastWidth = () => (state.sidebar && sidebarSide() !== 'bottom' ? 360 + SIDEBAR : 360);
const leastHeight = () => (state.sidebar && sidebarSide() === 'bottom' ? 160 + SIDEBAR_LOW : 160);
// Windows too small for the sidebar grow.
function makeRoom() {
  for (const { win } of shells) {
    win.setMinimumSize(leastWidth(), leastHeight());
    const b = win.getBounds(), width = Math.max(b.width, leastWidth()), height = Math.max(b.height, leastHeight());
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
  bounds.width = Math.max(bounds.width, leastWidth());
  bounds.height = Math.max(bounds.height, leastHeight());
  const win = new BrowserWindow({
    ...bounds, minWidth: leastWidth(), minHeight: leastHeight(), show: false,
    webPreferences: { preload: file('strip-preload.js'), sandbox: false } /* our own page; the preload needs a module */,
    ...KIND, ...appicon.options(), frame: false, fullscreenable: false, title: 'Perch',
  });
  float(win);
  const shell = { win, page: null, sides: {}, side: 'browser', private: ses, box: null, menu: null, full: false, top: null, theme: null, icon: null };
  shells.add(shell);
  last = shell;

  let settle;
  // The page slides, and is resized only once, so a playing video stays smooth.
  const layout = (slide) => {
    const [w, h] = win.getContentSize();
    const top = shell.full ? 0 : stripHeight() + (state.toolbar !== false ? toolbarHeight() : 0);
    const side = state.sidebar && !shell.full && sidebarSide();
    const x = side === 'left' ? SIDEBAR : 0, width = w - (side && side !== 'bottom' ? SIDEBAR : 0), bottom = h - (side === 'bottom' ? SIDEBAR_LOW : 0); // for the page
    const place = [x, width, bottom].join();
    if (slide && top === shell.top && place === shell.place) return;
    clearTimeout(settle);
    if (slide && top !== shell.top && !systemPreferences.getAnimationSettings().prefersReducedMotion) {
      const height = bottom - Math.min(top, shell.top);
      front(shell).setBounds({ x, y: shell.top, width, height });
      front(shell).setBounds({ x, y: top, width, height }, { animate: { duration: SLIDE, easing: 'ease-in-out' } });
      settle = setTimeout(() => { if (!win.isDestroyed()) layout(); }, SLIDE + 20);
    } else front(shell).setBounds({ x, y: top, width, height: bottom - top });
    shell.top = top;
    shell.place = place;
    if (shell.menu) {
      const width = Math.min(shell.menu.wide ? MENU.wide : MENU.width, w), height = Math.min(Math.min(shell.menu.items.length, MENU.most) * MENU.row + MENU.around, h - top);
      return shell.box.setBounds({ x: Math.round(Math.max(0, Math.min(shell.menu.center - width / 2, w - width))), y: top, width, height });
    }
    const bw = Math.min(BOX.width, w);
    shell.box?.setBounds({ x: Math.round((w - bw) / 2), y: top, width: bw, height: BOX.height });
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
      open: state.toolbar !== false, strip: stripHeight(), bar: toolbarHeight(), ads: state.blockAds !== false, muted, chatOff: chatOff(shell), onTop: onTop(), filled: isFilled(win), ...toolbarChoices(), theme: themeOf(state.theme)?.css || null, popupsBlocked: popupsBlocked(), tab: front(shell).webContents.id, side: shell.side, sites: sites(), unread: unread.any(), sidebarOn: !!state.sidebar, sidebar: !!state.sidebar && !shell.full, sidebarSide: sidebarSide(), scoresShut: scoresShut(), scores: scores.list(leagues()), update: { ...update.now, seen: update.now.version === state.updateSeen }, extensions: seenByExtensions(shell) ? extensions.ids() : [], incognito: !!shell.private, dark: shell.dark,
      address: addressOf(shell.page.webContents),
      canBack: front(shell).webContents.navigationHistory.canGoBack(), canForward: front(shell).webContents.navigationHistory.canGoForward(),
      marks: drawnMarks(), canAdd: bookmarks().length < MAX_BOOKMARKS,
    });
  };
  win.webContents.on('did-finish-load', shell.draw);
  newPage(shell);
  layout();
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
    (shell.box?.getVisible() ? shell.box : front(shell)).webContents.focus();
  });
  win.on('closed', () => {
    nativeTheme.off('updated', paint);
    shells.delete(shell);
    if (last === shell) last = [...shells].at(-1) || null;
    shell.page.webContents?.close();
    for (const view of Object.values(shell.sides)) view.webContents?.close();
    if (shells.size) listenForMessages().catch(console.error);
    tidyPrivate();
    clearTimeout(settle);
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
  shell.page.webContents.loadURL(url || (state.start !== 'home' && state.url) || home()).catch(() => {});
  win.show();
  shell.page.webContents.focus();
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
async function openBox(shell, mode) {
  if (!shell) return;
  if (mode === 'address' && !isHidden('url') && state.toolbar !== false && !shell.full) {
    closeBox(shell);
    shell.win.webContents.focus();
    shell.win.webContents.send('type');
    return;
  }
  if (shell.menu) closeBox(shell);
  const box = await boxOf(shell);
  if (shell.win.isDestroyed()) return;
  box.setVisible(true);
  box.webContents.focus();
  box.webContents.send('open', { mode, value: mode === 'address' ? addressOf(shell.page.webContents) : '' });
}
function closeBox(shell, leaveFocus) {
  if (!shell || shell.win.isDestroyed()) return;
  if (shell.menu) {
    shell.menu = null;
    shell.box.setVisible(false);
    shell.layout();
    shell.win.webContents.send('menu-closed');
    if (!leaveFocus) front(shell).webContents.focus();
    return;
  }
  front(shell).webContents.stopFindInPage('keepSelection');
  shell.box?.setVisible(false);
  front(shell).webContents.focus();
}
const fromBox = (e) => [...shells].find((s) => s.box?.webContents === e.sender);
ipcMain.on('go', (e, text) => {
  const shell = fromBox(e);
  const url = shell && toUrl(String(text));
  if (!url) return;
  closeBox(shell);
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
  if (!stay) closeBox(shell, id === 'history');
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
const toolbarChoices = () => ({ unpinned: unpinned(), hidden: hidden(), groupActions: !!state.groupActions, groupMarks: state.groupMarks !== false, windowButtons: state.windowButtons !== false, twoRows: !!state.twoRows });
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
strip('fold', (shell) => { foldToolbar(); front(shell).webContents.focus(); });
let muted = false; // never remembered: Perch always starts with other apps audible
strip('mute', (shell) => mute.set(!mute.isOn(), (on) => { muted = on; redraw(); }, (why) => dialog.showMessageBox(shell.win, {
  message: 'Other apps could not be muted', detail: why || 'The helper stopped unexpectedly.',
})));
const popupsBlocked = () => state.blockPopups !== false;
strip('popups', () => change({ blockPopups: !popupsBlocked() }));
// Sites whose chat is hidden, by host name.
const hostOf = (wc) => { try { return new URL(addressOf(wc)).hostname; } catch { return ''; } };
// Incognito covers the web page only; Messenger and YouTube stay signed in.
const isPrivate = (shell, wc) => !!shell.private && wc === shell.page.webContents;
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
  for (const s of shells) for (const w of pagesOf(s)) if (hostOf(w) === host && isPrivate(s, w) === hidden) chat.apply(w, off);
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
  shell.menu = { items, center: Number(m.center) || 0, wide: m.kind === 'history' };
  const box = await boxOf(shell);
  if (shell.win.isDestroyed() || !shell.menu) return;
  shell.layout();
  box.webContents.send('open', { mode: 'menu', items, refresh: !!m.refresh });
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
  if (id === 'messenger') unread.markRead(redraw);
  else if (id === 'update') change({ updateSeen: update.now.version });
} }]).popup({ window: shell.win }));
strip('update', () => update.download(drawAll));
strip('scores-refresh', (_shell, id) => scores.load(id, drawAll));
strip('minimize', (shell) => shell.win.minimize());
strip('fill', fill);
strip('over', rise);
strip('side', show);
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
strip('home', (shell) => { shell.page.webContents.loadURL(home()).catch(() => {}); });
strip('back', (shell) => front(shell).webContents.navigationHistory.goBack());
strip('forward', (shell) => front(shell).webContents.navigationHistory.goForward());
strip('reload', (shell) => front(shell).webContents.reload());
strip('leave', (shell) => front(shell).webContents.focus());
strip('type', (shell, text) => {
  const url = toUrl(String(text));
  if (!url) return;
  shell.page.webContents.loadURL(url).catch(() => {});
  shell.page.webContents.focus();
});
strip('ads', () => {
  change({ blockAds: state.blockAds === false });
  adblock.setEnabled(state.blockAds);
  for (const s of shells) for (const wc of pagesOf(s)) wc.reload();
});
// Uses the icon the page names, else the site's usual /favicon.ico.
async function fillIcon(mark, named) {
  const icon = (named && await iconData(named)) || await iconData(new URL('/favicon.ico', mark.url).href);
  if (!icon || !bookmarks().includes(mark)) return;
  mark.icon = icon;
  change({});
}
strip('add', async (shell) => {
  const wc = shell.page.webContents;
  const url = wc.getURL();
  if (!/^https?:/.test(url) || bookmarks().length >= MAX_BOOKMARKS || bookmarks().some((b) => b.url === url)) return;
  const mark = { url, title: wc.getTitle() || new URL(url).hostname, icon: null, pinned: pinnedMarks().length < MAX_PINNED };
  const icon = shell.icon;
  change({ bookmarks: [...bookmarks(), mark] });
  await fillIcon(mark, icon);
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

// ---------- settings window ----------

let settings = null;
// The toolbar's color with no theme picked: the page's own.
function siteColor(shell) {
  const color = shell?.theme || (nativeTheme.shouldUseDarkColors ? '#202124' : '#ffffff');
  const [red, green, blue] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  return { color, dark: red * 0.299 + green * 0.587 + blue * 0.114 < 150 };
}
function drawSettings() {
  settings?.webContents.send('draw', { home: home(), start: state.start === 'home' ? 'home' : 'last', theme: themeOf(state.theme)?.id || 'site', themes: THEMES, icon: appicon.idOf(state.icon), icons: appicon.list(), ...toolbarChoices(), maxPinned: MAX_PINNED, marks: drawnMarks(), extensions: extensions.list(), sites: sites(), maxSites: sides.MOST, leagues: leagues(), allLeagues: scores.LEAGUES.map(({ id, name }) => ({ id, name })), sidebarSide: sidebarSide(),
    width: last ? last.win.getContentSize()[0] : 700, site: siteColor(last), canAdd: bookmarks().length < MAX_BOOKMARKS, update: update.now }); // for the preview
}
function openSettings() {
  if (settings) return settings.show();
  settings = new BrowserWindow({
    width: 560, height: 720, minWidth: 360, minHeight: 320, minimizable: false, maximizable: false, fullscreenable: false, show: false,
    ...KIND, ...appicon.options(), title: 'Perch Settings', webPreferences: { preload: file('settings-preload.js') },
  });
  float(settings);
  wireKeys(settings.webContents, settings);
  settings.webContents.on('did-finish-load', () => { drawSettings(); settings.show(); });
  settings.on('closed', () => { settings = null; });
  lock(settings.webContents);
  settings.loadFile(file('settings.html'));
}
const fromSettings = (e) => !!settings && e.sender === settings.webContents;
ipcMain.handle('apply-settings', (e, v) => {
  if (!fromSettings(e)) return null;
  const url = toSite(String(v.home));
  if (!url) return null;
  change({ home: url, start: v.start === 'home' ? 'home' : 'last', theme: themeOf(v.theme)?.id || 'site', icon: appicon.idOf(v.icon),
    unpinned: placedIn(v.unpinned, ACTIONS), hidden: placedIn(v.hidden, HIDEABLE), groupActions: !!v.groupActions, groupMarks: v.groupMarks !== false, windowButtons: v.windowButtons !== false, twoRows: !!v.twoRows,
    sites: sides.list(v.sites), leagues: scores.known(Array.isArray(v.leagues) ? v.leagues : []), sidebarSide: String(v.sidebarSide),
    bookmarks: bookmarks().map((b) => Object.assign(b, { pinned: !!v.pinnedMarks?.includes(b.url) })) });
  appicon.use(state.icon, BrowserWindow.getAllWindows());
  // A hidden side is closed, not just out of sight.
  for (const s of shells) for (const id of Object.keys(s.sides)) if (isHidden(id) || !siteOf(id)) {
    if (s.side === id) show(s, 'browser');
    const view = s.sides[id];
    delete s.sides[id];
    s.win.contentView.removeChildView(view);
    view.webContents.close();
  }
  if (state.sidebar && isHidden('sidebar')) setSidebar(false);
  makeRoom();
  keepScores();
  listenForMessages().catch(console.error);
  for (const s of shells) s.paint();
  return url;
});
// The address of a site someone wants in the switch, or null.
ipcMain.handle('read-site', (e, text) => (fromSettings(e) ? toSite(String(text)) : null));
ipcMain.on('open-store', (e) => { if (fromSettings(e)) openWindow(extensions.STORE); });
ipcMain.on('extension-options', (e, id) => {
  const page = fromSettings(e) && extensions.list().find((x) => x.id === id)?.options;
  if (page) openWindow(page);
});
ipcMain.on('remove-extension', (e, id) => { if (fromSettings(e)) extensions.remove(id).catch(console.error); });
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
  address: ['Open Address Box', 'Cmd+L', (t) => { show(t.shell, 'browser'); openBox(t.shell, 'address'); }],
  find: ['Find on Page', 'Cmd+F', (t) => openBox(t.shell, 'find')],
  back: ['Back', 'Cmd+[', (t) => t.wc.navigationHistory.goBack()],
  forward: ['Forward', 'Cmd+]', (t) => t.wc.navigationHistory.goForward()],
  home: ['Home', 'Shift+Cmd+H', (t) => { show(t.shell, 'browser'); t.shell.page.webContents.loadURL(home()).catch(() => {}); }],
  settings: ['Settings…', 'Cmd+,', () => openSettings()],
  reload: ['Reload', 'Cmd+R', (t) => t.wc.reload()],
  zoomIn: ['Zoom In', 'Cmd+=', (t) => zoom(t, 0.5)],
  zoomOut: ['Zoom Out', 'Cmd+-', (t) => zoom(t, -0.5)],
  zoomReset: ['Actual Size', 'Cmd+0', (t) => zoom(t, 0)],
  print: ['Print…', 'Cmd+P', (t) => t.wc.print()],
  tools: ['Developer Tools', 'Alt+Cmd+I', (t) => t.wc.openDevTools({ mode: 'detach' })],
  toolbar: ['Show or Hide Toolbar', 'Shift+Cmd+B', foldToolbar],
  close: ['Close Window', 'Cmd+W', (t) => t.win.close()],
};
const allowed = (id, t) => t.win !== settings || ['close', 'settings', 'toolbar'].includes(id);
// The window is a panel, which can take keys while another app owns the menu
// bar, so shortcuts are read here as well as from the menu.
function wireKeys(wc, win) {
  wc.on('before-input-event', (e, i) => {
    if (i.type !== 'keyDown') return;
    const page = !MAC && i.alt && !i.control && !i.shift && front(shellOf(win))?.webContents;
    if (page && i.key === 'ArrowLeft') { e.preventDefault(); return page.navigationHistory.goBack(); }
    if (page && i.key === 'ArrowRight') { e.preventDefault(); return page.navigationHistory.goForward(); }
    if (MAC ? !i.meta || i.control : !i.control || i.meta) return;
    const key = i.shift ? (i.alt ? '' : 'Shift+Cmd+' + i.code.replace('Key', '')) : i.alt ? (i.code === 'KeyI' ? 'Alt+Cmd+I' : '') : 'Cmd+' + i.key.toUpperCase();
    if (key === 'Cmd+N') { e.preventDefault(); return void openWindow(home()); }
    const id = Object.keys(COMMANDS).find((c) => COMMANDS[c][1] === key);
    if (!id || !allowed(id, { win })) return;
    const cmd = COMMANDS[id];
    e.preventDefault();
    const shell = shellOf(win);
    cmd[2]({ win, shell, wc: front(shell)?.webContents || win.webContents });
  });
}
function buildMenu() {
  const item = (id) => {
    const [label, accelerator, run] = COMMANDS[id];
    return { label, accelerator: accelerator.replace('Cmd', 'CmdOrCtrl'), click: () => { const t = target(); if (t && allowed(id, t)) run(t); } };
  };
  const sep = { type: 'separator' };
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Perch', submenu: [{ role: 'about' }, sep, item('settings'), sep,
      { label: 'Show or Hide', accelerator: TOGGLE, registerAccelerator: false, click: toggle },
      sep, { role: 'quit' }] },
    { label: 'File', submenu: [
      { label: 'New Window', accelerator: 'CmdOrCtrl+N', click: () => openWindow(home()) },
      item('address'), item('print'), item('close')] },
    { role: 'editMenu' },
    { label: 'View', submenu: [item('back'), item('forward'), item('home'), item('reload'), sep, item('find'), sep,
      item('toolbar'), sep,
      item('zoomIn'), item('zoomOut'), item('zoomReset'), sep, item('tools')] },
  ]));
}

// ---------- behaviour of web pages ----------

function wirePage(wc, win) {
  wireKeys(wc, win);
  wc.setWindowOpenHandler(({ url, disposition }) => {
    if (popupsBlocked() && !popups.isSignIn(url)) {
      popups.follow(wc, url);
      return { action: 'deny' };
    }
    // Real pop-ups (sign-in windows) must stay linked to the page that opened them.
    if (disposition === 'new-window') {
      return { action: 'allow', overrideBrowserWindowOptions: { fullscreenable: false, alwaysOnTop: onTop(), autoHideMenuBar: true } };
    }
    if (/^https?:/.test(url)) {
      if (disposition === 'background-tab') openWindow(url, shellOf(win)?.private);
      else wc.loadURL(url).catch(() => {});
    }
    return { action: 'deny' };
  });
  wc.on('will-navigate', (d) => { if ((!shellOf(win) || wc === shellOf(win).page.webContents) && popupsBlocked() && popups.isHijack(wc, d)) d.preventDefault(); });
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
      const win = [...shells].find((s) => s.page.webContents === wc)?.win || BrowserWindow.fromWebContents(wc);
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
  const shellWith = (wc) => [...shells].find((s) => s.page.webContents === wc);
  await Promise.all([adblock.start(state.blockAds !== false), extensions.start({
    // Perch has no tabs, so an extension's new tab is a new window. While those
    // are blocked it uses this window if asked for from the extension's own
    // pop-up (its settings, say), and is ignored otherwise (welcome pages).
    createTab: async (d) => { const s = extensionPage(d.url); return [s.page.webContents, s.win]; },
    selectTab: (wc) => {
      const shell = !telling && [...shells].find((s) => pagesOf(s).includes(wc));
      if (!shell) return;
      show(shell, Object.keys(shell.sides).find((id) => shell.sides[id].webContents === wc) || 'browser');
      shell.win.show();
    },
    removeTab: (wc) => shellWith(wc)?.win.close(),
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
  update.check(drawAll);
  setInterval(() => update.check(drawAll), 6 * 60 * 60 * 1000);
  setTimeout(() => listenForMessages().catch(console.error), 4000); // after the page has had its start
  // Extensions a new copy comes with. One that fails (no internet, say) stays on
  // the list and is tried again at the next launch.
  for (const id of state.toAdd || []) {
    extensions.add(id).then(() => change({ toAdd: state.toAdd.filter((x) => x !== id) }), (e) => console.error('Extension:', id, e));
  }
});
