// Decides whether a page may move to another address while pages are held in
// place: only just after the person pressed something, or sent it there themselves.
const { isSignIn, sameSite } = require('./popups');

const PRESS = 5000; // how long a press counts, in milliseconds
const PASSING = 2000; // for a page that only passes you on, counted from its arrival
const CHAIN = 30000; // the longest a row of those may take
const pressed = new WeakMap(); // the last press in each page: until, end, real

// In the page: is this something people press to go somewhere? Not a video, empty
// space, or one of the clear layers ads lay over a page. Without a place, it is
// whatever the keyboard is on.
function isReal(x, y) {
  let el = x === null ? document.activeElement : document.elementFromPoint(x, y);
  while (el?.shadowRoot) {
    const inner = x === null ? el.shadowRoot.activeElement : el.shadowRoot.elementFromPoint(x, y);
    if (!inner || inner === el) break;
    el = inner;
  }
  if (!el || el.matches('html, body, video, iframe')) return false;
  const link = el.closest('a[href]');
  const it = link || el.closest('button, input, select, textarea, label, summary, [role=button], [role=link], [role=menuitem], [role=option], [onclick]')
    || (getComputedStyle(el).cursor === 'pointer' ? el : null);
  if (!it || it.querySelector('video, iframe')) return false;
  const r = it.getBoundingClientRect();
  if (r.width * r.height > innerWidth * innerHeight * 0.4 || Number(getComputedStyle(it).opacity) <= 0.1) return false;
  return it.matches('input, select, textarea') || it.innerText.trim() !== '' || (!!link && !!it.querySelector('img, svg'));
}

const grant = (wc, real) => pressed.set(wc, { until: Date.now() + PRESS, end: Date.now() + CHAIN, real });
async function press(wc, x = null, y = null) {
  const before = pressed.get(wc), zoom = wc.getZoomFactor();
  grant(wc);
  const now = pressed.get(wc);
  const answer = wc.executeJavaScript(`(${isReal})(${x === null ? 'null, null' : [x / zoom, y / zoom]})`).catch(() => false);
  // A key acts at once, and waiting would lose what a form sends; a click can wait for its answer.
  if (x !== null) now.answer = answer;
  now.real = await answer;
  // A press on nothing doesn't undo the link pressed just before it.
  if (!now.real && before?.real && Date.now() < before.until && pressed.get(wc) === now) pressed.set(wc, before);
}
function watch(wc) {
  wc.on('before-mouse-event', (_e, m) => { if (m.type === 'mouseDown' && m.button === 'left') press(wc, m.x, m.y); });
  wc.on('before-input-event', (_e, i) => { if (i.type === 'keyDown' && ['Enter', ' '].includes(i.key)) press(wc); });
  // Nobody in the page asked for this one: it was typed, or came from Perch's own buttons.
  wc.on('did-start-navigation', (d) => { if (d.isMainFrame && !d.isSameDocument && !d.initiator) grant(wc, true); });
  wc.on('did-navigate', () => {
    const p = pressed.get(wc), now = Date.now();
    if (p?.real && now < p.end) p.until = Math.max(p.until, now + PASSING);
  });
}
// Yes or no, or a promise of it while the page is still being asked about the press.
function mayGo(wc, url) {
  const from = wc.getURL(), p = pressed.get(wc);
  if (url === from || isSignIn(from) || isSignIn(url)) return true; // reloading itself, or signing in
  if (!p || Date.now() >= p.until) return false;
  if (sameSite(url, from) || p.real) return true;
  if (p.real === false) return false;
  return p.answer ? p.answer.then(() => !!pressed.get(wc)?.real) : true;
}
module.exports = { watch, mayGo };
