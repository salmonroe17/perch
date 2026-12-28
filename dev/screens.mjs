// One to four screens in a window, and the shortcuts that pick them. Runs the app
// from source with a throwaway profile, like test.mjs.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { KEY, WIN, capture } from './screen.mjs';
const require = createRequire(import.meta.url);
const npx = path.join(os.homedir(), WIN ? 'AppData/Local/npm-cache/_npx' : '.npm/_npx');
const pw = process.env.PLAYWRIGHT_CORE || fs.readdirSync(npx)
  .map((d) => path.join(npx, d, 'node_modules/playwright-core')).find((d) => fs.existsSync(d));
const { _electron } = require(pw);
const root = path.resolve(import.meta.dirname, '..');
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-screens-'));
const shots = process.argv[2] || data;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, what, ms = 6000) => {
  for (let i = 0; i < ms / 50; i++) { if (await fn().catch(() => false)) return; await wait(50); }
  throw new Error('timed out: ' + what);
};
const ok = (s) => console.log('ok  ' + s);
const COLORS = ['#7a3b3b', '#2f5d50', '#3b4a7a', '#6b5a2a'];
const server = http.createServer((q, r) => {
  r.setHeader('content-type', 'text/html');
  r.end(`<title>${q.url === '/messages/' ? 'Messenger' : 'Page ' + q.url}</title><body style="margin:0;font:20px system-ui;color:#fff;background:${COLORS[(q.url.charCodeAt(1) || 0) % 4]}"><p style="padding:0 20px">${q.url}</p>
    <iframe src="http://frame.example:${server.address().port}/inner" style="position:absolute;top:80px;width:100px;height:50px;border:0"></iframe><button id=full onclick="document.body.requestFullscreen()">full</button>`);
}).listen(0, '127.0.0.1');
await new Promise((r) => server.on('listening', r));
const base = `http://127.0.0.1:${server.address().port}`, tube = base.replace('127.0.0.1', 'tube.example') + '/tube';
const saved = () => JSON.parse(fs.readFileSync(path.join(data, 'window.json'), 'utf8'));
fs.writeFileSync(path.join(data, 'window.json'), JSON.stringify({ url: base + '/a', home: base + '/home', groupMarks: false, bookmarks: [{ url: base + '/mark', title: 'Mark', icon: null }], bounds: { x: 120, y: 120, width: 1000, height: 640 } }));
const launch = () => _electron.launch({ executablePath: require(path.join(root, 'node_modules/electron')), args: [root, '--host-resolver-rules=MAP *.example 127.0.0.1'],
  env: { ...process.env, PERCH_DATA: data, PERCH_MESSENGER: base + '/messages/', PERCH_YOUTUBE: tube, PERCH_UPDATES: base + '/none' } });
