'use strict';
// Shared by every platform page: DOM helper, API client, math text, navigation, question card.
const $ = id => document.getElementById(id);
// el('div.card', { onclick }, child, 'text'…) — text is always inserted as text, never as HTML.
function el(spec, attrs, ...children) {
  const [name, ...classes] = spec.split('.'), node = document.createElement(name || 'div');
  if (classes.length) node.className = classes.join(' ');
  if (attrs !== null && attrs !== undefined && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) { children.unshift(attrs); attrs = null; }
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v); else if (k === 'style') node.style.cssText = v; else if (k in node && k !== 'list' && typeof v !== 'string') node[k] = v; else node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...children.flat(Infinity).filter(c => c !== null && c !== undefined && c !== false).map(c => c instanceof Node ? c : String(c)));
  return node;
}
async function api(path, method = 'GET', body) {
  let res;
  try { res = await fetch(`/api${path}`, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body && JSON.stringify(body), credentials: 'same-origin' }); }
  catch { throw Object.assign(new Error('ইন্টারনেট সংযোগ নেই। আবার চেষ্টা করো।'), { network: true }); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'কিছু একটা সমস্যা হয়েছে।'), { status: res.status });
  return data;
}
// Question text: plain text with $LaTeX$ parts.
function rich(node, text) {
  for (const [i, part] of String(text ?? '').split(/(?<!\\)\$/).entries()) {
    if (!part) continue;
    if (i % 2 === 0) { node.append(part.replace(/\\\$/g, '$')); continue; }
    const span = el('span');
    try { katex.render(part, span, { throwOnError: false, strict: false, trust: false }); } catch { span.textContent = part; }
    node.append(span);
  }
  return node;
}
const LETTERS = ['A', 'B', 'C', 'D', 'E'], BN = { A: 'ক', B: 'খ', C: 'গ', D: 'ঘ', E: 'ঙ' };
const CATEGORY = { board: 'Board', medical: 'Medical', varsity: 'Varsity', engineering: 'Engineering' };
const DIFFICULTY = { easy: 'সহজ', medium: 'মাঝারি', hard: 'কঠিন' }, TYPE = { theory: 'তত্ত্বীয়', numeric: 'গাণিতিক', statement: 'বহুপদী (i, ii, iii)', passage: 'উদ্দীপক-ভিত্তিক' };
const STATUS = { verified: ['green', '✓ Verified'], unverified: ['yellow', 'Unverified'], generated: ['blue', 'Generated — নিজস্ব Practice প্রশ্ন'] };
const params = new URLSearchParams(location.search);
const fmtTime = s => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return `${h ? `${h}:` : ''}${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
const fmtDate = d => new Date(d).toLocaleString('bn-BD', { dateStyle: 'medium', timeStyle: 'short' });
let toastTimer;
function toast(message) { document.querySelector('.toast')?.remove(); const t = el('div.toast', { role: 'status' }, message); document.body.append(t); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.remove(), 3200); }
const errorBox = err => el('div.alert.error', { role: 'alert' }, err.message);
const loginUrl = () => `/login.html?next=${encodeURIComponent(location.pathname + location.search)}`;
function loginPrompt(text) { return el('div.card.empty', el('p', text), el('a.btn', { href: loginUrl() }, 'Login / Account তৈরি')); }

const NAV = [['/', 'হোম'], ['/study.html', 'পড়ো'], ['/tests.html', 'Model Test'], ['/custom.html', 'Test Yourself'], ['/me.html', 'আমার অগ্রগতি'], ['/report.html', 'Report']];
const session = api('/auth/me').then(d => d.user).catch(() => null);
function shell() {
  const here = location.pathname.replace(/\/index\.html$/, '/'), theme = el('button.icon-btn', { type: 'button', 'aria-label': 'Light/Dark mode', title: 'Light/Dark mode' }, '◐');
  theme.addEventListener('click', () => { const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = next; try { localStorage.setItem('theme', next); } catch { /* storage may be blocked */ } });
  const account = el('span.row');
  document.body.prepend(el('header.topbar', el('a.brand', { href: '/' }, el('span.brand-icon', 'φ'), 'HSC Physics'), el('nav.navlinks', { 'aria-label': 'Main' }, NAV.map(([href, label]) => el('a', { href, class: here === href ? 'active' : null, 'aria-current': here === href ? 'page' : null }, label))), el('span.row', theme, account)));
  session.then(user => account.append(user ? el('a.btn.secondary.small', { href: '/me.html' }, user.name.split(' ')[0]) : el('a.btn.small', { href: '/login.html' }, 'Login')));
}
// One question with answer, explanation and sources (Study mode and the result review).
function questionCard(q, { number, chosen, outcome, state, tools = false, hideAnswer = false } = {}) {
  const card = el('article.card.q-card', { id: `q-${q.id}` }); let revealed = !hideAnswer;
  const body = el('div');
  function draw() {
    body.replaceChildren();
    if (q.passage) body.append(rich(el('div.passage'), q.passage));
    if (q.image) body.append(el('img.q-image', { src: q.image, alt: 'প্রশ্নের চিত্র', loading: 'lazy' }));
    const text = el('p.q-text', number ? el('span.q-num', `${number}.`) : null); body.append(rich(text, q.text));
    body.append(el('div.opts', q.options.map((o, i) => {
      const l = LETTERS[i], right = revealed && l === q.answer, wrong = revealed && chosen === l && l !== q.answer;
      return el(`div.opt${right ? '.is-right' : wrong ? '.is-wrong' : ''}`, el('b', BN[l]), rich(el('span'), o), right || chosen === l ? el('em', [right && 'সঠিক', chosen === l && 'তোমার উত্তর'].filter(Boolean).join(' · ')) : null);
    })));
    if (!revealed) { body.append(el('button.btn.secondary.small', { type: 'button', onclick: () => { revealed = true; draw(); } }, 'উত্তর ও ব্যাখ্যা দেখো')); return; }
    if (outcome) body.append(el('p.row', el(`span.chip.${{ c: 'green', w: 'red', s: 'yellow' }[outcome]}`, { c: '✓ সঠিক', w: '✗ ভুল', s: 'উত্তর দাওনি' }[outcome])));
    body.append(q.explanation ? el('div.explain', el('h4', 'ব্যাখ্যা ও সমাধান'), rich(el('div'), q.explanation)) : el('div.explain', 'এই প্রশ্নের ব্যাখ্যা এখনো যোগ করা হয়নি।'));
    if (q.note) body.append(el('div.alert', { style: 'margin-top:10px' }, rich(el('span'), q.note)));
    if (q.answerCheck === 'source') body.append(el('div.alert', { style: 'margin-top:10px' }, 'এই প্রশ্নের উত্তর উৎস সাইট থেকে নেওয়া, আলাদাভাবে সমাধান করে এখনো যাচাই করা হয়নি। তাই এটি পরীক্ষায় আসে না।'));
    const [color, label] = STATUS[q.status];
    body.append(el('div.tags', el(`span.chip.${color}`, label), q.answerCheck === 'solved' ? el('span.chip.green', { title: 'উত্তরটি আলাদাভাবে সমাধান করে মিলিয়ে দেখা হয়েছে' }, 'উত্তর যাচাই করা') : null, el('span.chip', DIFFICULTY[q.difficulty]), q.tags.map(t => el('span.chip.blue', t))));
    if (q.similar?.length) body.append(el('div.source-line', `একই ধরনের প্রশ্ন এসেছে: ${q.similar.join(', ')}`));
    if (q.sources?.length && q.sources.every(s => s.reprint)) body.append(el('div.source-line', 'কোচিং বইয়ের পুনর্মুদ্রণ থেকে নেওয়া; মূল প্রশ্নপত্রের সঙ্গে মেলানো হয়নি।'));
    const urls = [...new Set([...(q.sources || []).flatMap(s => [s.scan, s.url]), q.url].filter(Boolean))];
    if (urls.length) body.append(el('div.source-line', 'Source: ', urls.slice(0, 3).map((u, i) => [i ? ', ' : '', el('a', { href: u, target: '_blank', rel: 'noopener noreferrer nofollow' }, new URL(u).hostname + (urls.length > 1 ? ` (${i + 1})` : ''))])));
  }
  draw(); card.append(body);
  if (tools) {
    const s = { ...state }, toggle = (key, on, off, title) => { const b = el('button.icon-btn', { type: 'button', title, 'aria-label': title, 'aria-pressed': String(!!s[key]) }, s[key] ? on : off); b.addEventListener('click', async () => { if (!await session) { location.href = loginUrl(); return; } s[key] = !s[key]; b.textContent = s[key] ? on : off; b.setAttribute('aria-pressed', String(s[key])); try { await api(`/me/questions/${q.id}`, 'POST', { [key]: s[key] }); } catch (e) { s[key] = !s[key]; b.textContent = s[key] ? on : off; b.setAttribute('aria-pressed', String(s[key])); toast(e.message); } }); return b; };
    card.append(el('div.row', { style: 'margin-top:12px' }, toggle('bookmarked', '🔖 Bookmark করা', '🔖', 'Bookmark'), toggle('favourite', '★ Favourite', '☆', 'Favourite'), toggle('read', '✓ পড়েছি', 'পড়া হয়েছে?', 'পড়া হয়েছে')));
  }
  return card;
}
const meter = (value, cls = '') => el(`div.meter${cls ? `.${cls}` : ''}`, { role: 'img', 'aria-label': `${Math.round(value)}%` }, el('i', { style: `width:${Math.min(100, Math.max(0, value))}%` }));
const stat = (value, label) => el('div.stat', el('strong', value), el('span', label));
if (!document.body.classList.contains('exam-page')) shell();
