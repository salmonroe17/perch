// Marks each download as coming from the internet, as other browsers do, so that
// macOS and Windows check it before it is opened. Electron doesn't do this.
const { execFile } = require('node:child_process');
const fs = require('node:fs');

function mark(file) {
  const failed = (e) => { if (e) console.error('Could not mark the download:', e.message); };
  if (process.platform === 'win32') fs.writeFile(file + ':Zone.Identifier', '[ZoneTransfer]\r\nZoneId=3\r\n', failed);
  else execFile('/usr/bin/xattr', ['-w', 'com.apple.quarantine', `0081;${Math.floor(Date.now() / 1000).toString(16)};Perch;`, file], failed);
}
const watch = (ses) => ses.on('will-download', (_e, item) => {
  item.once('done', (_e2, how) => { if (how === 'completed' && item.getSavePath()) mark(item.getSavePath()); });
});
module.exports = { mark, watch };
