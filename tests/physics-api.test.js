'use strict';
// Runs only against a throw-away database: set TEST_MONGODB_URI (never the real MONGODB_URI). Every collection in it is dropped first.
const test = require('node:test');
const assert = require('node:assert/strict');
const uri = process.env.TEST_MONGODB_URI;
if (!uri) test('API tests (set TEST_MONGODB_URI to run them)', { skip: true }, () => {});
else {
  Object.assign(process.env, { MONGODB_URI: uri, ADMIN_PASSWORD: 'teacher-password', SESSION_SECRET: 'x'.repeat(40), NODE_ENV: 'test' });
  const mongoose = require('mongoose');
  const { app, connectDb, gradeExpiredAttempts } = require('../server');
  const bank = require('../lib/bank');
  const { tests: modelTests } = require('../lib/model-tests');
  const { PracticeAttempt, Progress, User } = require('../lib/models');
  let server, base;
  // A tiny browser: keeps the session cookie.
  function client() {
    let cookie = '';
    return async (method, path, body, headers = {}) => {
      const res = await fetch(base + path, { method, headers: { ...(body && { 'Content-Type': 'application/json' }), ...(cookie && { cookie }), ...headers }, body: body && JSON.stringify(body) });
      const set = res.headers.getSetCookie().find(c => c.startsWith('drive_mcq_sid')); if (set) cookie = set.split(';')[0];
      const type = res.headers.get('content-type') || '';
      return { status: res.status, headers: res.headers, body: type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer()) };
    };
  }
  const alice = client(), bob = client(), guest = client(), teacher = client();
  const start = (who, body) => who('POST', '/api/practice/start', body);

  test.before(async () => {
    await connectDb(); await mongoose.connection.dropDatabase(); await Promise.all([User.init(), PracticeAttempt.init(), Progress.init()]);
    server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); }); base = `http://127.0.0.1:${server.address().port}`;
  });
  test.after(async () => { server.close(); await mongoose.disconnect(); setTimeout(() => process.exit(), 500).unref(); });

  test('accounts: register, duplicate, weak password, wrong password, login', async () => {
    assert.equal((await alice('POST', '/api/auth/register', { username: 'Alice', name: 'Alice Test', password: 'secret-123' })).status, 201);
    assert.equal((await bob('POST', '/api/auth/register', { username: 'alice', name: 'Other', password: 'secret-123' })).status, 409);
    assert.equal((await bob('POST', '/api/auth/register', { username: 'bob', name: 'Bob Test', password: 'short' })).status, 400);
    assert.equal((await bob('POST', '/api/auth/register', { username: 'bob', name: 'Bob Test', password: 'secret-456' })).status, 201);
    assert.equal((await guest('POST', '/api/auth/login', { username: 'alice', password: 'nope' })).status, 401);
    assert.equal((await guest('POST', '/api/auth/login', { username: { $ne: null }, password: { $ne: null } })).status, 401);
    const me = await alice('GET', '/api/auth/me'); assert.deepEqual(me.body.user, { username: 'alice', name: 'Alice Test', role: 'student' });
    const saved = await User.findOne({ username: 'alice' }).select('+passwordHash'); assert.ok(!saved.passwordHash.includes('secret-123'));
  });
  test('study mode is open; exams and admin pages are not', async () => {
    const list = await guest('GET', '/api/bank/questions?category=varsity&institution=du&year=2022'); assert.equal(list.status, 200); assert.ok(list.body.total > 5); assert.ok(list.body.items[0].answer);
    assert.equal((await guest('GET', '/api/bank/questions?mine=wrong')).status, 401);
    assert.equal((await start(guest, { testId: modelTests[0].id })).status, 401);
    for (const p of ['users', 'results', 'backup']) { assert.equal((await guest('GET', `/api/admin/platform/${p}`)).status, 401); assert.ok([401, 403].includes((await alice('GET', `/api/admin/platform/${p}`)).status)); }
    assert.equal((await alice('PATCH', `/api/admin/platform/users/${(await User.findOne({ username: 'alice' }))._id}`, { role: 'admin' })).status >= 400, true);
  });
  test('model test: nothing leaks, answers are saved, the score is computed on the server, a double submit changes nothing', async () => {
    const t = modelTests.find(x => x.standard === 'board' && x.full), s = await start(alice, { testId: t.id }); assert.equal(s.status, 201);
    const url = `/api/practice/attempts/${s.body.id}`, exam = (await alice('GET', url)).body;
    assert.equal(exam.questions.length, t.count);
    const leaked = JSON.stringify(exam); for (const word of ['"answer"', 'explanation', 'sources', 'tags', 'sattacademy', 'admissionwar', '"id":"s', '"k"', 'outcome', '"result"']) assert.ok(!leaked.includes(word), `${word} leaked`);
    assert.equal((await start(alice, { testId: t.id })).body.resumed, true); // refresh or a second tab continues the same attempt
    const keys = t.questionIds.map(id => bank.byId.get(id).answer), wrong = l => l === 'A' ? 'B' : 'A';
    // 3 right, 2 wrong, one cleared again, the rest empty
    for (const i of [0, 1, 2]) assert.equal((await alice('PATCH', url, { index: i, answer: keys[i], seconds: 1 })).status, 200);
    for (const i of [3, 4]) await alice('PATCH', url, { index: i, answer: wrong(keys[i]), marked: true });
    await alice('PATCH', url, { index: 5, answer: keys[5] }); await alice('PATCH', url, { index: 5, answer: '' });
    const again = (await alice('GET', url)).body; assert.deepEqual(again.answers.slice(0, 6), [...keys.slice(0, 3), wrong(keys[3]), wrong(keys[4]), '']); assert.equal(again.marked[3], true);
    for (const bad of [{ index: 99, answer: 'A' }, { index: 0, answer: 'Z' }, { index: 0, answer: { $gt: '' } }, { index: 0 }, { index: -1, marked: true }]) assert.equal((await alice('PATCH', url, bad)).status, 400);
    if (keys.length && bank.byId.get(t.questionIds[0]).options.length === 4) assert.equal((await alice('PATCH', url, { index: 0, answer: 'E' })).status, 400);
    // Someone else can neither read, change nor submit it.
    for (const r of [await bob('GET', url), await bob('PATCH', url, { index: 0, answer: 'A' }), await bob('POST', `${url}/submit`, {}), await bob('POST', `${url}/recalculate`, { penalty: 0 })]) assert.equal(r.status, 404);
    assert.equal((await alice('POST', `${url}/recalculate`, { penalty: 50 })).status, 409);
    const [one, two] = await Promise.all([alice('POST', `${url}/submit`, { result: { mark: 999 }, score: 999 }), alice('POST', `${url}/submit`, {})]);
    assert.equal(one.status, 200); assert.equal(two.status, 200); assert.deepEqual(one.body.result, two.body.result);
    const r = one.body.result; assert.deepEqual([r.correct, r.wrong, r.skipped, r.penalty, r.mark], [3, 2, t.count - 5, 0, 3]);
    assert.ok(one.body.questions[0].explanation && one.body.questions[0].tags.length && one.body.questions[0].sources.length);
    assert.equal((await alice('PATCH', url, { index: 6, answer: 'A' })).status, 409);
    assert.equal((await alice('POST', `${url}/submit`, { answers: keys })).body.result.mark, 3); // sending the key after the result does nothing
    assert.equal(await Progress.countDocuments({ correct: 1 }), 3); assert.equal(await Progress.countDocuments({ wrong: 1 }), 2);
    // Recalculation keeps the original result next to the modified one.
    const m = (await alice('POST', `${url}/recalculate`, { penalty: 50 })).body; assert.equal(m.result.mark, 3); assert.equal(m.modified.mark, 2);
    assert.equal((await alice('POST', `${url}/recalculate`, { enabled: false })).body.modified.mark, 3);
    assert.equal((await alice('POST', `${url}/recalculate`, { penalty: 101 })).status, 400);
    const kept = (await alice('GET', url)).body; assert.equal(kept.result.mark, 3); assert.equal(kept.modified.penalty, 0);
  });
  test('custom mixed exam with shuffled options is graded correctly', async () => {
    const s = await start(alice, { config: { standard: 'mixed', count: 20, minutes: 20, papers: [1, 2], mix: { board: 25, medical: 25, varsity: 25, engineering: 25 }, penalty: 25 } });
    assert.equal(s.status, 201); assert.deepEqual(s.body.distribution, { board: 5, medical: 5, varsity: 5, engineering: 5 });
    const url = `/api/practice/attempts/${s.body.id}`, exam = (await alice('GET', url)).body, doc = await PracticeAttempt.findById(s.body.id).lean();
    const answers = doc.items.map((it, i) => { const q = bank.byId.get(it.q), right = q.options[bank.LETTERS.indexOf(q.answer)], l = bank.LETTERS[exam.questions[i].options.indexOf(right)]; return i < 12 ? l : i < 16 ? (l === 'A' ? 'B' : 'A') : ''; });
    const done = (await alice('POST', `${url}/submit`, { answers, times: Array(20).fill(99999) })).body;
    assert.equal(done.outcome, 'c'.repeat(12) + 'w'.repeat(4) + 's'.repeat(4)); assert.equal(done.result.mark, 11); assert.equal(done.result.negativeMarks, 1);
    assert.ok(done.times.reduce((a, b) => a + b, 0) <= done.result.seconds + 2); // invented times are cut to the real duration
    assert.equal(done.analysis.standard.length, 4); assert.equal(done.analysis.chapter.reduce((n, c) => n + c.total, 0), 20);
  });
  test('an expired exam is closed and marked from the saved answers', async () => {
    const t = modelTests.find(x => x.standard === 'medical' && x.count > 5), id = (await start(alice, { testId: t.id })).body.id, url = `/api/practice/attempts/${id}`, key = t.questionIds.map(q => bank.byId.get(q).answer);
    await alice('PATCH', url, { index: 0, answer: key[0] });
    await PracticeAttempt.updateOne({ _id: id }, { $set: { startedAt: new Date(Date.now() - 3600e3), deadlineAt: new Date(Date.now() - 60e3) } });
    assert.equal((await alice('PATCH', url, { index: 1, answer: key[1] })).status, 409);
    const r = (await alice('POST', `${url}/submit`, { answers: key })).body; assert.equal(r.result.correct, 1); // late answers do not count
    const second = (await start(alice, { testId: t.id })).body.id; assert.notEqual(second, id);
    await PracticeAttempt.updateOne({ _id: second }, { $set: { deadlineAt: new Date(Date.now() - 60e3) } });
    assert.equal(await gradeExpiredAttempts(), 1); assert.equal((await PracticeAttempt.findById(second)).status, 'completed');
  });
  test('starting the same test twice at once gives one attempt', async () => {
    const t = modelTests.find(x => x.standard === 'varsity' && x.full), r = await Promise.all(Array.from({ length: 5 }, () => start(bob, { testId: t.id })));
    assert.equal(new Set(r.map(x => x.body.id)).size, 1); assert.equal(await PracticeAttempt.countDocuments({ testId: t.id }), 1);
  });
  test('wrong-answer practice, bookmarks, history and the summary', async () => {
    const wrong = (await alice('GET', '/api/bank/questions?mine=wrong')).body; assert.ok(wrong.total >= 2);
    const s = await start(alice, { list: 'wrong' }); assert.equal(s.status, 201); await alice('POST', `/api/practice/attempts/${s.body.id}/submit`, {});
    const id = wrong.items[0].id; await alice('POST', `/api/me/questions/${id}`, { bookmarked: true, favourite: true, read: true, viewed: true });
    assert.equal((await alice('GET', '/api/bank/questions?mine=bookmarked')).body.items[0].id, id); assert.equal((await bob('GET', '/api/bank/questions?mine=bookmarked')).body.total, 0);
    assert.equal((await alice('GET', '/api/me/recent')).body[0].id, id);
    await alice('GET', `/api/bank/questions?q=${encodeURIComponent('মুক্তিবেগ')}`); await alice('GET', '/api/bank/questions?q=%24literal'); assert.deepEqual((await alice('GET', '/api/me/searches')).body, ['$literal', 'মুক্তিবেগ']);
    const sum = (await alice('GET', '/api/me/summary')).body; assert.ok(sum.totals.exams >= 4); assert.equal(sum.counts.bookmarked, 1); assert.ok(sum.chapters.some(c => c.solved));
    const unsolved = (await alice('GET', '/api/bank/questions?mine=unsolved')).body.total; assert.ok(unsolved < bank.questions.length);
    assert.equal((await alice('POST', '/api/me/questions/none', { bookmarked: true })).status, 404);
  });
  test('teacher password opens the admin API; roles and blocked accounts work at once', async () => {
    assert.equal((await teacher('POST', '/api/admin/login', { password: 'teacher-password' })).status, 200);
    const users = (await teacher('GET', '/api/admin/platform/users')).body; assert.equal(users.length, 2); assert.ok(!JSON.stringify(users).includes('passwordHash'));
    const bobId = users.find(u => u.username === 'bob').id;
    assert.equal((await teacher('PATCH', `/api/admin/platform/users/${bobId}`, { role: 'admin' })).status, 200); assert.equal((await bob('GET', '/api/admin/platform/users')).status, 200);
    assert.equal((await teacher('PATCH', `/api/admin/platform/users/${bobId}`, { role: 'student', disabled: true })).status, 200); assert.equal((await bob('GET', '/api/me/summary')).status, 401);
    const backup = (await teacher('GET', '/api/admin/platform/backup')).body; assert.equal(backup.users.length, 2); assert.ok(backup.attempts.length > 3); assert.ok(!JSON.stringify(backup).includes('scrypt'));
    assert.ok((await teacher('GET', '/api/admin/platform/results')).body.length > 3);
  });
  test('report and exports', async () => {
    const r = (await guest('GET', '/api/report')).body; assert.equal(r.totals.questions, bank.questions.length);
    const m = (await guest('GET', '/api/report/missing?category=board&year=2022')).body; assert.ok(m.total > 0 && m.items.length <= 50 && m.items.every(x => x.year === 2022));
    assert.ok((await guest('GET', '/api/report/rejected')).body.items[0].reason);
    const x = await guest('GET', '/api/report/export.xlsx'); assert.equal(x.status, 200); assert.equal(x.body.subarray(0, 2).toString(), 'PK');
    const c = await guest('GET', '/api/report/export.csv'); assert.ok(c.body.toString('utf8').includes('Question ID'));
  });
}
