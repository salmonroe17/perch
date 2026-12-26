// Whether a site has something new, going by its page's title. "Mark as read"
// lasts until there is more than there was: a higher count, or another message.
const LATELY = 10000; // a title can flash between a count and "Name messaged you"
const countIn = (title) => Number(/^\((\d+)/.exec(title)?.[1]) || 0;
const fresh = new Set(); // pages with something new
let read = { count: 0, keep: () => {} }; // how many were there when it was last marked
let titles = new Map(); // title without a count -> { at, read }

// `count` is what was saved last time, and `keep` saves it.
const start = (count, keep) => { read = { count: Number(count) || 0, keep }; };
function setCount(n) {
  if (n === read.count) return;
  read.count = n;
  read.keep(n);
}
function watch(wc, isNew, changed) {
  let quiet, calm;
  const set = (on) => {
    if (fresh.has(wc) === on) return;
    if (on) fresh.add(wc); else fresh.delete(wc);
    changed();
  };
  wc.on('page-title-updated', (_e, title) => {
    clearTimeout(quiet);
    clearTimeout(calm);
    const n = countIn(title), now = Date.now();
    let unread = isNew(title) && n > read.count;
    if (n) {
      wc.unreadCount = n;
      if (n < read.count) setCount(n);
    } else if (isNew(title)) {
      const known = titles.get(title), same = known && now - known.at < LATELY;
      titles.set(title, { at: now, read: same && known.read });
      if (same && known.read) return;
      unread = true;
    } else calm = setTimeout(() => { wc.unreadCount = 0; setCount(0); }, 2 * LATELY); // not while the page is still loading
    if (unread) set(true);
    else quiet = setTimeout(() => set(false), 2500); // the title has to stay quiet to clear the dot
  });
  wc.on('destroyed', () => { clearTimeout(quiet); clearTimeout(calm); set(false); });
}
function markRead(changed) {
  setCount(Math.max(read.count, ...[...fresh].map((wc) => wc.unreadCount || 0)));
  titles = new Map([...titles].filter(([, t]) => Date.now() - t.at < LATELY).map(([title, t]) => [title, { ...t, read: true }]));
  fresh.clear();
  changed();
}
module.exports = { start, watch, markRead, any: () => fresh.size > 0 };
