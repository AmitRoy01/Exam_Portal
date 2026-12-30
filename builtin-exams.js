'use strict';
// Exams whose questions, answers and explanations ship with the app (exams/*.json) instead of a Google Drive file.
// To add another one: create its JSON file and add a require() line below (static requires get bundled by Netlify/Vercel).
const crypto = require('node:crypto');
const definitions = [
  require('./exams/work-energy-power-exam-1.json')
];

const OPTIONS = ['A', 'B', 'C', 'D'];
const isText = value => typeof value === 'string' && value.trim() !== '';

function validateDefinition(def) {
  const problem = message => { throw new Error(`Built-in exam "${def.key}": ${message}`); };
  if (!isText(def.key) || !isText(def.title)) problem('key and title are required.');
  if (!Array.isArray(def.questions) || !def.questions.length || def.questions.length > 200) problem('1–200 questions are required.');
  def.questions.forEach((q, i) => {
    if (!isText(q.text) || !isText(q.explanation)) problem(`question ${i + 1} needs text and explanation.`);
    if (!Array.isArray(q.options) || q.options.length !== 4 || !q.options.every(isText)) problem(`question ${i + 1} needs 4 options.`);
    if (!OPTIONS.includes(q.answer)) problem(`question ${i + 1} needs an answer A/B/C/D.`);
  });
  return def;
}

const byKey = new Map(definitions.map(def => [validateDefinition(def).key, def]));
const findRange = (list, number) => (list || []).find(x => number >= x.from && number <= x.to);

// What a student may see during the exam: never includes answers or explanations.
function studentQuestions(def) {
  return def.questions.map((q, i) => {
    const section = findRange(def.sections, i + 1);
    const stimulus = findRange(def.stimuli, i + 1);
    return { text: q.text, options: q.options, ...(section && { section: section.title }),
      ...(stimulus && { stimulus: { from: stimulus.from, to: stimulus.to, text: stimulus.text } }) };
  });
}
// Only for completed attempts.
function reviewAnswers(def) { return def.questions.map(q => ({ answer: q.answer, explanation: q.explanation })); }

// Fixed ID per exam, so the student link is the same on every server and concurrent cold starts can't create duplicates.
function builtinExamId(key) { return crypto.createHash('sha256').update(`builtin-exam:${key}`).digest('hex').slice(0, 24); }
function examFields(def) {
  return { title: def.title, questionCount: def.questions.length, durationMinutes: def.durationMinutes,
    negativePercentage: def.negativePercentage, answerKey: def.questions.map(q => q.answer), builtinKey: def.key };
}

module.exports = { definitions, getBuiltinExam: key => byKey.get(key), validateDefinition, studentQuestions, reviewAnswers, builtinExamId, examFields };
