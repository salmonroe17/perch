// Hides a site's chat, in the page and in the frames streams are embedded in.
// Broad on purpose: it only runs on sites where the button was pressed.
const named = ['id', 'class', 'data-a-target', 'data-testid'].map((a) => `[${a}*="chat" i]`).join();
const services = ['chat', 'cbox.ws', 'tlk.io', 'widgetbot', 'discord.com/widget', 'xat.com', 'arena.im', 'rumbletalk', 'bantertalks']
  .map((s) => `iframe[src*="${s}" i]`).join();
// What must stay: anything holding the video, unless that too is part of a chat.
const VIDEO = `video, main, :is(iframe[allowfullscreen], iframe[allow*="fullscreen"], [id*="player" i], [class*="player" i]):not(${named}, ${services}, [data-perch-chat])`;
const CSS = `
  :is(${named}):not(html, body, main, video, :has(${VIDEO})),
  ${services}, iframe[data-perch-chat],
  ytd-live-chat-frame, .channel-root__right-column { display: none !important; }`;

const WIDE = `
  [data-perch-gone] { display: none !important; }
  [data-perch-columns] { grid-template-columns: minmax(0, 1fr) !important; }
  [data-perch-wide] { width: 100% !important; max-width: none !important; flex: 1 1 100% !important; }
  [data-perch-wide=box] { height: auto !important; aspect-ratio: var(--perch-ratio) !important; }
  [data-perch-wide=fill] { height: 100% !important; }
  ytd-watch-flexy { --ytd-watch-flexy-sidebar-width: 0px !important; --ytd-watch-flexy-chat-width: 0px !important; }
  ytd-watch-flexy[theater] #full-bleed-container { width: 100% !important; max-width: none !important; margin-right: 0 !important; }
  ytd-watch-flexy[theater][fixed-panels] #columns { width: 100% !important; padding-right: 0 !important; }
  .persistent-player { width: 100% !important; max-height: none !important; }`;

