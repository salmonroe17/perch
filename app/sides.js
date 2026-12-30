// The sites the switch can show beside the web page. Each says which addresses
// are its own; everything else opens on the browser side.
const popups = require('./popups');
const parse = (url) => { try { return new URL(url); } catch { return null; } };
// A site's links to elsewhere go through a page that notes the click; skip it.
const past = (u, param) => { const to = u.searchParams.get(param); return /^https?:/.test(to || '') ? to : u.href; };

// Messenger's own site and Mac and Windows apps are gone, so this is Facebook's
// messages page, with the rest of Facebook around it removed.
const MESSENGER = process.env.PERCH_MESSENGER || 'https://www.facebook.com/messages/';
const OURS = /^\/(messages|login|checkpoint|two_step_verification|two_factor|auth_platform|recover|cookie|consent|privacy\/consent)([/.?]|$)/;
const isFacebook = (u) => u.origin === new URL(MESSENGER).origin || (u.protocol === 'https:' && /(^|\.)(facebook|messenger)\.com$/.test(u.hostname));
const isChat = (u) => isFacebook(u) && /^\/messages(\/|$)/.test(u.pathname);
const messenger = {
  home: MESSENGER,
  // On everything, as a chat with a dark theme sets the bar's height again inside itself.
  css: '* { --header-height: 0px !important; } [role=banner] { display: none !important; }',
  belongs: (u) => isFacebook(u) && (u.pathname === '/' || OURS.test(u.pathname) || /(^|\.)messenger\.com$/.test(u.hostname)),
  styled: isChat,
  // Calls get a window of their own.
  pops: (u) => isFacebook(u) && /^\/groupcall(\/|$)/.test(u.pathname),
  real: (u) => (isFacebook(u) && u.pathname === '/l.php' ? past(u, 'u') : u.href),
  // Facebook counts what's new in the page's title, and flashes "Name messaged you".
  isNew: (title) => /^\(\d+\+?\)|messaged you|sent you/i.test(title),
  signedIn: async (cookies) => (await cookies.get({ url: MESSENGER, name: 'c_user' })).length > 0,
  // Signing in can end on the news feed.
  astray: async (u, cookies) => isFacebook(u) && u.pathname === '/' && (await cookies.get({ url: u.href, name: 'c_user' })).length > 0,
};

const YOUTUBE = process.env.PERCH_YOUTUBE || 'https://www.youtube.com/';
const isYouTube = (u) => u.origin === new URL(YOUTUBE).origin || (u.protocol === 'https:' && /(^|\.)(youtube\.com|youtu\.be)$/.test(u.hostname));
const youtube = {
  home: YOUTUBE,
  belongs: (u) => (isYouTube(u) && u.pathname !== '/redirect') || (u.protocol === 'https:' && /^(accounts|consent)\.google\.[a-z.]+$/.test(u.hostname)),
  real: (u) => (isYouTube(u) && u.pathname === '/redirect' ? past(u, 'q') : u.href),
};

// Any other site a person adds keeps to its own domain, and to signing in.
function custom(url) {
  const signIn = (u) => popups.isSignIn(u.href);
  return { home: url, belongs: (u) => (/^https?:$/.test(u.protocol) && popups.sameSite(u.href, url)) || signIn(u), pops: signIn, real: (u) => u.href };
}

const BUILT_IN = [{ id: 'browser', name: 'Browser', icon: 'globe' }, { id: 'messenger', name: 'Messenger', icon: 'messenger-logo' }, { id: 'youtube', name: 'YouTube', icon: 'youtube-logo' }];
const MOST = 10;
// What the switch holds, in order: the browser first, then Perch's own two and any added.
function list(saved) {
  const found = new Map();
  for (const s of Array.isArray(saved) ? saved : []) {
    const own = BUILT_IN.find((b) => b.id === s?.id), icon = /^[a-z-]{1,40}$/.test(s?.icon || '') ? s.icon : own?.icon || 'globe', address = s?.address === true && own?.id !== 'browser' ? { address: true } : {}; // shows the address field
    const start = own && isOwn(own.id, s.start) ? { start: s.start } : {}; // a page of Messenger's or YouTube's to open instead of the first
    if (own) found.set(own.id, { ...own, icon, ...address, ...start });
    else if (/^site-[a-z0-9]{1,16}$/.test(s?.id) && /^https?:$/.test(parse(s.url)?.protocol)) found.set(s.id, { id: s.id, name: String(s.name || '').trim().slice(0, 40) || new URL(s.url).hostname, icon, url: s.url, ...address });
  }
  for (const b of BUILT_IN) if (!found.has(b.id)) found.set(b.id, b);
  return [found.get('browser'), ...[...found.values()].filter((s) => s.id !== 'browser')].slice(0, MOST);
}
// "Reddit" for www.reddit.com
function nameFor(url) {
  const host = new URL(url).hostname, word = host.replace(/^www\./, '').split('.').slice(0, -1).at(-1) || host;
  return word[0].toUpperCase() + word.slice(1);
}
const OWN = { messenger, youtube };
const isOwn = (id, url) => { const u = parse(url); return !!u && !!OWN[id]?.belongs(u); };
const open = (entry) => (OWN[entry.id] ? { ...OWN[entry.id], home: entry.start || OWN[entry.id].home } : custom(entry.url));

module.exports = { messenger, parse, list, nameFor, open, isOwn, MOST };
