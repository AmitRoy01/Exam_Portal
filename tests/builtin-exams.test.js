'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { definitions, getBuiltinExam, validateDefinition, studentQuestions, reviewAnswers, builtinExamId, examFields } = require('../builtin-exams');
const { validAnswerList, scoreExam } = require('../logic');

const work = getBuiltinExam('work-energy-power-exam-1');
// "এক নজরে উত্তর" table of the solutions PDF, ten answers per row.
const KEY = ('BBDBADCACD' + 'ADCDBCCCDD' + 'CACCBADBDC' + 'DDBACCDACD' + 'BAACDABBBC'
  + 'BBABCADDBB' + 'CADACBAACD' + 'BADDBACDAD' + 'BBDDBAAABA' + 'DACBCCACBC').split('');

test('Work, Energy & Power Exam - 1 matches the solutions PDF key', () => {
  assert.equal(work.title, 'Work, Energy & Power Exam - 1');
  assert.deepEqual(examFields(work).answerKey, KEY);
  assert.equal(scoreExam(examFields(work), KEY).mark, 100);
});
test('Every built-in exam is valid, with distinct options and a storable ID', () => {
  for (const def of definitions) {
    validateDefinition(def);
    const fields = examFields(def);
    assert.equal(validAnswerList(fields.answerKey, fields.questionCount), true);
    assert.match(builtinExamId(def.key), /^[a-f0-9]{24}$/);
    def.questions.forEach((q, i) => assert.equal(new Set(q.options).size, 4, `Q${i + 1} has duplicate options`));
  }
});
test('Questions sent during the exam contain no answers or explanations', () => {
  for (const q of studentQuestions(work)) assert.deepEqual(Object.keys(q).filter(k => !['text', 'options', 'section', 'stimulus'].includes(k)), []);
  assert.equal(studentQuestions(work)[93].stimulus.from, 94);
  assert.equal(studentQuestions(work)[98].stimulus, undefined);
  assert.equal(reviewAnswers(work).length, 100);
});
test('Broken definitions are rejected', () => {
  assert.throws(() => validateDefinition({ key: 'x', title: 'X', questions: [{ text: 'q', options: ['1', '2', '3'], answer: 'A', explanation: 'e' }] }), /4 options/);
});
