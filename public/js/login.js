'use strict';
let mode = 'login';
// Only same-site paths are allowed as the page to return to.
const next = (() => { try { const u = new URL(params.get('next') || '/', location.origin); return u.origin === location.origin ? u.href : '/'; } catch { return '/'; } })();
function draw() {
  const register = mode === 'register', error = el('div');
  const field = (id, label, type, attrs) => el('div.form-field', el('label', { for: id }, label), el('input', { id, type, required: true, ...attrs }));
  const form = el('form.card', { style: 'display:grid;gap:15px;margin-top:30px' }, el('div.tabs', { style: 'margin:0' }, [['login', 'Login'], ['register', 'নতুন Account']].map(([m, t]) => el('button', { type: 'button', 'aria-pressed': String(mode === m), onclick: () => { mode = m; draw(); } }, t))),
    el('h1', { style: 'font-size:23px;margin:0' }, register ? 'Account তৈরি করো' : 'Login করো'), register ? field('name', 'তোমার নাম', 'text', { maxlength: 100, minlength: 2, autocomplete: 'name' }) : null,
    field('username', 'Username', 'text', { maxlength: 30, minlength: 3, autocomplete: 'username', autocapitalize: 'none', placeholder: 'যেমন: rahim_24' }), field('password', register ? 'Password (কমপক্ষে ৮ অক্ষর)' : 'Password', 'password', { minlength: register ? 8 : 1, maxlength: 200, autocomplete: register ? 'new-password' : 'current-password' }),
    error, el('button.btn', register ? 'Account তৈরি করো' : 'Login'), el('p.small.muted', { style: 'margin:0' }, register ? 'Email লাগবে না। Password ভুলে গেলে শিক্ষককে জানাবে, তিনি বদলে দিতে পারবেন।' : 'তোমার সব পরীক্ষার নম্বর Account-এ জমা থাকে।'));
  form.addEventListener('submit', async e => {
    e.preventDefault(); const button = form.querySelector('.btn'); button.disabled = true;
    try { await api(`/auth/${mode}`, 'POST', { name: $('name')?.value, username: $('username').value, password: $('password').value }); location.href = next; }
    catch (err) { error.replaceChildren(errorBox(err)); button.disabled = false; }
  });
  $('main').replaceChildren(form);
}
draw();
