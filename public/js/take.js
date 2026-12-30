'use strict';
(async () => {
  const main = $('main'), id = params.get('id'); let exam;
  try { exam = await api(`/practice/attempts/${encodeURIComponent(id || '')}`); }
  catch (e) { if (e.status === 401) { location.href = loginUrl(); return; } main.replaceChildren(el('div.container.narrow', errorBox(e), el('p', el('a.btn', { href: '/' }, 'হোমে যাও')))); return; }
  if (exam.status === 'completed') showResult(exam); else runExam(exam);

  function runExam(x) {
    const n = x.questions.length, skew = Date.parse(x.serverTime) - Date.now(), deadline = Date.parse(x.deadlineAt), key = `attempt-${x.id}`;
    const answers = x.answers.slice(), marked = x.marked.slice(), times = x.times.slice(); let now = 0, since = Date.now(), done = false, ticker, retry;
    // The server copy is the main one. A local copy covers answers typed while offline or right before a refresh.
    const unsent = new Set();
    try { const local = JSON.parse(localStorage.getItem(key) || 'null'); if (local) { now = Math.min(n - 1, local.now || 0); for (const [i, a, m] of local.unsent || []) { answers[i] = a; marked[i] = m; unsent.add(i); } } } catch { /* storage may be blocked */ }
    const remember = () => { try { localStorage.setItem(key, JSON.stringify({ now, unsent: [...unsent].map(i => [i, answers[i], marked[i]]) })); } catch { /* storage may be blocked */ } };
    const clock = el('div.timer', { role: 'timer', 'aria-label': 'বাকি সময়' }), progress = el('span.chip.green'), saveState = el('span.small.muted', { role: 'status' }), bar = meter(0);
    const submit = el('button.btn', { type: 'button', onclick: () => ask() }, 'জমা দাও'), card = el('section.card', { 'aria-live': 'polite' }), palette = el('div.palette');
    const legend = (style, t) => el('span', el('i', { style }), t);
    main.replaceChildren(el('div.exam-top', el('div.inner', el('h1', x.title), progress, clock, submit), bar), el('div.container', el('div.exam-layout', card, el('aside.card', { style: 'margin:0' }, el('h3', 'প্রশ্ন তালিকা'), palette, el('div.legend', legend('background:var(--ok-bg);border-color:var(--ok-line)', 'উত্তর দেওয়া'), legend('', 'উত্তর নেই'), legend('background:#e08a00;border-radius:50%', 'Review')), el('p', { style: 'margin:12px 0 0' }, saveState)))));
    for (let i = 0; i < n; i++) palette.append(el('button', { type: 'button', onclick: () => go(i) }, String(i + 1)));
    // The time spent on a question is added when leaving it.
    const track = () => { const t = Date.now(); times[now] += (t - since) / 1000; since = t; };
    async function save(i) {
      unsent.add(i); remember(); saveState.textContent = 'সংরক্ষণ হচ্ছে…';
      try { await api(`/practice/attempts/${x.id}`, 'PATCH', { index: i, answer: answers[i], marked: marked[i], seconds: Math.round(times[i] * 10) / 10 }); unsent.delete(i); remember(); saveState.textContent = unsent.size ? 'কিছু উত্তর পাঠানো বাকি' : 'সব উত্তর সংরক্ষিত'; }
      catch (e) { if (e.status === 409) { finish(); return; } saveState.textContent = 'সংযোগ নেই — উত্তর এই device-এ রাখা আছে, আবার পাঠানো হবে'; clearTimeout(retry); retry = setTimeout(() => { if (!done) [...unsent].forEach(save); }, 5000); }
    }
    function go(i) { if (i < 0 || i >= n || i === now) return; track(); const from = now; now = i; save(from); draw(); card.scrollIntoView({ block: 'nearest' }); }
    function sync() {
      const count = answers.filter(Boolean).length; progress.textContent = `${count} / ${n}`; bar.firstChild.style.width = `${count / n * 100}%`;
      [...palette.children].forEach((b, i) => { b.className = [answers[i] && 'answered', marked[i] && 'marked', i === now && 'now'].filter(Boolean).join(' '); b.setAttribute('aria-label', `প্রশ্ন ${i + 1}${answers[i] ? ', উত্তর দেওয়া' : ''}${marked[i] ? ', review' : ''}`); });
    }
    function draw() {
      const q = x.questions[now], pick = l => { track(); answers[now] = l; draw(); save(now); };
      card.replaceChildren(el('p.small.muted', `প্রশ্ন ${now + 1} / ${n}`), ...[q.passage && rich(el('div.passage'), q.passage), q.image && el('img.q-image', { src: q.image, alt: 'প্রশ্নের চিত্র' })].filter(Boolean), rich(el('p.q-text'), q.text),
        el('div.opts', { role: 'group', 'aria-label': 'Options' }, q.options.map((o, i) => el(`button.opt${answers[now] === LETTERS[i] ? '.picked' : ''}`, { type: 'button', 'aria-pressed': String(answers[now] === LETTERS[i]), onclick: () => pick(LETTERS[i]) }, el('b', BN[LETTERS[i]]), rich(el('span'), o)))),
        el('div.row.between', { style: 'margin-top:18px' }, el('div.row', el('button.btn.secondary.small', { type: 'button', disabled: !now, onclick: () => go(now - 1) }, '← আগের'), el('button.btn.secondary.small', { type: 'button', disabled: now === n - 1, onclick: () => go(now + 1) }, 'পরের →')),
          el('div.row', el('button.btn.ghost.small', { type: 'button', disabled: !answers[now], onclick: () => pick('') }, 'উত্তর মুছো'), el('button.btn.secondary.small', { type: 'button', 'aria-pressed': String(marked[now]), onclick: () => { marked[now] = !marked[now]; draw(); save(now); } }, marked[now] ? '★ Review চিহ্ন তুলে নাও' : '☆ Review-এর জন্য রাখো'))));
      sync(); remember();
    }
    function ask() {
      const blank = answers.filter(a => !a).length, review = marked.filter(Boolean).length;
      const d = el('dialog', el('h2', 'পরীক্ষা জমা দেবে?'), el('p', `উত্তর দিয়েছ ${n - blank}টি, বাকি ${blank}টি${review ? `, Review চিহ্ন ${review}টি` : ''}।`), el('div.row', el('button.btn', { type: 'button', onclick: () => { d.close(); finish(); } }, 'হ্যাঁ, জমা দাও'), el('button.btn.secondary', { type: 'button', onclick: () => d.close() }, 'পরীক্ষায় ফিরে যাও')));
      d.addEventListener('close', () => d.remove()); document.body.append(d); d.showModal();
    }
    async function finish() {
      if (done) return; done = true; track(); clearInterval(ticker); submit.disabled = true; submit.textContent = 'জমা হচ্ছে…'; document.querySelector('dialog')?.close();
      try { const r = await api(`/practice/attempts/${x.id}/submit`, 'POST', { answers, times }); try { localStorage.removeItem(key); } catch { /* ignore */ } removeEventListener('beforeunload', leaving); showResult(r); scrollTo(0, 0); }
      catch (e) { done = false; since = Date.now(); submit.disabled = false; submit.textContent = 'আবার জমা দাও'; toast(`জমা হয়নি: ${e.message}`); if (deadline - Date.now() - skew > 0) ticker = setInterval(tick, 500); else setTimeout(finish, 4000); }
    }
    function tick() { const left = (deadline - Date.now() - skew) / 1000; clock.textContent = fmtTime(Math.ceil(left)); clock.classList.toggle('urgent', left < 60); if (left <= 0) finish(); }
    const leaving = () => { track(); remember(); };
    addEventListener('beforeunload', leaving);
    addEventListener('keydown', e => { if (done || document.querySelector('dialog') || e.ctrlKey || e.metaKey || e.altKey) return; if (e.key === 'ArrowRight') go(now + 1); else if (e.key === 'ArrowLeft') go(now - 1); else if (/^[1-5]$/.test(e.key) && e.key <= x.questions[now].options.length) { track(); answers[now] = LETTERS[e.key - 1]; draw(); save(now); } });
    draw(); [...unsent].forEach(save); tick(); ticker = setInterval(tick, 500);
  }

  function showResult(x) {
    document.body.classList.remove('exam-page'); if (!document.querySelector('.topbar')) shell();
    const r = x.result, box = el('main.container'), modified = el('div'); main.replaceChildren(box);
    const breakdown = (title, rows, label) => el('section.card', el('h3', title), rows.map(g => el('div.bar-row', el('span', label(g)), el('div.stack', { role: 'img', 'aria-label': `সঠিক ${g.correct}, ভুল ${g.wrong}, বাদ ${g.skipped}` }, el('i.c', { style: `width:${g.correct / g.total * 100}%` }), el('i.w', { style: `width:${g.wrong / g.total * 100}%` })), el('span.num', `${g.correct}/${g.total} · ${Math.round(g.percent)}%`))));
    function drawModified(m) { modified.replaceChildren(m ? el('div.stat', el('strong', `${m.mark} / ${r.totalMarks}`), el('span', `পরিবর্তিত ফল — Negative ${m.penalty}%, কাটা গেছে ${m.negativeMarks}`)) : el('p.small.muted', { style: 'margin:0' }, 'এখানে Negative marking বদলে নতুন নম্বর দেখতে পারো। মূল ফল বদলাবে না।')); }
    const custom = el('input', { type: 'number', min: 0, max: 100, placeholder: 'Custom %', 'aria-label': 'Custom negative %', style: 'max-width:120px' });
    const recalc = async body => { try { const d = await api(`/practice/attempts/${x.id}/recalculate`, 'POST', body); drawModified(d.modified); } catch (e) { toast(e.message); } };
    box.append(el('div.page-head', el('h1', x.title), el('p', fmtDate(x.submittedAt))),
      el('section.card', el('div.row.between', el('div', el('div.score', `${r.mark} / ${r.totalMarks}`), el('div.muted', `মূল ফল · Negative ${r.penalty}%`)), el('div.row', el('a.btn', { href: '/tests.html' }, 'আরও পরীক্ষা'), el('a.btn.secondary', { href: '/me.html' }, 'আমার অগ্রগতি'))),
        el('div.grid.tight', { style: 'margin-top:18px' }, stat(r.totalQuestions, 'মোট প্রশ্ন'), stat(r.correct, 'সঠিক'), stat(r.wrong, 'ভুল'), stat(r.skipped, 'উত্তর দাওনি'), stat(`${r.accuracy}%`, 'Accuracy'), stat(r.negativeMarks, 'Negative নম্বর'), stat(fmtTime(r.seconds), 'সময় লেগেছে'), stat(`${Math.round(r.seconds / r.totalQuestions)} সে.`, 'প্রতি প্রশ্নে গড়'))),
      el('section.card', el('h3', 'Negative marking বদলে দেখো'), el('div.row', { style: 'margin-bottom:12px' }, el('button.btn.secondary.small', { type: 'button', onclick: () => recalc({ enabled: false }) }, 'বন্ধ'), [25, 33, 50, 100].map(p => el('button.btn.secondary.small', { type: 'button', onclick: () => recalc({ penalty: p }) }, `${p}%`)), custom, el('button.btn.small', { type: 'button', onclick: () => custom.value !== '' && recalc({ penalty: Number(custom.value) }) }, 'হিসাব করো'), el('button.btn.ghost.small', { type: 'button', onclick: () => recalc({ reset: true }) }, 'মুছে ফেলো')), modified));
    drawModified(x.modified);
    const a = x.analysis, names = Object.fromEntries(a.chapter.map(c => [c.key, c.name]));
    box.append(breakdown('অধ্যায়ভিত্তিক ফল', a.chapter, g => g.name), breakdown('Standard অনুযায়ী', a.standard, g => CATEGORY[g.key] || 'Practice'), breakdown('Difficulty অনুযায়ী', a.difficulty, g => DIFFICULTY[g.key]),
      el('section.card', el('h3', 'সময় ও দুর্বল অধ্যায়'), el('div.grid.tight', stat(`${a.time.correct} সে.`, 'সঠিক প্রশ্নে গড় সময়'), stat(`${a.time.wrong} সে.`, 'ভুল প্রশ্নে গড় সময়'), stat(`${a.time.skipped} সে.`, 'বাদ দেওয়া প্রশ্নে')), a.weak.length ? el('p', { style: 'margin:14px 0 0' }, 'আবার পড়া দরকার: ', a.weak.map((k, i) => [i ? ', ' : '', el('a', { href: `/study.html?chapter=${k}` }, names[k])])) : el('p', { style: 'margin:14px 0 0' }, 'সব অধ্যায়ে ৫০% বা তার বেশি সঠিক হয়েছে।')));
    const list = el('div'), counts = { '': r.totalQuestions, c: r.correct, w: r.wrong, s: r.skipped }; let filter = '';
    const tabs = el('div.tabs'); const draw = () => { tabs.replaceChildren(...[['', 'সব'], ['c', 'সঠিক'], ['w', 'ভুল'], ['s', 'উত্তর দাওনি']].map(([k, t]) => el('button', { type: 'button', 'aria-pressed': String(filter === k), onclick: () => { filter = k; draw(); } }, `${t} (${counts[k]})`))); list.replaceChildren(...x.questions.map((q, i) => q && (!filter || x.outcome[i] === filter) ? questionCard(q, { number: i + 1, chosen: x.answers[i], outcome: x.outcome[i] }) : null).filter(Boolean)); if (!list.childNodes.length) list.append(el('div.card.empty', 'এই তালিকায় কোনো প্রশ্ন নেই।')); };
    box.append(el('div.section-title', el('h2', 'সব প্রশ্নের উত্তর ও ব্যাখ্যা')), tabs, list); draw();
  }
})();
