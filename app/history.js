// Pages visited, newest first, one entry per address. Kept in the profile folder.
const { app } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { gameIn } = require('./nba');

const MOST = 500;
const file = () => path.join(app.getPath('userData'), 'history.json');
let pages = null;
let timer;
function all() {
  if (!pages) {
    try { pages = JSON.parse(fs.readFileSync(file(), 'utf8')); } catch { /* none yet */ }
    if (!Array.isArray(pages)) pages = [];
  }
  return pages;
}
function save() {
  clearTimeout(timer);
  timer = null;
  try { fs.writeFileSync(file(), JSON.stringify(all())); } catch (e) { console.error(e); }
}
const later = () => { timer ||= setTimeout(save, 1000); };
function add(url, title) {
  if (!/^https?:/.test(url)) return;
  const old = all().find((p) => p.url === url);
  pages = [{ ...old, url, title: title || old?.title || '' }, ...all().filter((p) => p.url !== url)].slice(0, MOST);
  later();
}
function name(url, title) {
  const page = all().find((p) => p.url === url);
  if (page && title) { page.title = title; later(); }
}
// The NBA game a page is about, if its link, title or heading names one.
const linkText = (url) => { try { return decodeURIComponent(new URL(url).pathname); } catch { return url; } };
const gameOf = (page) => gameIn(linkText(page.url)) || gameIn(page.title) || page.game || null;
// Reads the page's own headings, which can be drawn a while after it loads.
async function lookForGame(wc, url) {
  for (const pause of [1000, 2000, 4000, 8000]) {
    await new Promise((r) => setTimeout(r, pause));
    const page = all().find((p) => p.url === url);
    if (!page || gameOf(page) || wc.isDestroyed() || wc.getURL() !== url) return;
    const headings = await wc.executeJavaScript("[...document.querySelectorAll('h1')].slice(0, 5).map((h) => h.innerText.slice(0, 200))").catch(() => []);
    const game = headings.map(gameIn).find(Boolean);
    const kept = all().find((p) => p.url === url);
    if (game && kept) { kept.game = game; later(); return; }
  }
}
module.exports = { all, add, name, gameOf, lookForGame, clear() { pages = []; save(); }, flush() { if (timer) save(); } };
