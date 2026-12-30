'use strict';
// Builds custom exams ("Test Yourself") and analyses finished ones. No database access here.
const bank = require('./bank');
const { secure, shuffle } = require('./random');
const { round } = require('./scoring');
const MAX_QUESTIONS = 200, MAX_MINUTES = 360;

class ConfigError extends Error { constructor(message) { super(message); this.status = 400; } }

function parseConfig(input = {}) {
  const standard = input.standard;
  if (![...bank.CATEGORIES, 'mixed'].includes(standard)) throw new ConfigError('Standard নির্বাচন করো।');
  const count = Number(input.count), minutes = Number(input.minutes), penalty = Number(input.penalty ?? 25);
  if (!Number.isInteger(count) || count < 1 || count > MAX_QUESTIONS) throw new ConfigError(`প্রশ্ন সংখ্যা 1–${MAX_QUESTIONS} হতে হবে।`);
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > MAX_MINUTES) throw new ConfigError(`সময় 1–${MAX_MINUTES} মিনিট হতে হবে।`);
  if (!Number.isFinite(penalty) || penalty < 0 || penalty > 100) throw new ConfigError('Negative marking 0–100% হতে হবে।');
  const papers = (Array.isArray(input.papers) ? input.papers : [1, 2]).map(Number).filter(p => p === 1 || p === 2);
  if (!papers.length) throw new ConfigError('কমপক্ষে একটি পত্র নির্বাচন করো।');
  const chapters = Array.isArray(input.chapters) ? [...new Set(input.chapters.map(String))] : [];
  if (chapters.some(c => !bank.chapterById.has(c))) throw new ConfigError('অধ্যায় সঠিক নয়।');
  const difficulty = (Array.isArray(input.difficulty) ? input.difficulty : []).filter(d => bank.DIFFICULTIES.includes(d));
  const origin = ['original', 'generated', 'both'].includes(input.origin) ? input.origin : 'original';
  const mix = {};
  for (const c of bank.CATEGORIES) { const n = Number(input.mix?.[c] ?? 25); if (!Number.isFinite(n) || n < 0 || n > 100) throw new ConfigError('Mixed অনুপাত 0–100 হতে হবে।'); mix[c] = n; }
  if (standard === 'mixed' && !Object.values(mix).some(Boolean)) throw new ConfigError('Mixed অনুপাত দাও।');
  return { standard, count, minutes, penalty, papers, chapters, difficulty, origin, mix, randomQuestions: input.randomQuestions !== false, shuffleOptions: input.shuffleOptions !== false };
}
// Splits `count` by ratio using the largest-remainder method, so the parts always add up to `count`.
function distribute(count, ratio) {
  const keys = Object.keys(ratio).filter(k => ratio[k] > 0), sum = keys.reduce((n, k) => n + ratio[k], 0);
  const parts = keys.map(k => ({ k, exact: count * ratio[k] / sum })).map(p => ({ ...p, n: Math.floor(p.exact) }));
  let left = count - parts.reduce((n, p) => n + p.n, 0);
  for (const p of parts.slice().sort((a, b) => (b.exact - b.n) - (a.exact - a.n))) { if (!left) break; p.n++; left--; }
  return Object.fromEntries(parts.map(p => [p.k, p.n]));
}
function basePool(config) {
  return bank.examPool.filter(q => config.papers.includes(q.paper) && (!config.chapters.length || config.chapters.includes(q.chapter)) &&
    (!config.difficulty.length || config.difficulty.includes(q.difficulty)) && (config.origin === 'both' || q.origin === config.origin));
}
// A generated question belongs to the standard it was written for (q.standard); it is never presented as an exam question.
const inStandard = (q, standard) => q.origin === 'generated' ? q.standard === standard : q.categories.includes(standard);
// Spreads the picks evenly over the selected chapters.
function pickBalanced(pool, count, random) {
  const byChapter = new Map();
  for (const q of random ? shuffle(pool, random) : pool) { if (!byChapter.has(q.chapter)) byChapter.set(q.chapter, []); byChapter.get(q.chapter).push(q); }
  const queues = random ? shuffle([...byChapter.values()], random) : [...byChapter.values()], out = [];
  while (out.length < count && queues.some(x => x.length)) for (const queue of queues) { if (out.length < count && queue.length) out.push(queue.shift()); }
  return out;
}
function availability(config) {
  const pool = basePool(config), counts = {};
  for (const c of bank.CATEGORIES) counts[c] = pool.filter(q => inStandard(q, c)).length;
  return { total: config.standard === 'mixed' ? pool.filter(q => bank.CATEGORIES.some(c => config.mix[c] > 0 && inStandard(q, c))).length : counts[config.standard], counts };
}
function compose(config, random = secure) {
  const pool = basePool(config), rnd = config.randomQuestions ? random : null;
  const ratio = config.standard === 'mixed' ? config.mix : { [config.standard]: 1 };
  const wanted = distribute(config.count, ratio), used = new Set(), picked = [], distribution = {}, shortage = {};
  // Scarcest standard first, so shared questions go where they are needed most.
  const order = Object.keys(wanted).map(c => ({ c, pool: pool.filter(q => inStandard(q, c)) })).sort((a, b) => a.pool.length - b.pool.length);
  for (const { c, pool: p } of order) {
    const part = pickBalanced(p.filter(q => !used.has(q.id)), wanted[c], rnd);
    part.forEach(q => { used.add(q.id); picked.push({ q, category: c }); });
    distribution[c] = part.length; if (part.length < wanted[c]) shortage[c] = wanted[c] - part.length;
  }
  let missing = config.count - picked.length;
  for (const { c, pool: p } of order.slice().reverse()) { // Fill a shortage from the other selected standards.
    if (missing <= 0) break;
    const part = pickBalanced(p.filter(q => !used.has(q.id)), missing, rnd);
    part.forEach(q => { used.add(q.id); picked.push({ q, category: c }); }); distribution[c] += part.length; missing -= part.length;
  }
  if (!picked.length) throw new ConfigError('এই সেটিংসে কোনো প্রশ্ন নেই। অধ্যায়, Standard বা Difficulty বদলাও।');
  // Keep questions of one passage together.
  const groups = new Map();
  for (const x of picked) { const key = x.q.passage ? `p:${x.q.passage}` : x.q.id; if (!groups.has(key)) groups.set(key, []); groups.get(key).push(x); }
  const ordered = (config.randomQuestions ? shuffle([...groups.values()], random) : [...groups.values()].sort((a, b) => a[0].q.chapter.localeCompare(b[0].q.chapter))).flat();
  return { items: ordered, distribution, shortage, missing: Math.max(0, missing) };
}
// "i, ii ও iii", "all/none of the above", "both" and "A ও B" options keep their place, because their wording depends on order.
// NFC on both sides: য় can be stored as one character or as য + nukta.
const POSITIONAL = new RegExp('^(?:উপরের|উপরোক্ত|ওপরের|সব ?(?:গুলো|গুলি|কয়টি|কটি|সত্য|মিথ্যা)|সব$|সকলেই|কোনোটি|কোনটি|উভয়(?:ই|টি|টিই)?$|all$|all of|none|both |(?:[A-E]|[ক-ঙ]) ?(?:ও|এবং|and|&|,) ?(?:[A-E]|[ক-ঙ])(?: |$))'.normalize('NFC'), 'i');
const positional = option => POSITIONAL.test(option.normalize('NFC').trim());
function permutation(q, shuffleOptions, random = secure) {
  if (!shuffleOptions || q.type === 'statement' || q.options.some(positional)) return q.options.map((_, i) => i).join('');
  return shuffle(q.options.map((_, i) => String(i)), random).join('');
}
function correctLetter(q, perm) { return bank.LETTERS[[...perm].indexOf(String(bank.LETTERS.indexOf(q.answer)))]; }

