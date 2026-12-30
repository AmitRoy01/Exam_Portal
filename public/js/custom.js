'use strict';
(async () => {
  const main = $('main'); let facets; try { facets = await api('/bank/facets'); } catch (e) { main.append(errorBox(e)); return; }
  const only = params.get('chapter'), known = facets.papers.flatMap(p => p.chapters.map(c => c.id));
  const c = { standard: 'mixed', papers: [1, 2], chapters: known.includes(only) ? [only] : [], count: 20, minutes: 20, penalty: 25, randomQuestions: true, shuffleOptions: true, difficulty: [], origin: 'original', mix: { board: 25, medical: 25, varsity: 25, engineering: 25 } };
  if (c.chapters.length) c.papers = [Number(only[0])];
  const info = el('div', { role: 'status' }), error = el('div'); let timer;
  async function check() { clearTimeout(timer); timer = setTimeout(async () => { try { const a = await api('/practice/availability', 'POST', c); info.replaceChildren(el(`div.alert${a.total < c.count ? '.error' : ''}`, a.total < c.count ? `এই সেটিংসে ${a.total}টি প্রশ্ন আছে, ${c.count}টির বদলে ${a.total}টি দিয়ে পরীক্ষা হবে।` : `এই সেটিংসে ${a.total}টি প্রশ্ন থেকে বাছাই হবে।`)); } catch (e) { info.replaceChildren(errorBox(e)); } }, 250); }
  const choice = (label, key, values, unit, max) => {
    const input = el('input', { type: 'number', min: 1, max, 'aria-label': `${label} (Custom)`, style: 'max-width:130px' }), tabs = el('div.tabs', { style: 'margin:0' });
    const sync = () => { tabs.replaceChildren(...values.map(v => el('button', { type: 'button', 'aria-pressed': String(c[key] === v), onclick: () => { c[key] = v; sync(); check(); } }, `${v}${unit}`))); input.value = c[key]; };
    input.addEventListener('input', () => { c[key] = Number(input.value); [...tabs.children].forEach((b, i) => b.setAttribute('aria-pressed', String(values[i] === c[key]))); check(); }); sync();
    return el('fieldset', el('legend', label), el('div.row', tabs, input));
  };
  const radio = (label, key, options) => { const tabs = el('div.tabs', { style: 'margin:0' }), sync = () => tabs.replaceChildren(...options.map(([v, t]) => el('button', { type: 'button', 'aria-pressed': String(JSON.stringify(c[key]) === JSON.stringify(v)), onclick: () => { c[key] = v; if (key === 'papers') { c.chapters = []; drawChapters(); } if (key === 'standard') drawMix(); sync(); check(); } }, t))); sync(); return el('fieldset', el('legend', label), tabs); };
  const chapters = el('div.checks'), mix = el('div');
  function drawChapters() {
    const list = facets.papers.filter(p => c.papers.includes(p.paper)).flatMap(p => p.chapters.map(x => ({ ...x, paper: p.paper })));
    chapters.replaceChildren(el('label.check', el('input', { type: 'checkbox', checked: !c.chapters.length, onchange: () => { c.chapters = []; drawChapters(); check(); } }), el('strong', 'সব অধ্যায়')), ...list.map(x => el('label.check', el('input', { type: 'checkbox', checked: c.chapters.includes(x.id), onchange: e => { c.chapters = e.target.checked ? [...c.chapters, x.id] : c.chapters.filter(y => y !== x.id); drawChapters(); check(); } }), `${x.paper === 1 ? '১ম' : '২য়'} পত্র · ${x.no}. ${x.name} (${x.count})`)));
  }
  function drawMix() { mix.replaceChildren(...(c.standard !== 'mixed' ? [] : [el('fieldset', el('legend', 'Mixed অনুপাত (%)'), el('div.grid.tight', Object.entries(CATEGORY).map(([k, t]) => el('label', t, el('input', { type: 'number', min: 0, max: 100, value: String(c.mix[k]), oninput: e => { c.mix[k] = Number(e.target.value); check(); } })))))])); }
  const toggle = (key, label) => el('label.check', el('input', { type: 'checkbox', checked: c[key], onchange: e => { c[key] = e.target.checked; } }), label);
  const penalty = el('input', { type: 'number', min: 0, max: 100, value: '25', style: 'max-width:110px', 'aria-label': 'Negative marking %', oninput: e => { c.penalty = Number(e.target.value); } });
  const start = el('button.btn', { type: 'button' }, 'পরীক্ষা শুরু করো');
  start.addEventListener('click', async () => { if (!await session) { location.href = loginUrl(); return; } start.disabled = true; try { const d = await api('/practice/start', 'POST', { config: c }); location.href = `/take.html?id=${d.id}`; } catch (e) { error.replaceChildren(errorBox(e)); start.disabled = false; } });
  drawChapters(); drawMix(); check();
  main.append(el('div.card', radio('Standard', 'standard', [...Object.entries(CATEGORY), ['mixed', 'Mixed']]), mix, radio('পত্র', 'papers', [[[1], '১ম পত্র'], [[2], '২য় পত্র'], [[1, 2], 'দুই পত্র']]), el('fieldset', el('legend', 'অধ্যায় (এক বা একাধিক)'), chapters),
    choice('প্রশ্ন সংখ্যা', 'count', [20, 30, 50, 60, 100], 'টি', 200), choice('সময়', 'minutes', [20, 30, 45, 60, 90, 120], ' মিনিট', 360),
    el('fieldset', el('legend', 'Difficulty'), el('div.row', Object.entries(DIFFICULTY).map(([k, t]) => el('label.check', el('input', { type: 'checkbox', onchange: e => { c.difficulty = e.target.checked ? [...c.difficulty, k] : c.difficulty.filter(x => x !== k); check(); } }), t)), el('span.small.muted', 'কিছু না বাছলে সব'))),
    radio('প্রশ্নের উৎস', 'origin', [['original', 'শুধু Original'], ['generated', 'শুধু Generated'], ['both', 'Original + Generated']]), el('fieldset', el('legend', 'Negative marking (%)'), el('div.row', penalty, el('span.small.muted', '0 দিলে Negative থাকবে না'))), el('fieldset', el('legend', 'অন্যান্য'), el('div.row', toggle('randomQuestions', 'এলোমেলো প্রশ্ন'), toggle('shuffleOptions', 'এলোমেলো Option'))), info, error, el('div', { style: 'margin-top:14px' }, start)));
})();
