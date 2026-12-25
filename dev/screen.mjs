// Takes real pictures of the screen, and says whether Perch is above other apps.
import { execFileSync } from 'node:child_process';
import path from 'node:path';
export const WIN = process.platform === 'win32';
export const KEY = WIN ? 'control' : 'meta'; // what shortcuts are pressed with
const ps = (...args) => execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(import.meta.dirname, 'screen.ps1'), ...args.map(String)]).toString().trim();
// `w` is { id, x, y, width, height } of a window, or without an id a part of the screen.
export function capture(w, file) {
  try {
    if (WIN) ps('shot', w.x, w.y, w.width, w.height, file);
    else execFileSync('screencapture', ['-x', '-o', w.id ? '-l' + w.id : '-R' + [w.x, w.y, w.width, w.height].join(), file]);
  } catch (e) { console.log('no screenshot: ' + e.message.split('\n')[0]); }
}
// Puts another app in front, then looks at what is on top where Perch is.
export async function isOnTop(pid, w, root) {
  if (WIN) return ps('top', w.x + w.width / 2, w.y + w.height / 2) === String(pid);
  execFileSync('open', ['-a', 'Finder']);
  await new Promise((r) => setTimeout(r, 800));
  const said = execFileSync('swift', [path.join(root, 'dev/windows.swift'), String(pid)]).toString();
  const m = /index=(\d+) firstNormalWindow=(-?\d+) layer=(\d+)/.exec(said);
  return !!m && +m[3] > 0 && (+m[2] < 0 || +m[1] < +m[2]);
}
