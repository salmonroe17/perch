// Decides what happens when a page tries to open something new while pop-ups
// are blocked: real links open in the same window, everything else is dropped.
const { parse } = require('tldts-experimental');
const adblock = require('./adblock');

// Sign-in windows have to stay separate, or logging in with these breaks.
const SIGN_IN = new Set(['accounts.google.com', 'appleid.apple.com', 'login.microsoftonline.com']);
const isSignIn = (url) => {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && (SIGN_IN.has(u.hostname) || (u.hostname === 'www.facebook.com' && u.pathname.includes('/dialog/oauth')));
  } catch { return false; }
};
const site = (url) => { const p = parse(url); return p.domain || p.hostname; };
const sameSite = (a, b) => !!site(a) && site(a) === site(b);

// In the page: was the thing just clicked a link someone could see and mean to
// press? Ads lay empty links over the whole page to catch any click.
function clickedLink(url) {
  const a = document.activeElement?.closest?.('a[href]');
  if (!a || a.href !== url) return false;
  const r = a.getBoundingClientRect();
  return (a.innerText.trim() !== '' || !!a.querySelector('img, svg, video'))
    && Number(getComputedStyle(a).opacity) > 0.1 && r.width * r.height < innerWidth * innerHeight * 0.4;
}
const dropped = new WeakMap(); // when a page last had something blocked
async function follow(wc, url) {
  const from = wc.getURL();
  const drop = () => { dropped.set(wc, Date.now()); };
  if (!/^https?:/.test(url) || adblock.isAd(url, from)) return drop();
  if (!sameSite(url, from)) {
    drop(); // until the link proves real: the redirect below can come first
    const answers = await Promise.all(wc.mainFrame.framesInSubtree.map((f) =>
      f.executeJavaScript(`(${clickedLink})(${JSON.stringify(url)})`).catch(() => false)));
    if (!answers.includes(true)) return;
    dropped.delete(wc);
  }
  if (!wc.isDestroyed()) wc.loadURL(url).catch(() => {});
}
// A page being sent elsewhere: by a frame inside it, to a known ad address, or
// by the same click that just tried to open a pop-up.
function isHijack(wc, d) {
  const from = wc.getURL();
  if (!d.isMainFrame || !/^https?:/.test(d.url) || sameSite(d.url, from) || isSignIn(d.url)) return false;
  if (Date.now() - (dropped.get(wc) || 0) < 2000) return true;
  return (!!d.initiator && d.initiator !== wc.mainFrame) || adblock.isAd(d.url, from);
}
module.exports = { follow, isHijack, isSignIn, sameSite };
