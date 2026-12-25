const q = document.getElementById('q');
let mode = 'address';
perch.onOpen((d) => {
  mode = d.mode;
  q.value = d.value;
  q.placeholder = mode === 'find' ? 'Find on this page' : 'Search Google or type a URL';
  q.setAttribute('aria-label', q.placeholder);
  q.focus();
  q.select();
});
q.addEventListener('input', () => { if (mode === 'find') perch.find(q.value, true, true); });
q.addEventListener('keydown', (e) => {
  if (e.isComposing) return;
  if (e.key === 'Escape') perch.close();
  if (e.key === 'Enter') mode === 'find' ? perch.find(q.value, !e.shiftKey, false) : perch.go(q.value);
});
