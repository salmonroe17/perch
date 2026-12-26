// A brand-new copy: starts Perch with an empty profile and checks that the setup
// in app/defaults.json is there, and that removed things stay removed. Needs the
// internet. Pass a built app's program to check that instead of the source.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WIN, capture } from './screen.mjs';
const require = createRequire(import.meta.url);
const npx = path.join(os.userInfo().homedir, WIN ? 'AppData/Local/npm-cache/_npx' : '.npm/_npx');
const pw = process.env.PLAYWRIGHT_CORE || fs.readdirSync(npx)
  .map((d) => path.join(npx, d, 'node_modules/playwright-core')).find((d) => fs.existsSync(d));
const { _electron } = require(pw);
const root = path.resolve(import.meta.dirname, '..');
const want = JSON.parse(fs.readFileSync(path.join(root, 'app/defaults.json')));
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-first-'));
const [shots = data, built] = process.argv.slice(2);
const until = async (fn, what) => {
  for (let i = 0; i < 100; i++) { if (await fn().catch(() => false)) return; await new Promise((r) => setTimeout(r, 200)); }
  throw new Error('timed out: ' + what);
};
const launch = () => _electron.launch({
  executablePath: built || require(path.join(root, 'node_modules/electron')), args: built ? [] : [root], env: { ...process.env, PERCH_DATA: data },
});
const saved = () => JSON.parse(fs.readFileSync(path.join(data, 'window.json')));
const installed = () => app.evaluate(({ session }) => session.defaultSession.extensions.getAllExtensions().map((e) => e.id));
const bar = (code) => app.evaluate(({ BrowserWindow }, c) => BrowserWindow.getAllWindows()[0].webContents.executeJavaScript(c), code);
let app = await launch();
try {
  await until(async () => (await installed()).sort().join() === [...want.extensions].sort().join(), 'extensions');
  await until(async () => saved().toAdd.length === 0, 'extensions ticked off');
  assert.equal(saved().home, want.home);
  assert.deepEqual(saved().bookmarks, want.bookmarks);
  await until(async () => (await bar("[...document.querySelectorAll('#sides button')].map((b) => b.dataset.tip).join()")) === 'Browser,Messenger,YouTube,Twitch', 'the switch');
  await until(() => bar("!document.getElementById('more-marks').hidden && !document.querySelector('#marks button')"), 'bookmarks under one icon');
  await new Promise((r) => setTimeout(r, 500));
  await bar("document.getElementById('more-marks').click()");
  await until(() => app.evaluate(({ webContents }) => webContents.getAllWebContents().find((w) => w.getURL().endsWith('/box.html')).executeJavaScript("[...document.querySelectorAll('#menu img')].filter((i) => i.naturalWidth).length"))
    .then((n) => n === want.bookmarks.length), 'bookmark icons');
  await until(() => bar("document.getElementById('extensions').shadowRoot.querySelectorAll('.action').length === " + want.extensions.length), 'extension buttons');
  const page = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].contentView.children.find((v) => v.webContents).webContents.getURL());
  assert.ok(page.includes(new URL(want.home).hostname), page);
  const at = await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; return { id: w.getMediaSourceId().split(':')[1], ...w.getBounds() }; });
  await new Promise((r) => setTimeout(r, 1500));
  capture(at, path.join(shots, 'first-run.png'));
  console.log('ok  a new copy starts with the home page, bookmarks and extensions');

  await app.close();
  fs.writeFileSync(path.join(data, 'window.json'), JSON.stringify({ ...saved(), bookmarks: [] }));
  fs.rmSync(path.join(data, 'Extensions'), { recursive: true });
  app = await launch();
  await new Promise((r) => setTimeout(r, 5000));
  assert.deepEqual(await installed(), []);
  assert.deepEqual(saved().bookmarks, []);
  console.log('ok  things that were removed stay removed');
} finally { await app.close().catch(() => {}); }
