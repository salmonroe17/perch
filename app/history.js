// Pages visited, newest first, one entry per address. Kept in the profile folder.
const { app } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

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
  pages = [{ url, title: title || all().find((p) => p.url === url)?.title || '' }, ...all().filter((p) => p.url !== url)].slice(0, MOST);
  later();
}
function name(url, title) {
  const page = all().find((p) => p.url === url);
  if (page && title) { page.title = title; later(); }
}
module.exports = { all, add, name, clear() { pages = []; save(); }, flush() { if (timer) save(); } };
