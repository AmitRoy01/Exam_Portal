'use strict';
// MongoDB stores only people and their results. Questions are built in (see lib/bank.js).
const mongoose = require('mongoose');
const { Schema } = mongoose;
const model = (name, schema, collection) => mongoose.models[name] || mongoose.model(name, schema, collection);

const userSchema = new Schema({
  username: { type: String, required: true, unique: true, lowercase: true, trim: true },
  name: { type: String, required: true, maxlength: 100 },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ['student', 'admin'], default: 'student' },
  disabled: { type: Boolean, default: false },
  searches: { type: [String], default: [] },
  recent: { type: [String], default: [] }
}, { timestamps: true, versionKey: false });

const breakdown = { penalty: Number, mark: Number, negativeMarks: Number };
// One document per exam sitting. It is kept permanently: this is the student's mark record.
const practiceAttemptSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  kind: { type: String, enum: ['model', 'custom', 'wrong', 'unsolved', 'bookmark'], required: true },
  testId: { type: String, default: '' },
  title: { type: String, required: true },
  config: { type: Schema.Types.Mixed },
  items: { type: [{ _id: false, q: String, p: String, k: String, cat: String }], required: true }, // question id, option order, correct letter, standard
  answers: { type: [String], required: true },
  marked: { type: [Boolean], required: true },
  times: { type: [Number], required: true },
  positive: { type: Number, default: 1 },
  penalty: { type: Number, required: true, min: 0, max: 100 },
  startedAt: { type: Date, required: true },
  deadlineAt: { type: Date, required: true },
  submittedAt: Date,
  status: { type: String, enum: ['active', 'completed'], default: 'active' },
  outcome: String,
  result: { type: { _id: false, ...breakdown, totalQuestions: Number, correct: Number, wrong: Number, skipped: Number, totalMarks: Number, accuracy: Number, seconds: Number, positive: Number } },
  modified: { type: { _id: false, ...breakdown, at: Date } } // Recalculated with another negative marking; the original result never changes.
}, { timestamps: true, versionKey: false });
practiceAttemptSchema.index({ userId: 1, status: 1, submittedAt: -1 });
practiceAttemptSchema.index({ status: 1, deadlineAt: 1 });
// At most one running attempt of the same exam per student, even with two tabs starting at once.
practiceAttemptSchema.index({ userId: 1, testId: 1 }, { unique: true, partialFilterExpression: { status: 'active' } });

const progressSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  questionId: { type: String, required: true },
  bookmarked: { type: Boolean, default: false },
  favourite: { type: Boolean, default: false },
  read: { type: Boolean, default: false },
  correct: { type: Number, default: 0 },
  wrong: { type: Number, default: 0 },
  last: { type: String, enum: ['', 'c', 'w', 's'], default: '' }
}, { timestamps: true, versionKey: false });
progressSchema.index({ userId: 1, questionId: 1 }, { unique: true });

module.exports = {
  User: model('User', userSchema, 'users'),
  PracticeAttempt: model('PracticeAttempt', practiceAttemptSchema, 'practice_attempts'),
  Progress: model('Progress', progressSchema, 'question_progress')
};
