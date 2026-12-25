const $ = (id) => document.getElementById(id);
const HINT = `New windows open here. ${navigator.platform.startsWith('Win') ? 'Ctrl+Shift' : 'Shift+Cmd'}+H goes home.`;
let saved = { home: '', start: 'last', theme: 'site' };
let themes = [];
let drawn = false;
const note = (text, bad) => { $('note').textContent = text; $('note').classList.toggle('bad', !!bad); };
note(HINT);
perch.onDraw((d) => {
  const untouched = !drawn || !changed();
  saved = { home: d.home, start: d.start, theme: d.theme };
  if (!drawn) drawThemes(d.themes);
  drawn = true;
  if (untouched) fill(); // keep edits that haven't been applied yet
  update();
  $('extensions').replaceChildren(...d.extensions.map((x) => {
    const row = $('extension').content.cloneNode(true).firstElementChild;
    if (x.icon) row.querySelector('svg').replaceWith(Object.assign(new Image(), { src: x.icon, alt: '' }));
    row.querySelector('span').textContent = row.title = x.title;
    const [options, remove] = row.querySelectorAll('button');
    options.style.display = x.options ? '' : 'none';
    options.setAttribute('aria-label', `Options for ${x.title}`);
    options.onclick = () => perch.openOptions(x.id);
    remove.setAttribute('aria-label', `Remove ${x.title}`);
    remove.onclick = () => perch.removeExtension(x.id);
    return row;
  }));
  $('none').hidden = d.marks.length > 0;
  $('marks').replaceChildren(...d.marks.map((m, i) => {
    const row = $('row').content.cloneNode(true).firstElementChild;
    if (m.icon) row.querySelector('svg').replaceWith(Object.assign(new Image(), { src: m.icon, alt: '' }));
    row.querySelector('span').textContent = row.title = m.title;
    const button = row.querySelector('button');
    button.title = 'Remove';
    button.setAttribute('aria-label', 'Remove ' + m.title);
    button.onclick = () => perch.remove(i);
    return row;
  }));
});
function drawThemes(list) {
  themes = [{ id: 'site', name: 'Match the site', css: 'linear-gradient(135deg, #f1f1ee 50%, #26272b 50%)' }, ...list];
  $('themes').replaceChildren(...themes.map((t) => {
    const label = document.createElement('label');
    label.style.background = t.css;
    label.title = t.name;
    const radio = Object.assign(document.createElement('input'), { type: 'radio', name: 'theme', value: t.id });
    radio.setAttribute('aria-label', t.name);
    label.append(radio);
    return label;
  }));
}
const picked = (name) => document.querySelector(`[name=${name}]:checked`)?.value;
const current = () => ({ home: $('home').value, start: picked('start'), theme: picked('theme') });
const changed = () => Object.entries(current()).some(([k, v]) => v !== saved[k]);
function fill() {
  $('home').value = saved.home;
  document.querySelector(`[name=start][value=${saved.start}]`).checked = true;
  document.querySelector(`[name=theme][value=${saved.theme}]`).checked = true;
}
function update() {
  $('apply').disabled = !changed();
  $('theme-name').textContent = themes.find((t) => t.id === picked('theme'))?.name || '';
}
async function apply() {
  if (!changed()) return;
  const home = await perch.apply(current());
  if (!home) {
    $('home').focus();
    return note('That isn\u2019t a web address. Try something like nba.com', true);
  }
  saved = { ...current(), home };
  fill();
  update();
  note(HINT);
  $('done').textContent = 'Applied';
}
document.oninput = () => { note(HINT); $('done').textContent = ''; update(); };
$('apply').onclick = apply;
$('home').onkeydown = (e) => { if (e.key === 'Enter') apply(); };
$('store').onclick = () => perch.openStore();
