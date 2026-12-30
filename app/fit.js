// What the toolbar shows at a given width. The toolbar and its preview in the
// settings both use this, so they always agree.
// Beside another site, only the buttons that mean something there are shown.
// Bookmarks and extensions always are.
const BESIDE_MESSENGER = ['screens', 'reload', 'pin', 'sidebar', 'mute'], BESIDE = [...BESIDE_MESSENGER, 'ads', 'overlay', 'chat'];
// The buttons a person can move into the dropdown.
const ACTIONS = ['screens', 'reload', 'home', 'pin', 'sidebar', 'mute', 'ads', 'popups', 'stay', 'overlay', 'chat', 'history', 'incognito'];
const FIRST_ROW = ['screens', 'reload', 'home']; // with two rows, the rest are on the second
const actionsHere = (d) => (d.side === 'browser' ? ACTIONS : d.side === 'messenger' ? BESIDE_MESSENGER : BESIDE).filter((id) => !d.hidden.includes(id) && (id !== 'mute' || d.canMute));
const canAdd = (d) => d.canAdd && d.side === 'browser' && !d.hidden.includes('add');
// Each extension is on the bar, in the dropdown or hidden, like any button.
const extensionsAt = (d, place) => d.extensions.filter((id) => (d.hidden.includes('ext:' + id) ? 'off' : d.groupActions || d.unpinned.includes('ext:' + id) ? 'menu' : 'bar') === place);
// Whatever isn't pinned goes in a dropdown, and so does what doesn't fit.
function fit(d, width) {
  const shows = (id) => !d.hidden.includes(id);
  const all = actionsHere(d), extensions = extensionsAt(d, 'bar').length;
  const acts = d.groupActions ? [] : all.filter((id) => !d.unpinned.includes(id));
  const marks = d.groupMarks || !shows('bookmarks') ? [] : d.marks.flatMap((m, i) => (m.pinned ? [i] : []));
  const first = d.twoRows ? acts.splice(0, acts.filter((id) => FIRST_ROW.includes(id)).length) : [];
  const others = (s) => s.id !== 'browser' && shows(s.id);
  const sides = d.sites.filter(others).map((s) => s.id);
  const more = () => first.length + acts.length < all.length || extensionsAt(d, 'menu').length > 0 || sides.length < d.sites.filter(others).length;
  const moreMarks = () => shows('bookmarks') && (marks.length < d.marks.length || (d.groupMarks && canAdd(d)));
  const places = { back: d.side !== 'messenger' && shows('back'), forward: d.side !== 'messenger' && shows('forward'), url: d.side === 'browser' ? shows('url') : !!d.sites.find((s) => s.id === d.side)?.address, settings: shows('settings'), update: !!d.update.version && shows('update') }; // only there when there is one
  const add = () => canAdd(d) && !moreMarks();
  const line = () => marks.length > 0 || moreMarks() || add();
  // Each button takes 32, the line 13, the address field 64, each side and each screen 28, as does the sound's button beside them.
  const start = () => (d.screens > 1 ? 34 + 28 * d.screens : 0) + (sides.length ? 34 + 28 * sides.length : 0) + 64 * places.url + 32 * (places.back + places.forward + first.length);
  const rest = (most = 3) => 13 * line() + 32 * (places.settings + places.update + acts.length + marks.length + more() + moreMarks() + add() + Math.min(extensions, most));
  // Sites go last, and the one on show stays.
  const tuck = () => { const i = sides.findLastIndex((id) => id !== d.side); return i >= 0 && !!sides.splice(i, 1); };
  while (first.length && 20 + start() > width) first.pop();
  if (d.twoRows) while (20 + start() > width && tuck());
  while (20 + rest() + (d.twoRows ? 0 : start()) > width && (acts.length || marks.length)) (acts.length ? acts : marks).pop();
  if (!d.twoRows) while (20 + rest(1) + start() > width && tuck()); // extensions scroll
  return { sides, places, acts: [...first, ...acts], marks, more: more(), moreMarks: moreMarks(), add: add(), line: line() };
}
