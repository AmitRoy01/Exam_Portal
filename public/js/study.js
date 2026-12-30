'use strict';
(async () => {
  const keys = ['paper', 'chapter', 'category', 'institution', 'year', 'difficulty', 'type', 'status', 'check', 'mine', 'q', 'page'];
  const state = Object.fromEntries(keys.map(k => [k, params.get(k) || ''])); let hide = false;
  const results = $('results'), filters = $('filters');
  let facets; try { facets = await api('/bank/facets'); } catch (e) { results.append(errorBox(e)); return; }
  const user = await session;
  const select = (key, label, options) => { const s = el('select', { onchange: () => { state[key] = s.value; if (key === 'paper') state.chapter = ''; if (key === 'category') state.institution = ''; state.page = ''; drawFilters(); load(); } }, options.map(([v, t]) => el('option', { value: v }, t))); s.value = state[key]; return el('label', label, s); };
  function drawFilters() {
    const chapters = facets.papers.filter(p => !state.paper || String(p.paper) === state.paper).flatMap(p => p.chapters.map(c => [c.id, `${p.paper === 1 ? '১ম' : '২য়'} · ${c.no}. ${c.name} (${c.count})`]));
    const inst = facets.institutions.filter(i => !state.category || i.category === state.category).map(i => [i.code, `${i.name} (${i.count})`]);
    filters.replaceChildren(el('button.btn.secondary.small.only-mobile', { type: 'button', onclick: () => filters.classList.toggle('closed') }, 'Filter খোলো / বন্ধ করো'),
      select('paper', 'পত্র', [['', 'দুই পত্র'], ['1', '১ম পত্র'], ['2', '২য় পত্র']]), select('chapter', 'অধ্যায়', [['', 'সব অধ্যায়'], ...chapters]),
      select('category', 'Standard', [['', 'সব'], ...Object.entries(CATEGORY)]), select('institution', 'Board / বিশ্ববিদ্যালয়', [['', 'সব'], ...inst]), select('year', 'সাল', [['', '২০১৫–২০২৬'], ...facets.years.map(y => [String(y.year), `${y.year} (${y.count})`])]),
      select('difficulty', 'Difficulty', [['', 'সব'], ...Object.entries(DIFFICULTY)]), select('type', 'প্রশ্নের ধরন', [['', 'সব'], ...Object.entries(TYPE)]), select('status', 'Verification', [['', 'সব'], ['verified', 'Verified'], ['unverified', 'Unverified'], ['generated', 'Generated']]), select('check', 'উত্তর', [['', 'সব'], ['solved', 'সমাধান করে যাচাই করা'], ['source', 'এখনো যাচাই হয়নি']]),
      ...(user ? [select('mine', 'আমার তালিকা', [['', 'সব প্রশ্ন'], ['bookmarked', 'Bookmark'], ['favourite', 'Favourite'], ['wrong', 'ভুল করেছি'], ['unsolved', 'Unsolved'], ['read', 'পড়া হয়েছে']])] : []),
      el('label.check', el('input', { type: 'checkbox', checked: hide, onchange: e => { hide = e.target.checked; load(); } }), 'উত্তর লুকিয়ে রাখো'),
      el('button.btn.secondary.small', { type: 'button', onclick: () => { keys.forEach(k => { state[k] = ''; }); $('q').value = ''; drawFilters(); load(); } }, 'Filter মুছে ফেলো'));
  }
  let ticket = 0;
  async function load() {
    const query = new URLSearchParams(Object.entries(state).filter(([, v]) => v)), mine = ++ticket; history.replaceState(null, '', `${location.pathname}${query.size ? `?${query}` : ''}`);
    try {
      const d = await api(`/bank/questions?${query}`); if (mine !== ticket) return; // A newer search has started.
      results.replaceChildren(el('p.muted', { style: 'margin:14px 0 0' }, `${d.total}টি প্রশ্ন পাওয়া গেছে`), ...d.items.map((q, i) => questionCard(q, { number: (d.page - 1) * d.size + i + 1, tools: true, state: d.state[q.id], hideAnswer: hide })));
      if (!d.total) results.append(el('div.card.empty', 'এই Filter বা লেখায় কোনো প্রশ্ন নেই। কম শব্দ দিয়ে খোঁজো অথবা Filter মুছে দাও।'));
      const go = p => { state.page = String(p); load(); scrollTo({ top: 0 }); };
      if (d.pages > 1) results.append(el('div.pager', el('button.btn.secondary.small', { disabled: d.page <= 1, onclick: () => go(d.page - 1) }, '← আগের'), el('span', `${d.page} / ${d.pages}`), el('button.btn.secondary.small', { disabled: d.page >= d.pages, onclick: () => go(d.page + 1) }, 'পরের →')));
      if (user) watch(d.items);
    } catch (e) { if (mine === ticket) results.replaceChildren(errorBox(e)); }
  }
  // "Recently viewed": a question counts as viewed after staying on screen for 3 seconds.
  let observer; const seen = new Set();
  function watch(items) {
    observer?.disconnect(); const timers = new Map();
    observer = new IntersectionObserver(entries => entries.forEach(x => { const id = x.target.id.slice(2); clearTimeout(timers.get(id)); if (x.isIntersecting && !seen.has(id)) timers.set(id, setTimeout(() => { seen.add(id); api(`/me/questions/${id}`, 'POST', { viewed: true }).catch(() => seen.delete(id)); }, 3000)); }), { threshold: 0.6 });
    items.forEach(q => { const n = $(`q-${q.id}`); if (n) observer.observe(n); });
  }
  $('q').value = state.q; $('searchForm').addEventListener('submit', e => { e.preventDefault(); state.q = $('q').value.trim(); state.page = ''; load(); });
  if (user) api('/me/searches').then(list => $('history').append(...list.map(s => el('option', { value: s })))).catch(() => {});
  drawFilters(); load();
})();
