'use strict';
// Teacher dashboard: accounts and results of the physics platform. Uses make() and api() from admin.js.
window.loadPlatform = async function loadPlatform() {
  const box = document.getElementById('platform'), actions = document.getElementById('platformActions'); let users = [], results = [], view = 'users', needle = '';
  const button = (label, onClick, cls = 'btn secondary small') => { const b = make('button', cls, label); b.type = 'button'; b.addEventListener('click', onClick); return b; };
  const row = (cells, tag = 'td') => { const tr = make('tr'); for (const c of cells) { const td = make(tag); td.append(c instanceof Node ? c : String(c ?? '')); tr.append(td); } return tr; };
  const date = d => d ? new Date(d).toLocaleString('bn-BD', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
  const change = async (u, body) => { try { await api(`/api/admin/platform/users/${u.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); await load(); } catch (e) { message(e.message); } };
  function draw() {
    const table = make('table'), head = make('thead'), body = make('tbody'), wrap = make('div', 'table-wrap'); table.append(head, body); wrap.append(table);
    const match = (...v) => !needle || v.join(' ').toLowerCase().includes(needle);
    if (view === 'users') {
      head.append(row(['Name', 'Username', 'Role', 'Exams', 'সঠিক / ভুল', 'শেষ পরীক্ষা', ''], 'th'));
      for (const u of users.filter(x => match(x.name, x.username))) {
        const tools = make('div', 'row'); tools.style.gap = '6px';
        tools.append(button(u.role === 'admin' ? 'Student করো' : 'Admin করো', () => { if (confirm(`${u.name}-এর role বদলাবে?`)) change(u, { role: u.role === 'admin' ? 'student' : 'admin' }); }),
          button(u.disabled ? 'চালু করো' : 'বন্ধ করো', () => { if (confirm(`${u.name}-এর account ${u.disabled ? 'চালু' : 'বন্ধ'} করবে?`)) change(u, { disabled: !u.disabled }); }),
          button('নতুন Password', () => { const p = prompt(`${u.name}-এর নতুন password (কমপক্ষে ৮ অক্ষর):`); if (p) change(u, { password: p }); }));
        body.append(row([u.name, u.username, u.disabled ? `${u.role} (বন্ধ)` : u.role, u.exams, `${u.correct} / ${u.wrong}`, date(u.last), tools]));
      }
    } else {
      head.append(row(['Name', 'Username', 'Exam', 'Mark', 'সঠিক / ভুল / বাদ', 'Negative', 'সময়'], 'th'));
      for (const r of results.filter(x => match(x.name, x.username, x.title))) body.append(row([r.name, r.username, r.title, `${r.result.mark} / ${r.result.totalMarks}`, `${r.result.correct} / ${r.result.wrong} / ${r.result.skipped}`, `${r.result.penalty}%`, date(r.submittedAt)]));
    }
    if (!body.childNodes.length) body.append(row(['কিছু নেই']));
    box.querySelector('.table-wrap')?.remove(); box.append(wrap);
  }
  async function load() {
    try { [users, results] = await Promise.all([api('/api/admin/platform/users'), api('/api/admin/platform/results')]); } catch (e) { box.textContent = e.message; return; }
    const bar = make('div', 'row'), search = make('input'); bar.style.marginBottom = '12px'; bar.style.gap = '8px'; search.placeholder = 'নাম, username বা exam'; search.setAttribute('aria-label', 'Search'); search.style.cssText = 'max-width:260px;padding:8px 12px;border:1px solid #cbd5e1;border-radius:10px;font:inherit'; search.value = needle;
    search.addEventListener('input', () => { needle = search.value.trim().toLowerCase(); draw(); });
    const tab = (key, label) => { const b = button(label, () => { view = key; load(); }, view === key ? 'btn small' : 'btn secondary small'); b.setAttribute('aria-pressed', String(view === key)); return b; };
    bar.append(tab('users', `Accounts (${users.length})`), tab('results', `Results (${results.length})`), search); box.replaceChildren(bar); draw();
  }
  const backup = make('a', 'btn secondary small', 'Backup Download'); backup.href = '/api/admin/platform/backup'; actions.style.gap = '8px'; actions.replaceChildren(backup, button('Refresh', load)); await load();
};
