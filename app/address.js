// Turns what was typed into the address box into a URL, or a Google search.
function toUrl(text) {
  const s = text.trim();
  if (!s) return null;
  if (/^https?:\/\//i.test(s)) return URL.canParse(s) ? s : search(s);
  if (!/\s/.test(s)) {
    if (/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?([/?#]|$)/i.test(s)) return 'http://' + s;
    if (/^[^/?#@:]+\.[a-z0-9-]{2,}(:\d+)?([/?#]|$)/i.test(s) && URL.canParse('https://' + s)) return 'https://' + s;
  }
  return search(s);
}
const search = (s) => 'https://www.google.com/search?q=' + encodeURIComponent(s);
// The same, but null for anything that isn't an address.
function toSite(text) {
  const url = toUrl(text);
  return url && url !== search(text.trim()) ? url : null;
}
module.exports = { toUrl, toSite };
