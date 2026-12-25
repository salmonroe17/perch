// The app icons to choose from in Settings, drawn by dev/make_icon.swift. The
// first is also the installed app's own icon, which can't change by itself.
const { app, nativeImage } = require('electron');
const path = require('node:path');

const ICONS = [['black', 'Black'], ['white', 'White'], ['tipoff', 'Tip-off'], ['purple', 'Purple'], ['green', 'Green'], ['red', 'Red'], ['navy', 'Navy']]
  .map(([id, name]) => ({ id, name }));
const idOf = (id) => (ICONS.some((i) => i.id === id) ? id : ICONS[0].id);
const image = (id) => nativeImage.createFromPath(path.join(__dirname, 'icons', idOf(id) + '.png'));
let small = null; // pictures for Settings
const list = () => (small ||= ICONS.map((i) => ({ ...i, image: image(i.id).resize({ width: 112, quality: 'best' }).toDataURL() })));
// On a Mac this is the Dock's icon while Perch runs; on Windows, its windows'.
let shown = ICONS[0].id;
function use(id, windows) {
  if (idOf(id) === shown) return;
  shown = idOf(id);
  if (process.platform === 'darwin') app.dock.setIcon(image(shown));
  else for (const win of windows) win.setIcon(image(shown));
}
const options = () => (process.platform === 'darwin' ? {} : { icon: image(shown) }); // for a new window
module.exports = { idOf, list, use, options, shown: () => shown };
