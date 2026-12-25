// The sites the switch can show beside the web page. Each says which addresses
// are its own; everything else opens on the browser side.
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
  css: ':root { --header-height: 0px !important; } [role=banner] { display: none !important; }',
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

module.exports = { messenger, youtube, parse };
