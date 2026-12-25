const $ = (id) => document.getElementById(id);
const icon = (el, name) => el.querySelector('use').setAttribute('href', '#' + name);
const label = (el, text) => { el.dataset.tip = text; el.setAttribute('aria-label', text); };
// The site's own icon, or a globe when it has none.
function markIcon(m) {
  if (m.icon) return Object.assign(new Image(), { src: m.icon, alt: '' });
  const svg = $('home').querySelector('svg').cloneNode(true);
  svg.querySelector('use').setAttribute('href', '#globe');
  return svg;
}
// Taken out of the layout once shut, or it would still act as a drag handle.
let shutting;
function fold(open) {
  const bar = $('bar');
  clearTimeout(shutting);
  if (open) {
    bar.hidden = false;
    bar.offsetWidth; // start the transition from the shut state
  } else shutting = setTimeout(() => { bar.hidden = true; }, 220);
  bar.classList.toggle('shut', !open);
}
let address = '';
perch.onDraw((d) => {
  document.body.classList.toggle('dark', d.dark);
  fold(d.open);
  label($('fold'), d.open ? 'Hide toolbar' : 'Show toolbar');
  $('fold').setAttribute('aria-expanded', d.open);
  icon($('ads'), d.ads ? 'shield-check-fill' : 'shield-slash');
  label($('ads'), d.ads ? 'Ad blocker is on' : 'Ad blocker is off');
  $('ads').setAttribute('aria-pressed', d.ads);
  icon($('mute'), d.muted ? 'headphones-fill' : 'headphones');
  icon($('popups'), d.popupsBlocked ? 'prohibit-fill' : 'prohibit');
  label($('mute'), d.muted ? 'Other apps are muted' : 'Mute other apps');
  $('mute').setAttribute('aria-pressed', d.muted);
  icon($('chat'), d.chatOff ? 'chat-circle-slash-fill' : 'chat-circle');
  label($('chat'), d.chatOff ? 'Chat is hidden on this site' : 'Hide chat on this site');
  $('chat').setAttribute('aria-pressed', d.chatOff);
  $('extensions').setAttribute('tab', d.tab);
  $('extensions').classList.toggle('none', !d.extensions);
  icon($('pin'), d.onTop ? 'push-pin-fill' : 'push-pin-slash');
  label($('pin'), d.onTop ? 'Floats above everything' : 'Acts like a normal window');
  $('pin').setAttribute('aria-pressed', d.onTop);
  label($('popups'), d.popupsBlocked ? 'New tabs and windows are blocked' : 'New tabs and windows are allowed');
  $('popups').setAttribute('aria-pressed', d.popupsBlocked);
  // Sized to the bar, so a gradient isn't stretched down behind the page.
  document.body.style.background = d.theme ? `${d.theme} 0 0 / 100% 52px no-repeat` : '';
  $('add').style.display = d.canAdd ? '' : 'none';
  $('back').disabled = !d.canBack;
  $('forward').disabled = !d.canForward;
  address = d.address;
  if (document.activeElement !== $('url')) $('url').value = address;
  $('marks').replaceChildren(...d.marks.map((m, i) => {
    const b = document.createElement('button');
    label(b, m.title);
    b.append(markIcon(m));
    b.onclick = () => perch.send('visit', i);
    b.oncontextmenu = (e) => { e.preventDefault(); perch.send('mark-menu', i); };
    return b;
  }));
});
$('fold').onclick = () => perch.send('fold');
$('ads').onclick = () => perch.send('ads');
$('pin').onclick = () => perch.send('pin');
$('mute').onclick = () => perch.send('mute');
$('popups').onclick = () => perch.send('popups');
$('chat').onclick = () => perch.send('chat');
$('settings').onclick = () => perch.send('settings');
$('add').onclick = () => perch.send('add');
$('home').onclick = () => perch.send('home');
$('back').onclick = () => perch.send('back');
$('forward').onclick = () => perch.send('forward');
perch.onType(() => { $('url').focus(); $('url').select(); });
$('url').onfocus = () => $('url').select();
$('url').onblur = () => { $('url').value = address; };
$('url').onkeydown = (e) => {
  if (e.isComposing) return;
  if (e.key === 'Enter' && $('url').value.trim()) { perch.send('type', $('url').value); $('url').blur(); }
  if (e.key === 'Escape') { $('url').blur(); perch.send('leave'); }
};

// Tooltips. The page covers everything below the toolbar, so the box is drawn
// here as a picture and the app shows it on top of the page.
const tips = new WeakMap();
let tipTimer, tipFor = null;
function tipOf(el) {
  if (el.title) { tips.set(el, el.title); el.title = ''; } // extension buttons carry a plain title
  return el.dataset.tip || tips.get(el) || '';
}
function drawTip(text) {
  const c = document.createElement('canvas'), g = c.getContext('2d'), scale = Math.max(2, devicePixelRatio);
  const font = '500 12px system-ui';
  g.font = font;
  while (text.length > 4 && g.measureText(text).width > 260) text = text.replace(/.…?$/, '') + '…';
  const width = Math.ceil(g.measureText(text).width) + 20, height = 28;
  c.width = width * scale;
  c.height = height * scale;
  g.scale(scale, scale);
  g.beginPath();
  g.roundRect(0.5, 0.5, width - 1, height - 1, 7);
  g.fillStyle = '#17171a';
  g.fill();
  g.strokeStyle = '#ffffff40';
  g.stroke();
  g.font = font;
  g.fillStyle = '#fff';
  g.textBaseline = 'middle';
  g.fillText(text, 10, height / 2 + 0.5);
  return { image: c.toDataURL(), scale, width, height };
}
function hideTip() {
  clearTimeout(tipTimer);
  if (tipFor) perch.send('tip', null);
  tipFor = null;
}
function wantTip(e, delay) {
  const el = e.composedPath().find((n) => n instanceof HTMLButtonElement);
  if (el === tipFor && el) return;
  hideTip();
  const text = el && tipOf(el);
  if (!text) return;
  tipTimer = setTimeout(() => {
    const r = el.getBoundingClientRect();
    tipFor = el;
    perch.send('tip', { ...drawTip(text), center: r.left + r.width / 2 });
  }, delay);
}
addEventListener('pointerover', (e) => wantTip(e, 350));
addEventListener('focusin', (e) => { if (e.target.matches(':focus-visible')) wantTip(e, 0); });
for (const name of ['pointerdown', 'keydown', 'focusout', 'blur']) addEventListener(name, hideTip);
document.documentElement.addEventListener('pointerleave', hideTip);
