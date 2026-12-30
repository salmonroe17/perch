// How long the internet takes to answer, in milliseconds: the time to open a
// connection to Cloudflare, or if that is blocked Google. Nothing is sent over it.
const net = require('node:net');
const HOSTS = process.env.PERCH_PING ? [process.env.PERCH_PING] : ['1.1.1.1:443', '8.8.8.8:443'];
const knock = (address) => new Promise((done) => {
  const [host, port] = address.split(':'), from = performance.now();
  const s = net.connect({ host, port: Number(port) });
  const end = (ms) => { s.destroy(); done(ms); };
  s.setTimeout(3000, () => end(null));
  s.once('connect', () => end(performance.now() - from));
  s.once('error', () => end(null));
});
let busy = false;
async function ask(done) {
  if (busy) return;
  busy = true;
  let ms = null;
  for (const host of HOSTS) if (ms === null) ms = await knock(host);
  busy = false;
  done(ms === null ? 'Offline' : `${Math.max(1, Math.round(ms))} ms`);
}
module.exports = { ask };
