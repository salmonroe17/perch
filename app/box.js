const q = document.getElementById('q');
let mode = 'address';
const menu = document.getElementById('menu');
function row(item) {
  const b = document.createElement('button');
  b.setAttribute('role', item.pressed == null ? 'menuitem' : 'menuitemcheckbox');
  if (item.pressed != null) b.setAttribute('aria-checked', item.pressed);
  const text = document.createElement('span');
  text.textContent = b.title = item.label;
  if (item.image) b.append(Object.assign(new Image(), { src: item.image, alt: '' }));
  else b.insertAdjacentHTML('afterbegin', `<svg><use href="#${item.icon}"/></svg>`); // icon names come from strip.js only
  if (item.pill) b.append(Object.assign(document.createElement('b'), { className: 'pill', textContent: item.pill }));
  b.append(text);
  if (item.sub) b.append(Object.assign(document.createElement('span'), { className: 'sub', textContent: item.sub }));
  b.classList.toggle('foot', !!item.foot);
  b.disabled = !!item.disabled;
  // Switches stay open, to show that they changed.
  b.onclick = () => perch.pick(item.id, false, item.pressed != null);
  b.oncontextmenu = (e) => { e.preventDefault(); perch.pick(item.id, true, false); };
  return b;
}
menu.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') return perch.close();
  const by = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (!by) return;
  e.preventDefault();
  const rows = [...menu.children].filter((b) => !b.disabled);
  if (by < 0 && !q.hidden && document.activeElement === rows[0]) return q.focus();
  rows[(rows.indexOf(document.activeElement) + by + rows.length) % rows.length].focus();
});
perch.onOpen((d) => {
  mode = d.mode;
  menu.hidden = mode !== 'menu';
  q.hidden = mode === 'menu' && d.field == null; // a screen's dropdown has its address on top
  if (mode === 'menu') {
    const at = d.refresh ? [...menu.children].indexOf(document.activeElement) : 0;
    menu.replaceChildren(...d.items.map(row));
    if (q.hidden) return menu.children[Math.max(0, at)]?.focus({ focusVisible: d.refresh });
    if (d.refresh) return at < 0 ? undefined : menu.children[at]?.focus({ focusVisible: true });
  }
  q.value = mode === 'menu' ? d.field : d.value;
  q.placeholder = d.hint || (mode === 'find' ? 'Find on this page' : 'Search Google or type a URL');
  q.setAttribute('aria-label', q.placeholder);
  q.focus();
  q.select();
});
q.addEventListener('input', () => { if (mode === 'find') perch.find(q.value, true, true); });
q.addEventListener('keydown', (e) => {
  if (e.isComposing) return;
  if (e.key === 'ArrowDown' && mode === 'menu') { e.preventDefault(); menu.querySelector(':enabled')?.focus(); }
  if (e.key === 'Escape') perch.close();
  if (e.key === 'Enter') mode === 'find' ? perch.find(q.value, !e.shiftKey, false) : perch.go(q.value);
});
