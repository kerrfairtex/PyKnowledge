/**
 * Rules for the quiz content itself: pools big enough that a retry asks new
 * questions, a code question in every try, every answer explained, no
 * question repeated anywhere in the course, and true/false not lopsided.
 */
import { readFileSync } from 'fs';
import { prepareAttempt, calculateScore, answerReviewHtml, buildAnswerReview } from '../app/quizzes/quiz-engine.js';

const { quizzes } = JSON.parse(readFileSync(new URL('../content/quizzes.json', import.meta.url), 'utf8'));
const scoredOf = (z) => z.questions.filter((q) => q.reviewPrompt !== true);
const all = quizzes.flatMap((z) => scoredOf(z).map((q) => ({ quiz: z.id, ...q })));
const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();

test.each(quizzes.map((z) => [z.id, z]))('%s: pool is bigger than one try and includes code', (_id, z) => {
  const pool = scoredOf(z);
  expect(Number.isInteger(z.questionsPerAttempt)).toBe(true);
  expect(pool.length).toBeGreaterThanOrEqual(z.questionsPerAttempt + 3);
  expect(z.codePerAttempt).toBeGreaterThanOrEqual(1);
  expect(pool.filter((q) => q.code).length).toBeGreaterThanOrEqual(z.codePerAttempt + 1);
});

test('every scored question explains its answer', () => {
  const missing = all.filter((q) => !q.explanation || q.explanation.trim().length < 15).map((q) => q.id);
  expect(missing).toEqual([]);
});

test('no question is repeated anywhere in the course (same wording and code)', () => {
  const seen = new Map();
  const repeats = [];
  for (const q of all) {
    const key = `${norm(q.question)}|${norm(q.code)}`;
    if (seen.has(key)) repeats.push(`${seen.get(key)} = ${q.id}`);
    else seen.set(key, q.id);
  }
  expect(repeats).toEqual([]);
});

test('true/false answers are balanced (35-65% True)', () => {
  const tf = all.filter((q) => q.type === 'true-false');
  const share = tf.filter((q) => q.correctAnswer === true).length / tf.length;
  expect(share).toBeGreaterThanOrEqual(0.35);
  expect(share).toBeLessThanOrEqual(0.65);
});

test('multiple-choice options are distinct and the answer index is valid', () => {
  for (const q of all.filter((x) => x.type === 'multiple-choice')) {
    expect(new Set(q.options).size).toBe(q.options.length);
    expect(q.correctAnswer).toBeGreaterThanOrEqual(0);
    expect(q.correctAnswer).toBeLessThan(q.options.length);
  }
});

test('one mistake per 5-question try still passes; two do not', () => {
  const z = quizzes.find((q) => q.id === 'lesson-1-2');
  const qs = prepareAttempt(z, [], () => 0.5).filter((q) => !q.reviewPrompt);
  const right = (q) => (q.type === 'fill-blank' ? [].concat(q.correctAnswer)[0] : q.correctAnswer);
  const wrong = (q) => (q.type === 'true-false' ? !q.correctAnswer : q.type === 'multiple-choice' ? (q.correctAnswer + 1) % q.options.length : 'zzz');
  expect(calculateScore(qs, qs.map((q, i) => (i < 1 ? wrong(q) : right(q)))).passed).toBe(true);
  expect(calculateScore(qs, qs.map((q, i) => (i < 2 ? wrong(q) : right(q)))).passed).toBe(false);
});

test('a first failed try hides right answers and explanations; reveal shows them', () => {
  const qs = [{ id: 'a', type: 'true-false', question: 'Q?', correctAnswer: true, explanation: 'Because it is.' }];
  const result = calculateScore(qs, [false]);
  const hidden = answerReviewHtml(buildAnswerReview(qs, [false], result), { reveal: false });
  expect(hidden).not.toMatch(/quiz-review-right/);
  expect(hidden).not.toMatch(/Because it is/);
  expect(hidden).toMatch(/hidden for now/);
  const shown = answerReviewHtml(buildAnswerReview(qs, [false], result), { reveal: true });
  expect(shown).toMatch(/quiz-review-right/);
  expect(shown).toMatch(/Because it is/);
});
