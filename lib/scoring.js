'use strict';
// Pure scoring helpers. Every mark a student sees is calculated here, on the server.
const round = n => Math.round((n + Number.EPSILON) * 100) / 100 || 0;

function validPenalty(value) { return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100; }

// Score = Correct × Positive Marks − Wrong × (Positive Marks × penalty%)
function calculate({ correct, wrong, skipped, positive = 1, penalty = 25 }) {
  const total = correct + wrong + skipped;
  const negativeMarks = round(wrong * positive * penalty / 100);
  return {
    totalQuestions: total, correct, wrong, skipped, positive, penalty, negativeMarks,
    mark: round(correct * positive - wrong * positive * penalty / 100),
    totalMarks: round(total * positive),
    accuracy: correct + wrong ? round(correct / (correct + wrong) * 100) : 0
  };
}
// outcome: one letter per question — c(orrect), w(rong), s(kipped)
function outcomeOf(answers, correctLetters) {
  return correctLetters.map((letter, i) => !answers[i] ? 's' : answers[i] === letter ? 'c' : 'w').join('');
}
function countOutcome(outcome) {
  const counts = { correct: 0, wrong: 0, skipped: 0 };
  for (const x of outcome) counts[x === 'c' ? 'correct' : x === 'w' ? 'wrong' : 'skipped']++;
  return counts;
}
module.exports = { round, validPenalty, calculate, outcomeOf, countOutcome };