function analyse(items, outcome, times) {
  const groups = { chapter: new Map(), standard: new Map(), difficulty: new Map() };
  const bump = (map, key, x, seconds) => { const g = map.get(key) || { key, total: 0, correct: 0, wrong: 0, skipped: 0, seconds: 0 }; g.total++; g[x === 'c' ? 'correct' : x === 'w' ? 'wrong' : 'skipped']++; g.seconds += seconds; map.set(key, g); };
  items.forEach((item, i) => {
    const q = bank.byId.get(item.q); if (!q) return;
    const s = times[i] || 0; bump(groups.chapter, q.chapter, outcome[i], s); bump(groups.standard, item.cat, outcome[i], s); bump(groups.difficulty, q.difficulty, outcome[i], s);
  });
  const finish = map => [...map.values()].map(g => ({ ...g, seconds: round(g.seconds), percent: round(g.correct / g.total * 100), accuracy: g.correct + g.wrong ? round(g.correct / (g.correct + g.wrong) * 100) : 0 }));
  const chapter = finish(groups.chapter).map(g => ({ ...g, name: bank.chapterById.get(g.key).name, paper: bank.chapterById.get(g.key).paper })).sort((a, b) => a.key.localeCompare(b.key));
  const spent = { c: [], w: [], s: [] }; [...outcome].forEach((x, i) => spent[x].push(times[i] || 0));
  const avg = a => a.length ? round(a.reduce((x, y) => x + y, 0) / a.length) : 0;
  return { chapter, standard: finish(groups.standard), difficulty: finish(groups.difficulty), time: { correct: avg(spent.c), wrong: avg(spent.w), skipped: avg(spent.s) },
    weak: chapter.filter(g => g.percent < 50).sort((a, b) => a.percent - b.percent).map(g => g.key) };
}
module.exports = { ConfigError, MAX_QUESTIONS, parseConfig, distribute, availability, compose, permutation, correctLetter, analyse, inStandard, positional };
