# Perch

A small browser window for Mac and Windows that stays on top of everything,
including full-screen apps. Made for watching basketball while you do something else.

- Blocks ads, pop-ups and forced redirects
- Hides a site's chat and gives the space to the video
- Mutes every other app on your computer
- Switches between the browser, Facebook Messenger and YouTube with one click
- History, and an incognito mode that forgets everything when you leave it
- Runs Chrome extensions, though not every one works fully
- A toolbar that folds away, with themes and your choice of buttons and bookmarks

## Install on a Mac

You need a Mac with an Apple chip and macOS 14.2 or later.

1. Install [Node.js](https://nodejs.org) 22.12 or later.
2. Open Terminal and install Apple's command line tools, if you don't have them:

   ```bash
   xcode-select --install
   ```

3. Download and build Perch:

   ```bash
   git clone https://github.com/salmonroe17/perch.git
   cd perch
   ./build.sh
   ```

4. Open it:

   ```bash
   open ~/Applications/Perch.app
   ```

To update, run `git pull` in the `perch` folder, quit Perch, then run
`./build.sh` again. Your settings are kept.

## Install on Windows

You need 64-bit Windows 10 or 11.

1. Install [Node.js](https://nodejs.org) 22.12 or later.
2. [Download Perch](https://github.com/salmonroe17/perch/archive/refs/heads/main.zip)
   and unzip it.
3. Open the unzipped folder, right-click an empty spot and choose **Open in
   Terminal**. Then run:

   ```powershell
   powershell -ExecutionPolicy Bypass -File build.ps1
   ```

4. Open Perch from the Start menu.

To update, close Perch, then do steps 2 and 3 again. Your settings are kept.

On Windows, use Ctrl wherever a Mac shortcut uses Cmd. Some games that take over
the whole screen may still cover Perch; running them in borderless mode helps.

## First launch

Perch starts with a home page, three bookmarks, and the uBlock Origin Lite and
Bitwarden extensions, which it downloads from the Chrome Web Store. Change or remove any of
them in Settings. To give your own copies a different start, edit
[`app/defaults.json`](app/defaults.json) before building.

The first time you mute other apps on a Mac, macOS asks for permission to capture audio.
Perch needs that to silence them, and never records anything.

## Good to know

- Option+Shift+Space (Alt+Shift+Space on Windows) shows or hides Perch from
  anywhere.
- If a link or login stops working, turn off the pop-up blocker in the toolbar
  for a moment.
- The pin button turns floating off, so Perch acts like a normal window.
- In Settings you choose which buttons and bookmarks stay on the toolbar. The
  rest go in its dropdowns.
- Messenger is Facebook's messages page, so you sign in with your Facebook account.
- Copy-protected streams, such as Netflix, don't play.
- Perch is separate from Google Chrome, so you sign in to sites again.

## Uninstall

On a Mac, delete `~/Applications/Perch.app`, `~/Library/Application Support/Perch` and
`~/Library/Caches/perch-build`.

On Windows, delete the Perch shortcut in the Start menu, then these folders:
`%LOCALAPPDATA%\Programs\Perch`, `%LOCALAPPDATA%\perch-build` and
`%APPDATA%\Perch`.
