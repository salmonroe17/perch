// Twitch puts its ads inside the stream, out of an ad blocker's reach. VAFT asks
// Twitch for the same stream without them. twitch/vaft.js is an untouched copy of
// github.com/pixeltris/TwitchAdSolutions (MIT, version 37.0.0; no longer updated).
const fs = require('node:fs');
const path = require('node:path');
let code = null;
let wanted = false; // off unless set in Settings: it can freeze a stream
const isTwitch = (host) => /(^|\.)twitch\.tv$/.test(host);
// Without the label it draws over the video.
const script = () => (code ??= fs.readFileSync(path.join(__dirname, 'twitch/vaft.js'), 'utf8').replace('style="color: white;', 'style="display: none; color: white;'));
module.exports = { isTwitch, setEnabled: (on) => { wanted = on; }, scriptsFor: (host) => (wanted && isTwitch(host) ? [script()] : []) };
