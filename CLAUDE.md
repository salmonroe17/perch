# Perch

A Mac and Windows app: a browser window that floats above everything, including
full-screen apps, with Messenger, YouTube and added sites beside it, on one to
four screens. No tabs, one toolbar. Mainly for watching basketball. Built on
Electron; shares nothing with Google Chrome.

## Where things live

- `app/` is what ships. `main.js` does nearly everything; the rest are named for
  what they do. `strip.*` is the toolbar, `box.*` + `preload.js` the find box and
  the toolbar's dropdowns.
- `app/fit.js` decides which buttons fit. The toolbar and the preview in Settings share it.
- `app/defaults.json` home page, bookmarks, extensions and sites (Twitch) a new copy starts
  with. Read only on the very first launch.
- `dev/` tests, the test extension, the icon script and the README's comics, not shipped.
  `mute-others.swift` and `MuteOthers.cs` are the helpers behind `app/mute.js`, and
  `memory-use.c` the one behind `app/memory.js` (Electron's own figure is far too high on a Mac).
- `~/Library/Caches/perch-build` dependencies and build output. Safe to delete.
- `~/Applications/Perch.app` the installed app; its sign-ins, extensions and
  settings are in `~/Library/Application Support/Perch`.

## Run and check

`./build.sh run` from source, `./build.sh test /some/folder` for tests and
screenshots (`--web` adds Wikipedia), `./build.sh` to build and install. Tests use
a throwaway profile and show windows (`dev/screens.mjs` alone checks the screens and the switch, and with a folder and `--sites` only the switch; `dev/stay-test.mjs` alone checks the page lock, `dev/overlay-test.mjs` the overlay button); leave the mouse alone and open nothing
else, as losing focus closes dropdowns. They need
`playwright-core` in the npx cache, or `PLAYWRIGHT_CORE`.

`node ~/Library/Caches/perch-build/dev/first-run.mjs` checks a brand-new copy.

Older Intel Macs: `./build.sh intel` builds for them, on the Electron version set in
`build.sh` (43 is the last for macOS 12, where 2016 Macs stop; take its fixes while
there are any). `./build.sh test-old` tests on that Electron, natively, as Intel code is
20 times slower here. `release.yml` opens the Intel app on a real Intel Mac.

Windows: `build.ps1` does what `build.sh` does. There is no Windows PC here, so
`.github/workflows/windows.yml` builds and tests it on GitHub at each push; look
at the run's screenshots too.

Downloads: raise `version` in `package.json`, add its few-word note at the top of
Versions in `app/settings.html`, then push the matching tag (`v1.0.1`) from `main`.
`release.yml` builds all three and publishes them; the README's buttons always point at
the newest.

After each change: run the tests and look at the screenshots, quit Perch, then
`./build.sh`. If window level or type changed, check over a full-screen app
(`dev/fullscreen.swift` + `dev/windows.swift`). After touching ad blocking, check
that YouTube still plays, live and not.

## Things to know

- The window is a `panel` at level `floating`: above full-screen apps, below
  dialogs. In full screen `rise` lifts it over the menu bar while the pointer is
  on the toolbar. It can have the keyboard while another app owns the menu bar, so
  shortcuts are handled in `before-input-event` as well as the menu.
- Electron grants pages every permission by default; keep `wirePermissions`.
- Programs can't run from inside the packaged app's archive. Check anything that
  starts one in the installed app too. A rebuild may make macOS ask again
  before muting other apps.
- Google refuses sign-in from browsers that pose as others, so `signin.js` adds
  Perch's name on accounts.google.com only. It may still refuse apps like this one.
- Web pages must never get `preload.js`, `strip-` or `settings-preload.js`.
- Electron 45 loads extensions' block lists (declarativeNetRequest) but never
  applies them, so uBlock Origin Lite can't block requests. Ours does.
- Pages cover anything the toolbar draws below itself, so tooltips are windows.
- A window (`shell`) has one to four screens (`panes`). `shell.page` is the selected
  screen's web page, `front(shell)` whichever of it, Messenger and YouTube shows;
  code that answers a page's events must use its own pane, not the selected one.
  A press selects a screen, never focus: pages can take that by themselves.
- Messenger, YouTube and added sites are described in `sides.js`.
- `ping.js` times opening a connection to 1.1.1.1, only while Perch can be seen.
- A suspended page is swapped for an empty one, which has no process (`asleep` in `main.js`).
  Use `addressOf` and `focusFront`, as an empty page has no address and hears no keys.
- No Widevine: copy-protected streams don't play (checked December 2026).
- The ad lists skip localhost; test hiding on another host name.
- Icons are Phosphor. Every view is a process (about 70 MB); make few.
- The sidebar is drawn in `strip.html` itself (`sidebar.js`), so it costs no
  process. `scores.js` gets the scores from ESPN's free, undocumented scoreboard.
- `update.js` asks GitHub for the newest release at launch and every six hours.
  `swap.js` then puts the new one in this one's place, if it is exactly the file whose
  fingerprint GitHub lists. It isn't marked as from the internet, so macOS doesn't ask;
  a first download always is, which only a paid Apple certificate would change.
  `dev/update-test.mjs` checks this on a built app. If it fails, or as set in Settings,
  the zip goes to Downloads.
- `overlay.js` clears what covers a page, only when pressed. It must never hide the video or its controls.
- `twitch.js` (off by default) runs an untouched copy of VAFT on twitch.tv. It is abandoned and froze
  some streams when tested in December 2026.
- `chrome` is locked by the extension library; `extension-preload.js` puts an open one on top, or SponsorBlock fails.
- The page lock (`stay.js`, off by default) judges a press by what lies under the pointer.
  Changes a site makes without a real page load, like YouTube's next video, aren't held.
- Full-screen video covers the display (`filmed` in `main.js`), above the menu bar.
- A page can close itself, which destroys its view; `outlive` suspends it instead.
- Raise Electron's version in `package.json` now and then for security fixes,
  then run `./build.sh setup`.

## Spending

None. No paid APIs or services.