let app = await launch();
const main = (fn, arg) => app.evaluate(({ BrowserWindow, webContents }, [src, arg]) => {
  const win = BrowserWindow.getAllWindows().find((w) => w.contentView.children.length > 0);
  const views = win.contentView.children.filter((v) => v.webContents && v.webContents !== win.webContents);
  const box = views.find((v) => v.webContents.getURL().endsWith('/box.html'));
  return (0, eval)('(' + src + ')')({ BrowserWindow, webContents, win, box, views: views.filter((v) => v !== box) }, arg);
}, [fn.toString(), arg]);
const bar = (code) => main(({ win }, c) => win.webContents.executeJavaScript(c), code);
// What can be seen, in reading order: { path, x, y, width, height, muted }.
const seen = () => main(({ views }) => views.filter((v) => v.getVisible()).map((v) => ({ path: new URL(v.webContents.getURL()).pathname, ...v.getBounds(), muted: v.webContents.isAudioMuted() })).sort((a, b) => a.y - b.y || a.x - b.x));
const paths = async () => (await seen()).map((s) => s.path).join();
const at = () => bar("quads.findIndex((b) => b.offsetWidth && b.getAttribute('aria-pressed') === 'true') + 1");
const field = () => bar("document.getElementById('url').value");
// Real presses, so that the browser counts single and double ones itself.
const point = (type, i, clickCount = 1) => main(async ({ win }, [type, i, clickCount]) => {
  const [x, y] = await win.webContents.executeJavaScript(`(() => { const r = quads[${i}].getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
  win.webContents.sendInputEvent({ type, x: Math.round(x), y: Math.round(y), button: 'left', clickCount, ...(type === 'mouseMove' && { modifiers: ['leftButtonDown'] }) });
}, [type, i, clickCount]);
const press = async (i, times = 1) => { for (let n = 1; n <= times; n++) { await point('mouseDown', i, n); await point('mouseUp', i, n); } };
const inPage = (p, x, y) => main(({ views }, [p, x, y]) => {
  const v = views.find((v) => v.getVisible() && new URL(v.webContents.getURL()).pathname === p);
  for (const type of ['mouseDown', 'mouseUp']) v.webContents.sendInputEvent({ type, x, y, button: 'left', clickCount: 1 });
}, [p, x, y]);
const key = (keyCode, ...modifiers) => main(({ views }, [keyCode, modifiers]) => { for (const type of ['keyDown', 'keyUp']) views.find((v) => v.getVisible()).webContents.sendInputEvent({ type, keyCode, modifiers }); }, [keyCode, modifiers]);
const rows = () => main(({ box }) => (box?.getVisible() ? box.webContents.executeJavaScript("menu.hidden ? null : [...menu.children].map((b) => b.querySelector('span').textContent)") : null));
const pick = (text) => main(({ box }, t) => box.webContents.executeJavaScript(`[...menu.children].find((b) => b.querySelector('span').textContent === ${JSON.stringify(t)}).click()`), text);
const screens = async (n) => {
  await wait(450);
  await bar("document.getElementById('screens').click()");
  await until(async () => (await rows())?.length === 4, 'the screens dropdown');
  await pick(['One screen', 'Two side by side', 'Two above, one below', 'Four screens'][n - 1]);
  await until(async () => (await seen()).length === n, n + ' screens');
};
const menu = async () => { await wait(450); await press(await at() - 1); await until(async () => (await rows())?.includes('Close this screen'), "the screen's dropdown"); };
const shot = async (name) => { await wait(350); capture(await main(({ win }) => ({ id: win.getMediaSourceId().split(':')[1], ...win.getBounds() })), path.join(shots, name)); };
const size = () => main(({ win }) => win.getContentSize());

try {
  await until(async () => (await paths()) === '/a', 'the first page');
  assert.equal(await bar("document.getElementById('quads').offsetWidth"), 0);
  assert.equal((await seen())[0].muted, false);
  await screens(2);
  await until(async () => (await paths()) === '/a,/home', 'the second screen starts at home');
  const [w, h] = await size();
  let s = await seen();
  assert.deepEqual(s.map((r) => [r.x, r.y, r.width, r.height]), [[0, 64, 499, h - 64], [501, 64, 499, h - 64]]);
  assert.deepEqual(s.map((r) => r.muted), [false, true]);
  assert.equal(await at(), 1);
  await shot('screens-2.png');
  await screens(3);
  s = await seen();
  assert.ok(s[2].x === 0 && s[2].width === w && s[2].y + s[2].height === h && s[0].height + s[2].height + 2 === h - 64);
  await shot('screens-3.png');
  await screens(4);
  s = await seen();
  assert.ok(s.every((r) => r.width === 499) && s[3].x === 501 && s[3].y === s[2].y);
  ok('one to four screens share the window');

  await press(1);
  await until(async () => (await at()) === 2 && (await field()) === base + '/home', 'pressing Q2 selects it');
  assert.equal(await rows(), null);
  assert.deepEqual((await seen()).map((r) => r.muted), [true, false, true, true]);
  await bar(`document.getElementById('url').focus(); document.getElementById('url').value = ${JSON.stringify(base.replace('http://127.0.0.1', 'localhost') + '/b')}`);
  await main(({ win }) => { for (const type of ['keyDown', 'keyUp']) win.webContents.sendInputEvent({ type, keyCode: 'Enter' }); });
  await until(async () => (await paths()) === '/a,/b,/home,/home', 'the address goes to the selected screen');
  await inPage('/a', 300, 300);
  await until(async () => (await at()) === 1 && (await field()) === base + '/a', 'a press in a page selects its screen');
  await inPage('/b', 50, 100); // the frame inside it
  await until(async () => (await at()) === 2, 'so does one in a frame, like a video player');
  await main(({ views }) => { views[0].webContents.reload(); });
  await wait(500);
  assert.equal(await at(), 2, 'a page that loads does not take over');
  ok('a screen is selected by its button or a press inside it, and the toolbar follows');

  await key('3', KEY);
  await until(async () => (await at()) === 3, 'Cmd+3');
  await bar("document.querySelector('#marks button').click()");
  await until(async () => (await paths()) === '/a,/b,/mark,/home', 'a bookmark opens in the selected screen');
  const site = (n) => key(String(n), 'alt', ...(WIN ? [] : [KEY]));
  await site(3);
  await until(async () => (await paths()) === '/a,/b,/tube,/home', 'the third in the switch');
  await key('4', KEY);
  await until(async () => (await at()) === 4, 'Cmd+4');
  await site(3);
  await until(async () => (await paths()) === '/a,/b,/tube,/tube', 'YouTube in two screens');
  await site(2);
  await until(async () => (await paths()) === '/a,/b,/tube,/messages/', 'Messenger');
  await key('1', KEY);
  await until(async () => (await at()) === 1, 'Cmd+1');
  await site(2);
  await until(async () => (await paths()) === '/messages/,/b,/tube,/home', 'Messenger moves from one screen to another');
  assert.equal(await main(({ views }) => views.filter((v) => v.webContents.getURL().endsWith('/messages/')).length), 1);
  await site(1);
  await until(async () => (await paths()) === '/a,/b,/tube,/home', 'back to the browser');
  ok('shortcuts pick the screen and what it shows');

  await press(3, 2);
  await until(async () => (await paths()) === '/home' && (await seen())[0].width === w, 'pressed twice, Q4 fills the window');
  await wait(400);
  assert.equal(await rows(), null);
  await key('2', KEY);
  await until(async () => (await paths()) === '/b', 'another can be picked while enlarged');
  await press(1, 2);
  await until(async () => (await seen()).length === 4, 'and back to all');
  await point('mouseDown', 1);
  await point('mouseMove', 0);
  await point('mouseUp', 0);
  await until(async () => (await paths()) === '/b,/a,/tube,/home', 'dragging Q2 onto Q1 swaps them');
  assert.equal(await at(), 1);
  ok('screens can fill the window and trade places');

  await menu();
  assert.deepEqual((await rows()).slice(-3), ['Keep the sound on this screen', 'Fill the window', 'Close this screen']);
  assert.match(await main(({ box }) => box.webContents.executeJavaScript('q.offsetHeight && q.value')), /\/b$/);
  assert.ok(await main(({ box }) => box.webContents.executeJavaScript('document.activeElement === q && menu.scrollHeight <= menu.clientHeight')));
  await shot('screens-4.png');
  await pick('Keep the sound on this screen');
  await main(({ box }) => { for (const type of ['keyDown', 'keyUp']) box.webContents.sendInputEvent({ type, keyCode: 'Escape' }); });
  await until(async () => !(await rows()), 'closed');
  await key('4', KEY);
  await until(async () => (await at()) === 4, 'Cmd+4 again');
  assert.deepEqual((await seen()).map((r) => r.muted), [false, true, true, true], 'the sound stays');
  await menu();
  await main(({ box }, t) => box.webContents.executeJavaScript(`q.value = ${JSON.stringify(t)}`), base.replace('http://127.0.0.1', 'localhost') + '/d');
  await main(({ box }) => { for (const type of ['keyDown', 'keyUp']) box.webContents.sendInputEvent({ type, keyCode: 'Enter' }); });
  await until(async () => (await paths()) === '/b,/a,/tube,/d', "an address typed in the screen's dropdown");
  await wait(450);
  await press(3);
  await until(rows, 'open');
  // On the real screen, pressing the button again takes the focus from the dropdown first.
  await main(({ win }) => win.webContents.focus());
  await press(3);
  await wait(500);
  assert.equal(await rows(), null, 'a second press closes the dropdown');
  ok("a screen's dropdown has its address, and can keep the sound there");
  const listen = async (n) => {
    await wait(450);
    await bar("document.getElementById('hear').click()");
    await until(async () => (await rows())?.length === 5, 'the sound dropdown');
    if (n === 3) await shot('screens-sound.png');
    await pick((await rows())[n]);
    await until(async () => !(await rows()), 'it closes');
  };
  await listen(3);
  assert.deepEqual((await seen()).map((r) => r.muted), [true, true, false, true], 'Q3 is heard');
  assert.equal(await at(), 4, 'and Q4 still selected');
  await listen(0);
  assert.deepEqual((await seen()).map((r) => r.muted), [true, true, true, false], 'the selected one again');
  ok('the speaker button picks the screen to hear');

  const run = (p, code) => main(({ views }, [p, code]) => views.find((v) => v.getVisible() && new URL(v.webContents.getURL()).pathname === p).webContents.executeJavaScript(code, true), [p, code]);
  await run('/d', "document.getElementById('full').click()");
  await wait(500);
  assert.equal((await seen()).length, 4);
  assert.equal((await seen())[3].width, 499);
  await run('/d', 'document.exitFullscreen()');
  await bar("document.getElementById('incognito').click()");
  await until(async () => (await bar("document.getElementById('incognito').getAttribute('aria-pressed')")) === 'true' && (await paths()) === '/b,/a,/tube,/d', 'incognito in every screen');
  assert.ok(await main(({ views }) => views.filter((v) => !/tube\.example|messages\/$/.test(v.webContents.getURL())).every((v) => !v.webContents.session.isPersistent())));
  await run('/d', "location.href = '/secret'");
  await until(async () => (await paths()).endsWith('/secret'), 'a private page');
  await wait(600);
  assert.ok(!JSON.stringify(saved()).includes('secret'));
  await screens(3);
  await bar("document.getElementById('incognito').click()");
  await until(async () => (await paths()) === '/b,/a,/d' || (await paths()) === '/b,/a,/tube', 'normal again');
  await screens(4);
  await wait(600);
  assert.ok(!(await paths()).includes('secret') && !JSON.stringify(saved()).includes('secret'));
  ok('full-screen video stays in its screen, and incognito covers them all without a trace');

  await key('2', KEY);
  await until(async () => (await at()) === 2, 'Cmd+2');
  await site(3);
  await until(async () => (await paths()).includes('/tube'), 'YouTube again');
  await key('1', KEY);
  await until(async () => (await at()) === 1, 'Cmd+1 again');
  const all = await paths();
  await screens(1);
  assert.equal((await seen())[0].muted, false);
  await screens(4);
  await until(async () => (await paths()) === all, 'closed screens come back as they were');
  await bar("document.getElementById('fold').click()");
  await until(async () => (await seen())[0].y === 28, 'folded');
  await wait(400);
  s = await seen();
  assert.equal(s[3].y + s[3].height, h);
  await bar("document.getElementById('fold').click()");
  await wait(400);
  await main(({ win }) => win.setSize(300, 200));
  await wait(200);
  assert.deepEqual(await main(({ win }) => win.getSize()), [480, 300]);
  assert.ok(await bar("[...document.querySelectorAll('#bar button')].filter((b) => b.offsetWidth).every((b) => b.getBoundingClientRect().right <= innerWidth - 4) && document.getElementById('url').offsetWidth >= 60"));
  await shot('screens-small.png');
  await main(({ win }) => win.setSize(1000, 640));
  const before = await paths();
  await wait(700);
  await app.close();
  app = await launch();
  await until(async () => (await paths()) === before, 'the same screens after a restart');
  ok('screens are remembered');
  await key('2', KEY);
  await until(async () => (await at()) === 2, 'Cmd+2 to close');
  const four = (await paths()).split(',');
  const without = (...gone) => four.filter((_, i) => !gone.includes(i)).join();
  await menu();
  await pick('Close this screen');
  await until(async () => (await paths()) === without(1), 'closed from its dropdown');
  assert.equal(await at(), 2, 'the one that takes its place is selected');
  await screens(4);
  await until(async () => (await paths()) === without(1) + ',' + four[1], 'its page comes back');
  const now = (await paths()).split(',');
  // The X, by a real press, on a screen that isn't selected.
  const onX = (type, clickCount = 1) => main(async ({ win }, [type, clickCount]) => {
    const [x, y] = await win.webContents.executeJavaScript('(() => { const r = quads[2].nextElementSibling.getBoundingClientRect(); return [r.x + 7, r.y + 7]; })()');
    win.webContents.sendInputEvent({ type, x: Math.round(x), y: Math.round(y), button: 'left', clickCount });
  }, [type, clickCount]);
  assert.equal(await bar("getComputedStyle(quads[2].nextElementSibling).pointerEvents"), 'none', 'no X until pointed at');
  await onX('mouseMove');
  await until(() => bar("getComputedStyle(quads[2].nextElementSibling).opacity === '1'"), 'the X shows');
  await shot('screens-close.png');
  await onX('mouseDown');
  await onX('mouseUp');
  await onX('mouseDown', 2);
  await onX('mouseUp', 2);
  await until(async () => (await paths()) === now.filter((_, i) => i !== 2).join(), 'the X closes its own screen');
  assert.equal(await at(), 2, 'and leaves the selected one');
  await key('w', KEY);
  await until(async () => (await seen()).length === 2, 'Cmd+W closes the selected screen');
  assert.equal(await at(), 2);
  await main(({ views }, k) => views.find((v) => v.getVisible()).webContents.sendInputEvent({ type: 'keyDown', keyCode: 'w', modifiers: [k, 'isAutoRepeat'] }), KEY);
  await wait(300);
  assert.equal((await seen()).length, 2, 'held down, it closes no more');
  await screens(1);
  await wait(500);
  assert.equal(await bar("document.getElementById('quads').offsetWidth"), 0);
  ok('a screen can be closed');

  // On a Mac too old to mute other apps, that button is nowhere.
  if (!WIN) {
    await app.close().catch(() => {});
    process.env.PERCH_MACOS = '12.7.6';
    app = await launch();
    await until(() => bar("document.getElementById('pin').offsetWidth > 0"), 'the toolbar on an older Mac');
    assert.ok(await bar("document.getElementById('mute').hidden && !actionsHere(drawn).includes('mute')"));
    await shot('older-mac.png');
    await bar("document.getElementById('settings').click()");
    const prefs = (code) => app.evaluate(({ webContents }, c) => webContents.getAllWebContents().find((w) => w.getURL().endsWith('/settings.html')).executeJavaScript(c), code);
    await until(() => prefs("!!document.querySelector('[name=place-pin]')"), 'settings on an older Mac');
    assert.ok(await prefs("!document.querySelector('[name=place-mute]') && !document.querySelector('#preview [href=\"#headphones\"]')"));
    delete process.env.PERCH_MACOS;
    ok('older Macs are not offered muting other apps');
  }
} catch (e) {
  await shot('screens-failure.png').catch(() => {});
  console.error(await field().catch(() => ''), await seen().catch(() => ''), await at().catch(() => ''));
  throw e;
} finally {
  await app.close().catch(() => {});
  server.closeAllConnections();
  server.close();
}
