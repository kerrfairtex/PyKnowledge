/**
 * Every scored fill-in-the-blank, answered the way a student really types on
 * a phone, must be marked right; a genuinely wrong word must still be wrong.
 */
import { readFileSync } from 'fs';
import { validateAnswer } from '../utils/validator.js';
import { calculateScore } from '../app/quizzes/quiz-engine.js';

const data = JSON.parse(readFileSync(new URL('../content/quizzes.json', import.meta.url), 'utf8'));
const quizzes = data.quizzes || data;
const blanks = quizzes.flatMap((z) => z.questions)
  .filter((q) => q.type === 'fill-blank' && !q.reviewPrompt);

const first = (q) => String(Array.isArray(q.correctAnswer) ? q.correctAnswer[0] : q.correctAnswer);

// The ways a phone keyboard or a hurried student changes a right answer.
const variants = (a) => [
  a,
  a.toUpperCase(),
  a[0].toUpperCase() + a.slice(1), // auto-capitalised first letter
  ` ${a} `, // stray spaces
  `${a}.`, // keyboard added a full stop
  /^[A-Za-z_]+$/.test(a) ? `${a}()` : a, // wrote it as a call
  a.replace(/"/g, '“').replace(/'/g, '’') // curly quotes
];

describe('scored fill-blanks accept how students actually type', () => {
  test('there are scored blanks to check', () => {
    expect(blanks.length).toBeGreaterThan(25);
  });

  test.each(blanks.map((q) => [q.id, q]))('%s', (_id, q) => {
    for (const v of variants(first(q))) {
      expect([v, validateAnswer(q, v)]).toEqual([v, true]);
    }
  });
});

describe('typing the object in front of the blank is accepted', () => {
  const byId = Object.fromEntries(blanks.map((q) => [q.id, q]));
  test.each([
    ['lesson-7-3-q4', 'json.loads'],
    ['cap-q10', 'json.load()'],
    ['lesson-5-1-q4', 'fruits.append'],
    ['lesson-5-4-q4', 'd.items()'],
    ['lesson-9-2-q5', 'super().__init__'],
    ['lesson-7-2-q4', '“w”']
  ])('%s: %s', (id, typed) => {
    expect(validateAnswer(byId[id], typed)).toBe(true);
  });
});

describe('wrong answers are still wrong', () => {
  const byId = Object.fromEntries(blanks.map((q) => [q.id, q]));
  test.each([
    ['lesson-2-2-q5', 'while'],
    ['lesson-7-3-q4', 'json.load'], // load is not loads
    ['cap-q10', 'loads'],
    ['lesson-3-1-q4', '5'],
    ['lesson-2-1-q4', '>'],
    ['lesson-3-3-q5', 'continue'],
    ['lesson-4-3-q4', 'print'],
    ['lesson-7-2-q4', 'r'],
    ['lesson-1-1-q3', 'x.print.y'],
    ['lesson-1-1-q3', '']
  ])('%s: %j', (id, typed) => {
    expect(validateAnswer(byId[id], typed)).toBe(false);
  });
});

describe('every quiz scores 100% when answered right, phone-style', () => {
  test.each(quizzes.map((z) => [z.id, z]))('%s', (_id, z) => {
    const answers = z.questions.map((q) => {
      if (q.type === 'fill-blank') return q.reviewPrompt ? '' : `${first(q).toUpperCase()} `;
      return q.correctAnswer;
    });
    const r = calculateScore(z.questions, answers);
    expect(r.score).toBe(100);
    expect(r.passed).toBe(true);
  });
});
