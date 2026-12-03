const menuButton = document.querySelector('.menubtn');
menuButton.addEventListener('click', () => {
  const open = document.querySelector('#doc-nav').classList.toggle('open');
  menuButton.setAttribute('aria-expanded', String(open));
});
document.querySelector('.print').addEventListener('click', () => window.print());
const search = document.querySelector('#doc-search');
const results = document.querySelector('#search-results');
function showResults() {
  const query = search.value.trim().toLowerCase();
  results.replaceChildren();
  results.hidden = !query;
  if (!query) return;
  const matches = window.docIndex.map(entry => ({ entry, index: entry.text.toLowerCase().indexOf(query) }))
    .filter(({ entry, index }) => index >= 0 || entry.title.toLowerCase().includes(query))
    .sort((a, b) => Number(b.entry.title.toLowerCase().includes(query)) - Number(a.entry.title.toLowerCase().includes(query)))
    .slice(0, 9);
  if (!matches.length) results.textContent = 'No matching articles.';
  for (const { entry, index } of matches) {
    const link = document.createElement('a');
    link.href = entry.page;
    link.textContent = entry.title;
    const detail = document.createElement('small');
    const offset = Math.max(0, index - 30);
    detail.textContent = (offset ? '…' : '') + entry.text.slice(offset, offset + 95) + '…';
    link.append(detail);
    results.append(link);
  }
}
search.addEventListener('input', showResults);
search.addEventListener('focus', showResults);
search.addEventListener('keydown', event => {
  if (event.key === 'ArrowDown') { event.preventDefault(); results.querySelector('a')?.focus(); }
  if (event.key === 'Escape') { results.hidden = true; }
});
document.addEventListener('focusin', e => { if (!e.target.closest('.search')) results.hidden = true; });
document.addEventListener('click', e => { if (!e.target.closest('.search')) results.hidden = true; });
for (const pre of document.querySelectorAll('article pre')) {
  const wrapper = document.createElement('div');
  wrapper.className = 'code-wrap';
  pre.replaceWith(wrapper);
  const button = document.createElement('button');
  button.className = 'copy';
  button.type = 'button';
  button.textContent = 'Copy';
  button.setAttribute('aria-label', 'Copy command or code');
  button.addEventListener('click', async () => {
    try {
      if (!navigator.clipboard) throw Error();
      await navigator.clipboard.writeText(pre.textContent);
      button.textContent = 'Copied';
    } catch {
      const range = document.createRange();
      range.selectNodeContents(pre);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      button.textContent = 'Selected';
    }
    setTimeout(() => { button.textContent = 'Copy'; }, 1600);
  });
  wrapper.append(pre, button);
}
