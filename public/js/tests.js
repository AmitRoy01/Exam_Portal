'use strict';
(async () => {
  const main = $('main'); let facets, data;
  try { [facets, data] = await Promise.all([api('/bank/facets'), api('/practice/tests')]); } catch (e) { main.append(errorBox(e)); return; }
  let chapterId = params.get('chapter') || '1-01', standard = params.get('standard') || 'board';
  async function start(test, button) {
    if (!await session) { location.href = loginUrl(); return; }
    button.disabled = true;
    try { const d = await api('/practice/start', 'POST', { testId: test.id, shuffleOptions: $('shuffle').checked }); location.href = `/take.html?id=${d.id}`; } catch (e) { toast(e.message); button.disabled = false; }
  }
  function draw() {
    const paper = facets.papers.find(p => p.chapters.some(c => c.id === chapterId)) || facets.papers[0], chapter = paper.chapters.find(c => c.id === chapterId) || paper.chapters[0]; chapterId = chapter.id;
    history.replaceState(null, '', `?chapter=${chapterId}&standard=${standard}`);
    const pick = el('select', { 'aria-label': 'অধ্যায়', onchange: e => { chapterId = e.target.value; draw(); } }, paper.chapters.map(c => el('option', { value: c.id }, `${c.no}. ${c.name}`))); pick.value = chapterId;
    const tests = data.tests.filter(t => t.chapter === chapterId && t.standard === standard), rule = data.standards[standard], groups = new Map();
    for (const t of tests) { if (!groups.has(t.group)) groups.set(t.group, []); groups.get(t.group).push(t); }
    const nameOf = code => code === 'mixed' ? 'অন্যান্য বিশ্ববিদ্যালয়' : facets.institutions.find(i => i.code === code)?.name || '';
    const card = t => { const b = el('button.btn.small', { type: 'button' }, 'পরীক্ষা শুরু'); b.addEventListener('click', () => start(t, b)); return el('article.card', { style: 'margin:0' }, el('h3', `Model Test ${t.no}`), el('p.exam-meta', el('span.chip', `${t.count} প্রশ্ন`), el('span.chip', `${t.minutes} মিনিট`), el('span.chip', t.penalty ? `−${t.penalty}%` : 'Negative নেই'), t.full ? null : el('span.chip.yellow', { title: `পূর্ণ Test হয় ${rule.size}টি প্রশ্নে; এই অংশে এতগুলোই পাওয়া গেছে` }, 'আংশিক')), t.best ? el('p.small', `সেরা: ${t.best.mark} / ${t.best.total}`) : null, b); };
    main.replaceChildren(el('div.tabs', facets.papers.map(p => el('button', { type: 'button', 'aria-pressed': String(p === paper), onclick: () => { chapterId = p.chapters[0].id; draw(); } }, p.name))),
      el('div.row', { style: 'margin-bottom:16px' }, el('div.grow', { style: 'min-width:240px;max-width:460px' }, pick), el('label.check', el('input', { id: 'shuffle', type: 'checkbox' }), 'Option এলোমেলো করো'), el('a', { href: `/study.html?chapter=${chapterId}&paper=${paper.paper}` }, 'এই অধ্যায় পড়ো')),
      el('div.tabs', Object.entries(data.standards).map(([k, s]) => el('button', { type: 'button', 'aria-pressed': String(k === standard), onclick: () => { standard = k; draw(); } }, `${s.title} (${data.tests.filter(t => t.chapter === chapterId && t.standard === k).length})`)), el('a.btn.secondary.small', { href: `/custom.html?chapter=${chapterId}` }, 'Test Yourself')),
      ...(tests.length ? [...groups].map(([code, list]) => el('section', code ? el('h2', { style: 'margin:20px 0 12px' }, nameOf(code)) : null, el('div.grid', list.map(card)))) : [el('div.card.empty', 'এই অধ্যায়ে এই Standard-এর কোনো প্রশ্ন এখনো সংগ্রহ করা যায়নি।')]));
  }
  draw();
})();
