// Which addresses belong to Messenger. Its own site and Mac and Windows apps are
// gone, so this is Facebook's messages page, with the rest of Facebook around it
// removed. Everything else opens on the browser side.
const HOME = process.env.PERCH_MESSENGER || 'https://www.facebook.com/messages/';
const CSS = ':root { --header-height: 0px !important; } [role=banner] { display: none !important; }';
const OURS = /^\/(messages|login|checkpoint|two_step_verification|two_factor|auth_platform|recover|cookie|consent|privacy\/consent)([/.?]|$)/;

const parse = (url) => { try { return new URL(url); } catch { return null; } };
const isFacebook = (u) => u.origin === new URL(HOME).origin || (u.protocol === 'https:' && /(^|\.)(facebook|messenger)\.com$/.test(u.hostname));
const belongs = (url) => {
  const u = parse(url);
  return !!u && (u.protocol === 'about:' || (isFacebook(u) && (u.pathname === '/' || OURS.test(u.pathname) || /(^|\.)messenger\.com$/.test(u.hostname))));
};
const isChat = (url) => { const u = parse(url); return !!u && isFacebook(u) && /^\/messages(\/|$)/.test(u.pathname); };
const isCall = (url) => { const u = parse(url); return !!u && isFacebook(u) && /^\/groupcall(\/|$)/.test(u.pathname); };
// Links in messages go through a Facebook page that notes the click; skip it.
const real = (url) => {
  const u = parse(url);
  const to = u && isFacebook(u) && u.pathname === '/l.php' && u.searchParams.get('u');
  return to && /^https?:/.test(to) ? to : url;
};
module.exports = { HOME, CSS, belongs, isChat, isCall, real, isFront: (url) => { const u = parse(url); return !!u && isFacebook(u) && u.pathname === '/'; } };
