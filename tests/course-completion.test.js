// Can a student finish the real course at 100%?
//
// Plays every lesson of the real content in order using the app's own quiz
// code: many attempts per quiz (each draws a different set from the pool),
// all answered correctly. Every pool question must grade as right, every
// lesson must have a quiz with its own id (the "Take Quiz" link), every
// module must unlock, and overall progress must end at 100%.
// The jsdom click-through of the same course is tests/course-journey.test.js.
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { prepareAttempt, calculateScore, isAnswered, isSelfCheck } from '../app/quizzes/quiz-engine.js';
import { getProgress, resetProgress, markLessonComplete } from '../core/storage.js';
import { checkPrerequisite, unlockNextModule, getOverallProgress } from '../storage/progress.js';

const store = {};
global.localStorage = {
  getItem: (key) => store[key] ?? null,
  setItem: (key, val) => { store[key] = String(val); },
  removeItem: (key) => { delete store[key]; },
};
global.sessionStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const lessonsData = JSON.parse(readFileSync(join(ROOT, 'content/lessons.json'), 'utf8'));
const quizzesData = JSON.parse(readFileSync(join(ROOT, 'content/quizzes.json'), 'utf8'));
const lessons = lessonsData.modules.flatMap((m) => m.lessons.map((l) => ({ ...l, moduleId: m.id })));
const ATTEMPTS_PER_QUIZ = 40;

// Small seeded RNG so a failure always reproduces.
function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function correctAnswerFor(q) {
  if (q.type === 'fill-blank') return [].concat(q.correctAnswer)[0];
  if (q.type === 'true-false') return Boolean(q.correctAnswer);
  return Number(q.correctAnswer);
}

describe('a student can finish the course at 100%', () => {
  beforeAll(() => resetProgress());

  test('every lesson has a quiz with the same id', () => {
    const missing = lessons.filter((l) => !quizzesData.quizzes.some((q) => q.id === l.id)).map((l) => l.id);
    expect(missing).toEqual([]);
  });

  test('every quiz belongs to a real lesson', () => {
    const orphans = quizzesData.quizzes
      .filter((q) => !lessons.some((l) => l.id === (q.lessonId || q.id)))
      .map((q) => q.id);
    expect(orphans).toEqual([]);
  });

  test('answer keys are usable: true/false is boolean, fill-blank is not empty', () => {
    const bad = [];
    for (const quiz of quizzesData.quizzes) {
      for (const q of quiz.questions) {
        if (isSelfCheck(q)) continue;
        if (q.type === 'true-false' && typeof q.correctAnswer !== 'boolean') bad.push(`${q.id}: true/false answer is not boolean`);
        if (q.type === 'fill-blank' && ![].concat(q.correctAnswer).some((a) => String(a).trim())) bad.push(`${q.id}: empty fill-blank answer`);
        if (!['multiple-choice', 'true-false', 'fill-blank'].includes(q.type)) bad.push(`${q.id}: type "${q.type}" cannot be graded`);
      }
    }
    expect(bad).toEqual([]);
  });

  test(`playing every lesson in order: ${ATTEMPTS_PER_QUIZ} all-correct tries per quiz score 100%, ending at 100%`, () => {
    const problems = [];
    lessons.forEach((lesson, n) => {
      const quiz = quizzesData.quizzes.find((q) => q.id === lesson.id);
      if (!quiz) return; // reported by the first test
      if (!checkPrerequisite(lesson.moduleId, lessonsData).allowed) {
        problems.push(`${lesson.id}: ${lesson.moduleId} is still locked when the student reaches it`);
      }
      const rng = seeded(1000 + n);
      const history = [];
      for (let t = 0; t < ATTEMPTS_PER_QUIZ; t += 1) {
        const questions = prepareAttempt(quiz, history, rng);
        const answers = questions.map((q) => (isSelfCheck(q) ? null : correctAnswerFor(q)));
        questions.forEach((q, i) => {
          if (!isAnswered(q, answers[i])) problems.push(`${q.id}: the right answer is not accepted as an answer`);
        });
        const result = calculateScore(questions, answers);
        if (result.total === 0) { problems.push(`${quiz.id}: an attempt had no scored questions`); break; }
        if (result.score !== 100) {
          const wrong = result.details.filter((d) => !d.correct).map((d) => d.questionId);
          problems.push(`${quiz.id}: all-correct try scored ${result.score}% (marked wrong: ${wrong.join(', ')})`);
        }
        history.push({ questionIds: questions.map((q) => q.id), missed: [] });
      }
      markLessonComplete(lesson.id, 100);
      unlockNextModule(lesson.id, lessonsData);
    });

    expect([...new Set(problems)]).toEqual([]);
    expect(getProgress().unlockedModules).toHaveLength(lessonsData.modules.length);
    expect(getOverallProgress(lessonsData)).toMatchObject({
      totalLessons: lessons.length,
      completedLessons: lessons.length,
      percent: 100,
    });
  });

  test('the final quiz can be passed once every lesson is done', () => {
    const finalQuiz = quizzesData.quizzes.find((q) => q.lessonId && q.id !== q.lessonId);
    expect(finalQuiz).toBeDefined();
    const questions = prepareAttempt(finalQuiz, [], seeded(7));
    const result = calculateScore(questions, questions.map((q) => (isSelfCheck(q) ? null : correctAnswerFor(q))));
    expect(result.passed).toBe(true);
  });
});
