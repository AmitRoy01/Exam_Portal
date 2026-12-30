'use strict';
// Physics platform API: accounts, question bank, practice exams, personal data and collection report.
const express = require('express');
const crypto = require('node:crypto');
const mongoose = require('mongoose');
const bank = require('./bank');
const modelTests = require('./model-tests');
const engine = require('./exam-engine');
const report = require('./report');
const { User, PracticeAttempt, Progress } = require('./models');
const { hashPassword, verifyPassword, DUMMY } = require('./passwords');
const { calculate, countOutcome, outcomeOf, validPenalty } = require('./scoring');
const { workbook, csv } = require('./xlsx');

const GRACE_MS = 15000; // Network delay allowance for answers sent at the last second.
const SESSION_MS = 30 * 24 * 3600 * 1000;
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const fail = (res, message, status = 400) => res.status(status).json({ error: message });
const int = (v, min, max, fallback) => { const n = Number(v); return Number.isInteger(n) ? Math.min(max, Math.max(min, n)) : fallback; };
const text = (v, max) => typeof v === 'string' ? v.trim().slice(0, max) : '';

module.exports = function physicsRoutes({ loginLimiter, startLimiter, requireAdmin: requireTeacher }) {
  const router = express.Router();

  // ---- Accounts and roles -------------------------------------------------
  // The role is read from the database on every request, so a role change or a disabled account applies at once.
  const loadUser = wrap(async (req, res, next) => {
    if (req.session?.userId) {
      const user = await User.findById(req.session.userId);
      if (user && !user.disabled) req.user = user; else delete req.session.userId;
    }
    next();
  });
  const requireUser = (req, res, next) => req.user ? next() : fail(res, 'এই সুবিধার জন্য Login করো।', 401);
  const requireAdmin = (req, res, next) => req.user?.role === 'admin' ? next() : requireTeacher(req, res, next);
  const publicUser = u => ({ username: u.username, name: u.name, role: u.role });
  function signIn(req, res, user, status = 200) {
    return new Promise((resolve, reject) => req.session.regenerate(err => {
      if (err) return reject(err);
      req.session.userId = String(user._id); req.session.cookie.maxAge = SESSION_MS;
      res.status(status).json({ user: publicUser(user) }); resolve();
    }));
  }
  router.use(['/auth', '/bank', '/practice', '/me', '/report', '/admin/platform'], loadUser);

  router.get('/auth/me', (req, res) => res.json({ user: req.user ? publicUser(req.user) : null }));
  router.post('/auth/register', loginLimiter, wrap(async (req, res) => {
    const username = text(req.body?.username, 40).toLowerCase(), name = text(req.body?.name, 100).replace(/\s+/g, ' '), password = req.body?.password;
    if (!/^[a-z0-9_.]{3,30}$/.test(username)) return fail(res, 'Username ৩–৩০ অক্ষরের হবে: a–z, 0–9, _ বা .');
    if (name.length < 2) return fail(res, 'তোমার নাম লেখো।');
    if (typeof password !== 'string' || password.length < 8 || password.length > 200) return fail(res, 'Password কমপক্ষে ৮ অক্ষরের হতে হবে।');
    let user;
    try { user = await User.create({ username, name, passwordHash: await hashPassword(password) }); }
    catch (err) { if (err.code === 11000) return fail(res, 'এই username আগে থেকেই আছে।', 409); throw err; }
    await signIn(req, res, user, 201);
  }));
  router.post('/auth/login', loginLimiter, wrap(async (req, res) => {
    const username = text(req.body?.username, 40).toLowerCase(), password = typeof req.body?.password === 'string' ? req.body.password.slice(0, 200) : '';
    const user = username ? await User.findOne({ username }).select('+passwordHash') : null;
    const ok = await verifyPassword(password, user ? user.passwordHash : await DUMMY);
    if (!user || !ok || user.disabled) return fail(res, 'Username অথবা password ভুল।', 401);
    await signIn(req, res, user);
  }));
  router.post('/auth/logout', (req, res, next) => req.session.destroy(err => { if (err) return next(err); res.clearCookie('drive_mcq_sid'); res.json({ success: true }); }));
  router.post('/auth/password', loginLimiter, requireUser, wrap(async (req, res) => {
    const user = await User.findById(req.user._id).select('+passwordHash'), next = req.body?.next;
    if (!await verifyPassword(String(req.body?.current || ''), user.passwordHash)) return fail(res, 'বর্তমান password ভুল।', 401);
    if (typeof next !== 'string' || next.length < 8 || next.length > 200) return fail(res, 'নতুন password কমপক্ষে ৮ অক্ষরের হতে হবে।');
    user.passwordHash = await hashPassword(next); await user.save(); res.json({ success: true });
  }));

  // ---- Question bank (Study mode) ----------------------------------------
  router.get('/bank/facets', (req, res) => res.json(bank.facets()));
  const progressFilters = { bookmarked: { bookmarked: true }, favourite: { favourite: true }, wrong: { last: 'w' }, read: { read: true } };
  router.get('/bank/questions', wrap(async (req, res) => {
    const q = text(req.query.q, 300); let pool = bank.filter(req.query);
    const mine = text(req.query.mine, 20);
    if (mine) {
      if (!req.user) return fail(res, 'এই তালিকার জন্য Login করো।', 401);
      if (mine === 'unsolved') { const done = new Set((await Progress.find({ userId: req.user._id, $or: [{ correct: { $gt: 0 } }, { wrong: { $gt: 0 } }] }).select('questionId').lean()).map(p => p.questionId)); pool = pool.filter(x => !done.has(x.id)); }
      else if (progressFilters[mine]) { const ids = new Set((await Progress.find({ userId: req.user._id, ...progressFilters[mine] }).select('questionId').lean()).map(p => p.questionId)); pool = pool.filter(x => ids.has(x.id)); }
      else return fail(res, 'তালিকাটি সঠিক নয়।');
    }
    if (q) pool = bank.search(q, pool);
    const size = int(req.query.size, 5, 50, 20), pages = Math.max(1, Math.ceil(pool.length / size)), page = Math.min(pages, int(req.query.page, 1, 100000, 1));
    const items = pool.slice((page - 1) * size, page * size).map(bank.studyView);
    let state = {};
    if (req.user) state = Object.fromEntries((await Progress.find({ userId: req.user._id, questionId: { $in: items.map(x => x.id) } }).lean()).map(p => [p.questionId, { bookmarked: p.bookmarked, favourite: p.favourite, read: p.read, last: p.last, correct: p.correct, wrong: p.wrong }]));
    if (q && page === 1 && req.user && !mine) await User.updateOne({ _id: req.user._id }, [{ $set: { searches: { $slice: [{ $concatArrays: [[{ $literal: q }], { $filter: { input: '$searches', cond: { $ne: ['$$this', { $literal: q }] } } }] }, 20] } } }]);
    res.json({ total: pool.length, page, pages, size, items, state });
  }));
  router.get('/bank/questions/:id', wrap(async (req, res) => {
    const q = bank.byId.get(req.params.id); if (!q) return fail(res, 'প্রশ্নটি নেই।', 404);
    res.json(bank.studyView(q));
  }));

  // ---- Personal lists and progress ---------------------------------------
  router.post('/me/questions/:id', requireUser, wrap(async (req, res) => {
    if (!bank.byId.has(req.params.id)) return fail(res, 'প্রশ্নটি নেই।', 404);
    const set = {}; for (const key of ['bookmarked', 'favourite', 'read']) if (typeof req.body?.[key] === 'boolean') set[key] = req.body[key];
    if (Object.keys(set).length) await Progress.updateOne({ userId: req.user._id, questionId: req.params.id }, { $set: set }, { upsert: true });
    if (req.body?.viewed === true) await User.updateOne({ _id: req.user._id }, [{ $set: { recent: { $slice: [{ $concatArrays: [[req.params.id], { $filter: { input: '$recent', cond: { $ne: ['$$this', req.params.id] } } }] }, 50] } } }]);
    res.json({ success: true });
  }));
  router.get('/me/recent', requireUser, (req, res) => res.json(req.user.recent.map(id => bank.byId.get(id)).filter(Boolean).slice(0, 30).map(q => ({ id: q.id, text: q.text, tags: q.tags }))));
  router.get('/me/searches', requireUser, (req, res) => res.json(req.user.searches));
  router.delete('/me/searches', requireUser, wrap(async (req, res) => { await User.updateOne({ _id: req.user._id }, { $set: { searches: [] } }); res.json({ success: true }); }));
  router.get('/me/summary', requireUser, wrap(async (req, res) => {
    await finishExpired({ userId: req.user._id });
    const userId = req.user._id;
    const [progress, attempts, active] = await Promise.all([
      Progress.find({ userId }).lean(),
      PracticeAttempt.find({ userId, status: 'completed' }).sort({ submittedAt: -1 }).limit(200).select('title kind result modified submittedAt outcome items.q items.cat').lean(),
      PracticeAttempt.find({ userId, status: 'active' }).select('title deadlineAt').lean()
    ]);
    const chapters = Object.fromEntries(bank.chapters.map(c => [c.id, { id: c.id, name: c.name, paper: c.paper, total: 0, read: 0, solved: 0, correct: 0, wrong: 0 }]));
    for (const q of bank.questions) chapters[q.chapter].total++;
    for (const p of progress) { const q = bank.byId.get(p.questionId); if (!q) continue; const c = chapters[q.chapter]; if (p.read) c.read++; if (p.correct || p.wrong) c.solved++; c.correct += p.correct; c.wrong += p.wrong; }
    const totals = attempts.reduce((t, a) => ({ exams: t.exams + 1, correct: t.correct + a.result.correct, wrong: t.wrong + a.result.wrong, skipped: t.skipped + a.result.skipped }), { exams: 0, correct: 0, wrong: 0, skipped: 0 });
    const list = Object.values(chapters).map(c => ({ ...c, accuracy: c.correct + c.wrong ? Math.round(c.correct / (c.correct + c.wrong) * 100) : null }));
    res.json({ totals, chapters: list, weak: list.filter(c => c.correct + c.wrong >= 5 && c.accuracy < 50).sort((a, b) => a.accuracy - b.accuracy),
      counts: { bookmarked: progress.filter(p => p.bookmarked).length, favourite: progress.filter(p => p.favourite).length, wrong: progress.filter(p => p.last === 'w').length },
      active: active.map(a => ({ id: a._id, title: a.title, deadlineAt: a.deadlineAt })),
      attempts: attempts.slice(0, 50).map(a => ({ id: a._id, title: a.title, kind: a.kind, result: a.result, modified: a.modified, submittedAt: a.submittedAt })) });
  }));

  // ---- Model tests and custom exams --------------------------------------
  router.get('/practice/tests', wrap(async (req, res) => {
    const best = {};
    if (req.user) for (const a of await PracticeAttempt.find({ userId: req.user._id, status: 'completed', kind: 'model' }).select('testId result.mark result.totalMarks').lean()) if (!best[a.testId] || a.result.mark > best[a.testId].mark) best[a.testId] = { mark: a.result.mark, total: a.result.totalMarks };
    res.json({ standards: modelTests.STANDARDS, tests: modelTests.tests.map(({ questionIds, ...t }) => ({ ...t, best: best[t.id] })) });
  }));
  router.post('/practice/availability', (req, res, next) => { try { res.json(engine.availability(engine.parseConfig(req.body))); } catch (e) { next(e); } });
  router.post('/practice/start', startLimiter, requireUser, wrap(async (req, res) => {
    const body = req.body || {}, userId = req.user._id;
    let title, items, minutes, penalty, kind, testId, config, info = {};
    const toItem = (q, cat, shuffleOptions) => { const p = engine.permutation(q, shuffleOptions); return { q: q.id, p, k: engine.correctLetter(q, p), cat }; };
    if (typeof body.testId === 'string') {
      const test = modelTests.byId.get(body.testId); if (!test) return fail(res, 'Model Test পাওয়া যায়নি।', 404);
      kind = 'model'; testId = test.id; title = test.title; minutes = test.minutes; penalty = test.penalty;
      if (body.penalty !== undefined) { penalty = Number(body.penalty); if (!validPenalty(penalty)) return fail(res, 'Negative marking 0–100% হতে হবে।'); }
      items = test.questionIds.map(id => toItem(bank.byId.get(id), test.standard, body.shuffleOptions === true));
    } else if (['wrong', 'unsolved', 'bookmark'].includes(body.list)) {
      kind = body.list; testId = `${kind}:${crypto.randomUUID()}`;
      const count = int(body.count, 1, 100, 20), mine = await Progress.find({ userId }).lean();
      let pool = kind === 'unsolved' ? (() => { const done = new Set(mine.filter(p => p.correct || p.wrong).map(p => p.questionId)); return bank.examPool.filter(q => !done.has(q.id)); })()
        : mine.filter(p => kind === 'wrong' ? p.last === 'w' : p.bookmarked)
          .map(p => bank.byId.get(p.questionId)).filter(q => q?.answerCheck === 'solved');
      if (bank.chapterById.has(body.chapter)) pool = pool.filter(q => q.chapter === body.chapter);
      if (!pool.length) return fail(res, 'এই তালিকায় কোনো প্রশ্ন নেই।');
      const picked = require('./random').shuffle(pool).slice(0, count);
      title = { wrong: 'ভুল উত্তর অনুশীলন', unsolved: 'Unsolved প্রশ্ন অনুশীলন', bookmark: 'Bookmark অনুশীলন' }[kind];
      items = picked.map(q => toItem(q, q.categories[0] || q.standard, true)); minutes = Math.max(5, picked.length); penalty = 25;
    } else {
      config = engine.parseConfig(body.config); const built = engine.compose(config);
      kind = 'custom'; testId = `custom:${crypto.randomUUID()}`; minutes = config.minutes; penalty = config.penalty;
      title = `Test Yourself — ${config.standard === 'mixed' ? 'Mixed' : modelTests.STANDARDS[config.standard].title}`;
      items = built.items.map(({ q, category }) => toItem(q, category, config.shuffleOptions));
      info = { distribution: built.distribution, missing: built.missing };
    }
    await finishExpired({ userId });
    const running = await PracticeAttempt.findOne({ userId, testId, status: 'active' });
    if (running) return res.json({ id: running._id, resumed: true });
    const now = new Date(), n = items.length;
    try {
      const attempt = await PracticeAttempt.create({ userId, kind, testId, title, config, items, answers: Array(n).fill(''), marked: Array(n).fill(false), times: Array(n).fill(0),
        penalty, startedAt: now, deadlineAt: new Date(now.getTime() + minutes * 60000) });
      res.status(201).json({ id: attempt._id, ...info });
    } catch (err) {
      if (err.code !== 11000) throw err; // A second tab started the same test at the same moment.
      const other = await PracticeAttempt.findOne({ userId, testId, status: 'active' }); res.json({ id: other._id, resumed: true });
    }
  }));

  // Only the owner can reach an attempt; anyone else gets the same 404 as for a missing one.
  const ownAttempt = wrap(async (req, res, next) => {
    const a = mongoose.isValidObjectId(req.params.id) && await PracticeAttempt.findOne({ _id: req.params.id, userId: req.user._id });
    if (!a) return fail(res, 'পরীক্ষাটি পাওয়া যায়নি।', 404);
    req.attempt = a; next();
  });
  function attemptView(a) {
    const base = { id: a._id, title: a.title, kind: a.kind, status: a.status, startedAt: a.startedAt, deadlineAt: a.deadlineAt, serverTime: new Date(), penalty: a.penalty, answers: a.answers, marked: a.marked, times: a.times };
    if (a.status === 'active') return { ...base, questions: a.items.map(it => { const q = bank.byId.get(it.q); return q ? bank.examView(q, it.p) : { text: 'এই প্রশ্নটি সরিয়ে নেওয়া হয়েছে।', options: [...it.p].map(() => '—') }; }) };
    return { ...base, submittedAt: a.submittedAt, outcome: a.outcome, result: a.result, modified: a.modified, analysis: engine.analyse(a.items, a.outcome, a.times),
      questions: a.items.map(it => { const q = bank.byId.get(it.q); return q ? { ...bank.studyView(q), options: [...it.p].map(i => q.options[i]), answer: it.k, category: it.cat } : null; }) };
  }
  const validAnswer = (item, letter) => bank.LETTERS.slice(0, item.p.length).includes(letter);
  // Grades once. The status check inside the update makes a double submit (or two tabs) harmless: the second one changes nothing.
  async function finish(a, input = {}) {
    if (a.status === 'completed') return a;
    const now = new Date(), inTime = now.getTime() <= a.deadlineAt.getTime() + GRACE_MS, n = a.items.length;
    const answers = inTime && Array.isArray(input.answers) && input.answers.length === n ? input.answers.map((x, i) => validAnswer(a.items[i], x) ? x : '') : a.answers;
    const end = new Date(Math.min(now, a.deadlineAt)), seconds = Math.max(0, Math.round((end - a.startedAt) / 1000));
    const times = cleanTimes(input.times, a.times, seconds), outcome = outcomeOf(answers, a.items.map(i => i.k));
    const result = { ...calculate({ ...countOutcome(outcome), positive: a.positive, penalty: a.penalty }), seconds };
    const done = await PracticeAttempt.findOneAndUpdate({ _id: a._id, status: 'active' }, { $set: { status: 'completed', answers, times, outcome, result, submittedAt: end } }, { new: true });
    if (!done) return PracticeAttempt.findById(a._id);
    await Progress.bulkWrite(a.items.map((it, i) => ({ updateOne: { filter: { userId: a.userId, questionId: it.q }, upsert: true,
      update: outcome[i] === 's' ? { $setOnInsert: { last: 's' } } : { $set: { last: outcome[i] }, $inc: outcome[i] === 'c' ? { correct: 1 } : { wrong: 1 } } } })), { ordered: false });
    return done;
  }
  // Per-question seconds come from the browser and are only used for analysis; they can never exceed the real exam time.
  function cleanTimes(input, saved, limit) {
    const t = Array.isArray(input) && input.length === saved.length ? input.map((v, i) => Number.isFinite(v) && v >= 0 ? v : saved[i]) : saved.slice();
    const sum = t.reduce((x, y) => x + y, 0), scale = sum > limit && sum > 0 ? limit / sum : 1;
    return t.map(v => Math.round(v * scale * 10) / 10);
  }
  async function finishExpired(filter = {}, limit = 100) {
    const expired = await PracticeAttempt.find({ ...filter, status: 'active', deadlineAt: { $lte: new Date(Date.now() - GRACE_MS) } }).limit(limit);
    for (const a of expired) try { await finish(a); } catch (err) { console.error('Practice auto-submit failed', a._id, err); }
    return expired.length;
  }
  router.get('/practice/attempts/:id', requireUser, ownAttempt, wrap(async (req, res) => {
    let a = req.attempt; if (a.status === 'active' && Date.now() > a.deadlineAt.getTime() + GRACE_MS) a = await finish(a);
    res.json(attemptView(a));
  }));
  router.patch('/practice/attempts/:id', requireUser, ownAttempt, wrap(async (req, res) => {
    const a = req.attempt, i = Number(req.body?.index), { answer, marked, seconds } = req.body || {}, set = {};
    if (a.status !== 'active') return fail(res, 'পরীক্ষা আগেই জমা হয়েছে।', 409);
    if (Date.now() > a.deadlineAt.getTime() + GRACE_MS) return fail(res, 'সময় শেষ।', 409);
    if (!Number.isInteger(i) || i < 0 || i >= a.items.length) return fail(res, 'প্রশ্ন নম্বর সঠিক নয়।');
    if (answer !== undefined) { if (answer !== '' && !validAnswer(a.items[i], answer)) return fail(res, 'উত্তর সঠিক নয়।'); set[`answers.${i}`] = answer; }
    if (marked !== undefined) { if (typeof marked !== 'boolean') return fail(res, 'তথ্য সঠিক নয়।'); set[`marked.${i}`] = marked; }
    if (seconds !== undefined) { const limit = (Date.now() - a.startedAt) / 1000 + 5; if (!Number.isFinite(seconds) || seconds < 0) return fail(res, 'তথ্য সঠিক নয়।'); set[`times.${i}`] = Math.min(seconds, limit); }
    if (!Object.keys(set).length) return fail(res, 'কিছু পাঠানো হয়নি।');
    const saved = await PracticeAttempt.updateOne({ _id: a._id, status: 'active' }, { $set: set });
    if (!saved.matchedCount) return fail(res, 'পরীক্ষা আগেই জমা হয়েছে।', 409);
    res.json({ saved: true });
  }));
  router.post('/practice/attempts/:id/submit', requireUser, ownAttempt, wrap(async (req, res) => res.json(attemptView(await finish(req.attempt, req.body || {})))));
  router.post('/practice/attempts/:id/recalculate', requireUser, ownAttempt, wrap(async (req, res) => {
    const a = req.attempt; if (a.status !== 'completed') return fail(res, 'আগে পরীক্ষা জমা দাও।', 409);
    if (req.body?.reset === true) { a.modified = undefined; await a.save(); return res.json({ result: a.result, modified: null }); }
    const penalty = req.body?.enabled === false ? 0 : Number(req.body?.penalty);
    if (!validPenalty(penalty)) return fail(res, 'Negative marking 0–100% হতে হবে।');
    const { mark, negativeMarks } = calculate({ ...countOutcome(a.outcome), positive: a.positive, penalty });
    a.modified = { penalty, mark, negativeMarks, at: new Date() }; await a.save();
    res.json({ result: a.result, modified: a.modified });
  }));

  // ---- Collection report --------------------------------------------------
  router.get('/report', (req, res) => res.json(report.summary()));
  router.get('/report/missing', (req, res) => {
    const rows = report.missingRows(req.query), size = 50, pages = Math.max(1, Math.ceil(rows.length / size)), page = Math.min(pages, int(req.query.page, 1, 100000, 1));
    res.json({ total: rows.length, page, pages, items: rows.slice((page - 1) * size, page * size) });
  });
  router.get('/report/rejected', (req, res) => {
    const rows = report.rejectedRows(req.query), size = 50, pages = Math.max(1, Math.ceil(rows.length / size)), page = Math.min(pages, int(req.query.page, 1, 100000, 1));
    res.json({ total: rows.length, page, pages, items: rows.slice((page - 1) * size, page * size) });
  });
  router.get('/report/export.:format(csv|xlsx)', (req, res) => {
    const sheets = report.exportSheets(), name = `physics-question-collection-report.${req.params.format}`;
    res.set('Content-Disposition', `attachment; filename="${name}"`);
    if (req.params.format === 'csv') return res.type('text/csv; charset=utf-8').send(csv(sheets.find(s => s.name === (req.query.sheet || 'Missing'))?.rows || sheets[0].rows));
    res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').send(workbook(sheets));
  });

  // ---- Administration (role: admin, or the teacher password session) -----
  router.get('/admin/platform/users', requireAdmin, wrap(async (req, res) => {
    const users = await User.find().sort({ createdAt: -1 }).limit(1000).lean();
    const stats = new Map((await PracticeAttempt.aggregate([{ $match: { status: 'completed' } }, { $group: { _id: '$userId', exams: { $sum: 1 }, correct: { $sum: '$result.correct' }, wrong: { $sum: '$result.wrong' }, last: { $max: '$submittedAt' } } }])).map(s => [String(s._id), s]));
    res.json(users.map(u => { const s = stats.get(String(u._id)); return { id: u._id, username: u.username, name: u.name, role: u.role, disabled: u.disabled, createdAt: u.createdAt, exams: s?.exams || 0, correct: s?.correct || 0, wrong: s?.wrong || 0, last: s?.last }; }));
  }));
  router.patch('/admin/platform/users/:id', requireAdmin, wrap(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) return fail(res, 'Invalid user.');
    if (req.user && String(req.user._id) === req.params.id && (req.body?.role || req.body?.disabled)) return fail(res, 'নিজের role বদলানো বা নিজেকে বন্ধ করা যাবে না।');
    const set = {};
    if (req.body?.role !== undefined) { if (!['student', 'admin'].includes(req.body.role)) return fail(res, 'Invalid role.'); set.role = req.body.role; }
    if (typeof req.body?.disabled === 'boolean') set.disabled = req.body.disabled;
    if (req.body?.password !== undefined) { if (typeof req.body.password !== 'string' || req.body.password.length < 8) return fail(res, 'Password কমপক্ষে ৮ অক্ষর।'); set.passwordHash = await hashPassword(req.body.password); }
    if (!Object.keys(set).length) return fail(res, 'Nothing to change.');
    const user = await User.findByIdAndUpdate(req.params.id, { $set: set }, { new: true }); if (!user) return fail(res, 'User not found.', 404);
    res.json(publicUser(user));
  }));
  router.get('/admin/platform/results', requireAdmin, wrap(async (req, res) => {
    await finishExpired();
    const rows = await PracticeAttempt.find({ status: 'completed' }).sort({ submittedAt: -1 }).limit(1000).select('title kind result modified submittedAt userId').populate('userId', 'name username').lean();
    res.json(rows.map(a => ({ id: a._id, name: a.userId?.name || '—', username: a.userId?.username || '—', title: a.title, kind: a.kind, result: a.result, submittedAt: a.submittedAt })));
  }));
  // Full backup of people's data (no password hashes). Question data is in the repository.
  router.get('/admin/platform/backup', requireAdmin, wrap(async (req, res) => {
    const [users, attempts, progress] = await Promise.all([User.find().lean(), PracticeAttempt.find().lean(), Progress.find().lean()]);
    res.set('Content-Disposition', `attachment; filename="physics-platform-backup-${new Date().toISOString().slice(0, 10)}.json"`);
    res.json({ exportedAt: new Date(), users, attempts, progress });
  }));
  router.finishExpired = finishExpired;
  return router;
};
