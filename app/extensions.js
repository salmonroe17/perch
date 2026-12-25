// Chrome extensions: installed from the Chrome Web Store into the profile
// folder, kept up to date, and shown as buttons in the toolbar.
const { nativeImage, session } = require('electron');
const path = require('node:path');
const { ElectronChromeExtensions } = require('electron-chrome-extensions');
const { installChromeWebStore, installExtension, uninstallExtension } = require('electron-chrome-web-store');

const STORE = 'https://chromewebstore.google.com/category/extensions';
let api = null;

// `browser` says how to open and close windows; `ask` confirms an install.
async function start(browser, ask, changed) {
  const ses = session.defaultSession;
  ElectronChromeExtensions.handleCRXProtocol(ses);
  api = new ElectronChromeExtensions({ session: ses, ...browser });
  ses.extensions.on('extension-loaded', changed);
  ses.extensions.on('extension-unloaded', changed);
  for (const type of ['frame', 'service-worker']) ses.registerPreloadScript({ type, filePath: path.join(__dirname, 'extension-preload.js') });
  await installChromeWebStore({
    session: ses,
    beforeInstall: async (d) => ({ action: await ask(d.localizedName, access(d.manifest), d.icon) ? 'allow' : 'deny' }),
  });
}

function access(m) {
  const all = [...(m.permissions || []), ...(m.host_permissions || []), ...(m.content_scripts || []).flatMap((c) => c.matches || [])];
  const sites = [...new Set(all.filter((p) => p.includes('://') || p === '<all_urls>'))];
  const every = sites.some((s) => s === '<all_urls>' || /^(\*|https?):\/\/\*\//.test(s));
  const other = [...new Set(all.filter((p) => !p.includes('://') && p !== '<all_urls>'))];
  return [
    every ? 'It can read and change every website you open in Perch.' : sites.length ? `It can read and change: ${sites.slice(0, 6).join(', ')}${sites.length > 6 ? '…' : ''}` : '',
    other.length ? `It also asks for: ${other.join(', ')}` : '',
  ].filter(Boolean).join('\n\n');
}

function list() {
  return session.defaultSession.extensions.getAllExtensions().map((e) => {
    const icons = Object.entries(e.manifest.icons || {}).sort((a, b) => a[0] - b[0]);
    const pick = icons.find(([size]) => size >= 32) || icons.at(-1);
    const image = pick && nativeImage.createFromPath(path.join(e.path, pick[1]));
    const page = e.manifest.options_ui?.page || e.manifest.options_page;
    return {
      id: e.id, title: e.name,
      icon: image && !image.isEmpty() ? image.resize({ width: 32 }).toDataURL() : null,
      options: page ? new URL(page, e.url).href : null,
    };
  });
}

module.exports = {
  STORE, start, list,
  ids: () => session.defaultSession.extensions.getAllExtensions().map((e) => e.id),
  add: (id) => installExtension(id, { session: session.defaultSession }),
  remove: (id) => uninstallExtension(id, { session: session.defaultSession }),
  addTab: (wc, win) => api?.addTab(wc, win),
  selectTab: (wc) => api?.selectTab(wc),
  menuItems: (wc, params) => api?.getContextMenuItems(wc, params) || [],
  onPopup: (fn) => api.on('browser-action-popup-created', async (popup) => {
    fn(popup);
    // The library waits for Electron to report the pop-up's size, which can come
    // too early or not at all, leaving it hidden or tiny. Then measure it here.
    await popup.whenReady();
    await new Promise((r) => setTimeout(r, 150));
    const win = popup.browserWindow;
    const measure = () => win.webContents.executeJavaScript(`(() => {
      const b = document.body, s = getComputedStyle(b), r = b.getBoundingClientRect();
      return { width: Math.ceil(Math.max(r.width, b.scrollWidth) + parseFloat(s.marginLeft) + parseFloat(s.marginRight)),
        height: Math.ceil(r.height + parseFloat(s.marginTop) + parseFloat(s.marginBottom)) };
    })()`).catch(() => ({ width: 360, height: 480 }));
    if (!popup.isDestroyed() && !(win.isVisible() && win.getSize()[0] > 60 && win.getSize()[1] > 40)) {
      const { width } = await measure();
      if (popup.isDestroyed()) return;
      popup.setSize({ width: Math.max(width, 200), height: 600 });
      await new Promise((r) => setTimeout(r, 60));
      const { height } = await measure();
      if (popup.isDestroyed()) return;
      popup.setSize({ width: Math.max(width, 200), height });
      popup.updatePosition();
      popup.show();
    }
    // Some, like Bitwarden, only settle on their size once their page has started.
    for (const pause of [200, 400, 800, 1500, 2500]) {
      await new Promise((r) => setTimeout(r, pause));
      if (popup.isDestroyed()) return;
      const [w, h] = win.getContentSize(), now = await measure();
      if (popup.isDestroyed()) return;
      if (now.width <= w && now.height <= h) continue;
      popup.setSize({ width: Math.max(now.width, w), height: Math.max(now.height, h) });
      popup.updatePosition();
    }
  }),
};