// Runs in the page. Gives the space the chat took to the video beside it.
function stretch(css, hidden, on) {
  // A frame can keep its window from the blank page it started on, so ask the document.
  const sheet = window.__perchChat?.sheet;
  if (!!sheet && document.adoptedStyleSheets.includes(sheet) === on) return;
  if (!sheet && !on) return;
  if (!on) {
    window.__perchChat.watcher.disconnect();
    delete window.__perchChat;
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== sheet);
    for (const name of ['gone', 'columns', 'wide']) {
      for (const el of document.querySelectorAll(`[data-perch-${name}]`)) el.removeAttribute('data-perch-' + name);
    }
    if (window.__perchTheater) { window.__perchTheater = false; document.querySelector('.ytp-size-button')?.click(); }
    dispatchEvent(new Event('resize'));
    return;
  }
  const mine = new CSSStyleSheet();
  mine.replaceSync(css);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, mine];
  const shown = (el) => el.getClientRects().length > 0;
  const isPlayer = (el) => el.offsetWidth > 200 && el.offsetHeight > 110;

  const fit = () => {
    let changed = false;
    // YouTube fills the empty column with suggestions; its wide view uses it for the video.
    if (/(^|\.)youtube\.com$/.test(location.hostname)) {
      const page = document.querySelector('ytd-watch-flexy');
      const button = document.querySelector('.ytp-size-button');
      if (page && button && !page.hasAttribute('theater') && window.__perchTheater === undefined && document.querySelector('ytd-live-chat-frame')) {
        window.__perchTheater = true;
        button.click();
      }
      return;
    }
    const players = [...document.querySelectorAll('video, iframe')].filter((p) => !p.matches(hidden) && isPlayer(p));
    const player = players.sort((x, y) => y.offsetWidth * y.offsetHeight - x.offsetWidth * x.offsetHeight)[0];
    if (!player) return;
    for (let chat of document.querySelectorAll(hidden)) {
      if (chat.parentElement?.closest(hidden) || shown(chat)) continue;
      if (/fixed|absolute/.test(getComputedStyle(chat).position)) continue;
      // Empty wrappers left behind still hold the column open.
      for (let up = chat.parentElement; up && up !== document.body && !up.contains(player); up = up.parentElement) {
        if (up.innerText.trim() || [...up.children].some(shown)) break;
        if (!up.hasAttribute('data-perch-gone')) { up.setAttribute('data-perch-gone', ''); changed = true; }
        chat = up;
      }
      const row = chat.parentElement;
      if (!row?.contains(player) || row === player) continue;
      if (getComputedStyle(row).display.includes('grid') && !row.hasAttribute('data-perch-columns')) {
        row.setAttribute('data-perch-columns', '');
        changed = true;
      }
      const chain = [];
      for (let el = player; el !== row; el = el.parentElement) chain.unshift(el);
      if (chain.some((el) => el.hasAttribute('data-perch-wide')) || chain[0].offsetWidth > row.clientWidth - 40 && player.offsetWidth > row.clientWidth - 80) continue;
      const ratio = player.offsetWidth / player.offsetHeight;
      const near = (el) => Math.abs(el.offsetWidth / el.offsetHeight - ratio) < 0.05;
      const box = chain.findIndex(near);
      chain.forEach((el, i) => {
        el.style.setProperty('--perch-ratio', ratio);
        el.setAttribute('data-perch-wide', i < box ? '' : i === box ? 'box' : 'fill');
      });
      changed = true;
    }
    if (changed) dispatchEvent(new Event('resize'));
  };
  let timer;
  const watcher = new MutationObserver(() => { timer ||= setTimeout(() => { timer = 0; fit(); }, 400); });
  window.__perchChat = { sheet: mine, watcher, fit };
  watcher.observe(document.documentElement, { childList: true, subtree: true });
  fit();
  dispatchEvent(new Event('resize'));
}
const HIDDEN = CSS.trim().split(' { display')[0];
const script = (on) => `(${stretch})(${JSON.stringify(CSS + WIDE)}, ${JSON.stringify(HIDDEN)}, ${on})`;

// Chats come from many services, so an embedded frame is also judged by what is
// in it: a box to write a message in, and no video. Chats can take a while to
// draw theirs, so this waits for one.
function looksLikeChat() {
  return window.__perchAsked ||= new Promise((done) => {
    let left = 40;
    const look = () => {
      const box = [...document.querySelectorAll('input, textarea, [contenteditable=true]')].some((el) => el.offsetWidth
        && /\b(chat|messages?|say something|type here)\b/i.test([el.placeholder, el.getAttribute('aria-label'), el.dataset.placeholder].join(' ')));
      if (box && !document.querySelector('video')) return done(true);
      if (left--) return setTimeout(look, 500);
      window.__perchAsked = null;
      done(false);
    };
    look();
  });
}
// Runs in the page around that frame.
function mark(url) {
  const src = new URL(url);
  const frames = [...document.querySelectorAll('iframe')].filter((f) => { try { return new URL(f.src).origin === src.origin; } catch { return false; } });
  const exact = frames.filter((f) => new URL(f.src).pathname === src.pathname);
  for (const f of exact.length ? exact : frames.length === 1 ? frames : []) f.setAttribute('data-perch-chat', '');
  window.__perchChat?.fit();
}

function apply(wc, on) {
  for (const frame of wc.mainFrame.framesInSubtree) {
    frame.executeJavaScript(script(on)).catch(() => {});
    if (!on || !frame.parent || !/^https?:/.test(frame.url)) continue;
    const { url, parent } = frame;
    frame.executeJavaScript(`(${looksLikeChat})()`).then((yes) => yes && parent.executeJavaScript(`(${mark})(${JSON.stringify(url)})`)).catch(() => {});
  }
}
module.exports = { apply };
