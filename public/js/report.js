'use strict';
(async () => {
  const main = $('main'); let d; try { d = await api('/report'); } catch (e) { main.append(errorBox(e)); return; }
  const t = d.totals, cell = (v, cls) => el(cls ? `td.${cls}` : 'td', v), table = (head, rows) => el('div.table-wrap', el('table', el('thead', el('tr', head.map(h => el('th', h)))), el('tbody', rows)));
  const progress = g => el('tr', cell(g.name || g.key), cell(g.papers), cell(g.found), cell(g.verified), cell(g.rejected), cell(g.expected ? `${g.missing}` : '—'), cell(g.unknown ? `${g.unknown}টি পরীক্ষার সংখ্যা অজানা` : ''), el('td', { style: 'min-width:140px' }, g.expected ? meter((g.expected - g.missing) / g.expected * 100) : ''));
  const head = ['নাম', 'পরীক্ষা', 'পাওয়া গেছে', 'Verified', 'ত্রুটিপূর্ণ', 'Missing', 'মন্তব্য', 'অগ্রগতি'];
  main.append(el('div.grid.tight', stat(t.questions, 'মোট প্রশ্ন (Unique)'), stat(t.original, 'Original প্রশ্ন'), stat(t.verified, 'Verified'), stat(t.unverified, 'Unverified'), stat(t.generated, 'Generated'), stat(t.rejected, 'ত্রুটিপূর্ণ বলে বাদ'), stat(t.missing, 'Missing'), stat(t.answerChecked, 'উত্তর যাচাই করা'), stat(t.sourceTags, 'Source Tag')),
    el('div.row', { style: 'margin:18px 0' }, el('a.btn', { href: '/api/report/export.xlsx' }, 'Excel Download'), el('a.btn.secondary', { href: '/api/report/export.csv' }, 'Missing তালিকা (CSV)'), el('a.btn.secondary', { href: '/api/report/export.csv?sheet=Question sources' }, 'সব প্রশ্নের Source (CSV)')),
    el('section.card', el('h3', 'এই সংখ্যাগুলোর মানে'), el('p', el('b', 'Verified: '), 'আসল প্রশ্নপত্রের স্ক্যানের সঙ্গে মিলিয়ে দেখা। ', el('b', 'Unverified: '), 'একটি উৎসে (প্রশ্নব্যাংক সাইট বা কোচিং বইয়ের পুনর্মুদ্রণ) পাওয়া গেছে, আসল প্রশ্নপত্রের সঙ্গে এখনো মেলানো হয়নি। ', el('b', 'উত্তর যাচাই করা: '), 'উত্তরটি আলাদাভাবে সমাধান করে মিলিয়ে দেখা হয়েছে। পরীক্ষায় শুধু এই প্রশ্নগুলোই আসে। ', el('b', 'ত্রুটিপূর্ণ: '), 'আসল পরীক্ষায় ছিল, কিন্তু ছাপার ভুল, সঠিক অপশন না থাকা বা চিত্র হারিয়ে যাওয়ায় ব্যবহার করা হয়নি। ', el('b', 'Missing: '), 'মূল প্রশ্নপত্রে ছিল, কিন্তু নির্ভরযোগ্য উৎসে পাওয়া যায়নি।')),
    el('section.card', el('h3', 'Board ও বিশ্ববিদ্যালয় অনুযায়ী'), table(head, d.institutions.map(progress))), el('section.card', el('h3', 'সাল অনুযায়ী'), table(head, d.years.map(progress))),
    el('section.card', el('h3', 'অধ্যায় অনুযায়ী'), table(['অধ্যায়', 'মোট', 'Verified', 'Board', 'Medical', 'Varsity', 'Engineering', 'Generated'], d.chapters.map(c => el('tr', cell(`${c.paper === 1 ? '১ম' : '২য়'} · ${c.name}`), cell(c.questions), cell(c.verified), cell(c.board), cell(c.medical), cell(c.varsity), cell(c.engineering), cell(c.generated))))));
  const list = el('div'), state = { category: '', year: '', page: 1 }; const names = { ...CATEGORY };
  const select = (key, options) => el('select', { style: 'max-width:200px', 'aria-label': key, onchange: e => { state[key] = e.target.value; state.page = 1; load(); } }, options.map(([v, x]) => el('option', { value: v }, x)));
  async function load() {
    try { const m = await api(`/report/missing?${new URLSearchParams(Object.entries(state).filter(([, v]) => v))}`); const go = p => { state.page = p; load(); };
      list.replaceChildren(el('p.muted', `${m.total}টি`), table(['ID', 'পরীক্ষা', 'সাল', 'পত্র', 'তথ্য', 'খোঁজার চেষ্টা', 'Source', 'Status', 'মন্তব্য'], m.items.map(x => el('tr', cell(x.id), cell([x.name, x.unit, x.session].filter(Boolean).join(' ')), cell(x.year), cell(x.paper || '—'), el('td', { style: 'white-space:normal;min-width:180px' }, x.info), el('td', { style: 'white-space:normal;min-width:200px' }, x.attempts), el('td', x.url ? el('a', { href: x.url, target: '_blank', rel: 'noopener noreferrer nofollow' }, 'লিংক') : '—'), cell(x.status), el('td', { style: 'white-space:normal;min-width:200px' }, x.remarks)))), el('div.pager', el('button.btn.secondary.small', { disabled: m.page <= 1, onclick: () => go(m.page - 1) }, '← আগের'), `${m.page} / ${m.pages}`, el('button.btn.secondary.small', { disabled: m.page >= m.pages, onclick: () => go(m.page + 1) }, 'পরের →'))); } catch (e) { list.replaceChildren(errorBox(e)); }
  }
  main.append(el('section.card', el('h3', 'Missing প্রশ্নের তালিকা'), el('div.row', select('category', [['', 'সব Standard'], ...Object.entries(names)]), select('year', [['', 'সব সাল'], ...d.years.map(y => [y.key, y.key])])), list)); load();
  const faulty = el('div');
  async function more(page) {
    try {
      const r = await api(`/report/rejected?page=${page}`), text = v => el('td', { style: 'white-space:normal;min-width:240px' }, v);
      faulty.replaceChildren(el('p.muted', `${r.total}টি`), table(['পরীক্ষা', 'প্রশ্ন', 'বাদ দেওয়ার কারণ', 'Source'], r.items.map(x => el('tr', cell(x.exams.join(', ')), rich(text(''), x.text || '—'), rich(text(''), x.reason), el('td', x.url ? el('a', { href: x.url, target: '_blank', rel: 'noopener noreferrer nofollow' }, 'লিংক') : '—')))),
        el('div.pager', el('button.btn.secondary.small', { disabled: page <= 1, onclick: () => more(page - 1) }, '← আগের'), `${page} / ${r.pages}`, el('button.btn.secondary.small', { disabled: page >= r.pages, onclick: () => more(page + 1) }, 'পরের →')));
    } catch (e) { faulty.replaceChildren(errorBox(e)); }
  }
  main.append(el('section.card', el('h3', 'ত্রুটিপূর্ণ মূল প্রশ্ন'), faulty)); more(1);
})();
