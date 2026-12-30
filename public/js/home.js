'use strict';
(async () => {
  const main = $('main');
  main.append(el('section.hero', el('span.eyebrow', 'HSC 1st & 2nd Paper'), el('h1', 'Board থেকে Admission — এক জায়গায় Physics প্রস্তুতি'), el('p', 'অধ্যায় ধরে প্রশ্ন পড়ো, Model Test দাও, ভুলগুলো আবার অনুশীলন করো।'),
    el('div.row', { style: 'margin-top:18px' }, el('a.btn.secondary', { href: '/study.html' }, 'পড়া শুরু করো'), el('a.btn.secondary', { href: '/custom.html' }, 'নিজে পরীক্ষা বানাও'))));
  const resume = el('div'), stats = el('div.grid.tight'), chapters = el('div'), teacher = el('div'); main.append(resume, stats, chapters, teacher);
  try {
    const [facets, user] = await Promise.all([api('/bank/facets'), session]), summary = user ? await api('/me/summary').catch(() => null) : null;
    if (summary) for (const a of summary.active) resume.append(el('div.alert.row.between', { style: 'margin-bottom:14px' }, el('span', `চলমান পরীক্ষা: ${a.title}`), el('a.btn.small', { href: `/take.html?id=${a.id}` }, 'আবার শুরু করো')));
    stats.append(stat(facets.total, 'মোট প্রশ্ন'), stat(facets.solved, 'সমাধান যাচাই করা'), stat(facets.verified, 'মূল প্রশ্নপত্রের সাথে মেলানো'), ...Object.entries(CATEGORY).map(([k, label]) => stat(facets.institutions.filter(i => i.category === k).length, `${label} উৎস`)), summary ? stat(summary.totals.exams, 'তোমার দেওয়া পরীক্ষা') : null);
    [...stats.childNodes].filter(n => n.nodeType === 3).forEach(n => n.remove());
    for (const p of facets.papers) chapters.append(el('div.section-title', el('h2', p.name)), el('div.grid', p.chapters.map(c => {
      const mine = summary?.chapters.find(x => x.id === c.id);
      return el('a.card.chapter-card', { href: `/tests.html?chapter=${c.id}`, style: 'margin:0' }, el('span.no', `অধ্যায় ${c.no} · ${c.count}টি প্রশ্ন`), el('h3', c.name), mine ? [meter(mine.total ? mine.solved / mine.total * 100 : 0), el('span.no', `${mine.solved}টি সমাধান${mine.accuracy === null ? '' : ` · সঠিক ${mine.accuracy}%`}`)] : null);
    })));
  } catch (e) { chapters.append(errorBox(e)); }
  try { // Exams published by the teacher (Google Drive papers and the built-in exam).
    const exams = await api('/exams'); if (!exams.length) return;
    teacher.append(el('div.section-title', el('h2', 'শিক্ষকের দেওয়া পরীক্ষা')), el('div.grid', exams.map(x => el('article.card', { style: 'margin:0' }, el('h3', x.title), el('p.exam-meta', el('span.chip', `${x.questionCount} প্রশ্ন`), el('span.chip', `${x.durationMinutes} মিনিট`), el('span.chip', x.negativePercentage ? `−${x.negativePercentage}%` : 'Negative নেই')), el('a.btn.small', { href: `/exam.html?id=${encodeURIComponent(x.id)}` }, 'পরীক্ষা দাও')))));
  } catch { /* the question bank works without them */ }
})();
