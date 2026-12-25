const p = new URLSearchParams(location.search);
const url = p.get('url') || '';
document.getElementById('why').textContent = `${url} (${p.get('why')})`;
if (/^https?:/i.test(url)) document.getElementById('again').href = url;
