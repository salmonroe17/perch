// Clears what covers a page: "turn off your ad blocker" boxes, sign-up walls and
// see-through layers that catch clicks. Runs only when the button is pressed, in
// the page and its frames; reloading brings everything back.
function clear() {
  if (innerWidth < 200 || innerHeight < 110) return 0; // a hidden or tiny frame
  const { body, documentElement: root } = document;
  if (!body) return 0;
  const big = (el) => el.offsetWidth > 200 && el.offsetHeight > 110;
  // Never the video. A lone frame is likely to be the player, whatever it says.
  const frames = [...document.querySelectorAll('iframe')].filter(big);
  const videos = [...document.querySelectorAll('video')].filter(big).concat(frames.filter((f) => frames.length === 1 || f.allowFullscreen || /fullscreen/.test(f.allow)));
  const up = (el) => el.assignedSlot || el.parentElement || el.getRootNode().host || null;
  // The player's own buttons sit over the video, in a box of about its size.
  const isControl = (el) => videos.some((v) => {
    for (let box = up(v); box && box !== body && box !== root; box = up(box)) {
      if (box.offsetWidth * box.offsetHeight > v.offsetWidth * v.offsetHeight * 1.5) return false;
      if (box.contains(el)) return true;
    }
    return false;
  });
  const words = (el) => el.innerText?.trim().length || 0;
  const covers = (el) => {
    const { position, zIndex } = getComputedStyle(el);
    if (!el.matches(':modal, :popover-open') && position !== 'fixed' && !(position === 'absolute' && zIndex >= 1000)) return false;
    const r = el.getBoundingClientRect();
    const middle = r.left < innerWidth / 2 && r.right > innerWidth / 2 && r.top < innerHeight / 2 && r.bottom > innerHeight / 2;
    // Some sites keep their whole page in such a box.
    return (middle || r.width * r.height > innerWidth * innerHeight / 2) && !(words(el) > 1500 && words(el) > words(body) * 0.6);
  };
  const deepest = (x, y) => {
    let el = document.elementFromPoint(x, y);
    for (let inner; (inner = el?.shadowRoot?.elementFromPoint(x, y)) && inner !== el;) el = inner;
    return el;
  };
  const find = () => {
    for (const [x, y] of [[0.5, 0.5], [0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
      let found = null;
      for (let el = deepest(innerWidth * x, innerHeight * y); el && el !== body && el !== root; el = up(el)) {
        if (videos.some((v) => el === v || el.contains(v)) || isControl(el)) break;
        if (covers(el)) found = el;
      }
      if (found) return found;
    }
    return null;
  };
  let gone = 0;
  for (let el; gone < 30 && (el = find()); gone++) {
    if (el.matches('dialog:modal')) el.close(); // otherwise the page behind it stays dead
    el.style.setProperty('display', 'none', 'important');
  }
  // These often freeze or blur the page as well.
  for (const el of [root, body]) {
    const css = getComputedStyle(el);
    if (gone && css.position === 'fixed') el.style.setProperty('position', 'static', 'important');
    if (/hidden|clip/.test(css.overflowY) && root.scrollHeight > innerHeight + 20) el.style.setProperty('overflow', 'auto', 'important');
  }
  if (gone) for (let el = deepest(innerWidth / 2, innerHeight / 2); el; el = up(el)) if (/blur/.test(getComputedStyle(el).filter)) el.style.setProperty('filter', 'none', 'important');
  return gone;
}
module.exports = { clear: (wc) => { for (const frame of wc.mainFrame.framesInSubtree) frame.executeJavaScript(`(${clear})()`).catch(() => {}); } };
