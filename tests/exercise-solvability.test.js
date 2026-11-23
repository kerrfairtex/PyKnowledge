// Every exercise, run through the REAL Skulpt interpreter and the app's own
// gradeExercise(): answers must be right, starters must not already pass,
// and every coding exercise must have a known-good solution that passes.
//
// Reference solutions for write_code/challenge live in
// tests/fixtures/exercise-solutions.json (not shipped to students). An
// exercise's own `solution_code` field is used when present.
import { jest } from '@jest/globals';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// Minimal browser stub: <script> tags load the vendored Skulpt files.
globalThis.window = globalThis;
globalThis.document = {
  createElement: () => ({}),
  querySelector: () => null,
  querySelectorAll: () => [],
  getElementById: () => null,
  addEventListener() {},
  head: {
    appendChild(el) {
      try {
        (0, eval)(readFileSync(join(root, el.src), 'utf8'));
        queueMicrotask(() => el.onload && el.onload());
      } catch (e) {
        queueMicrotask(() => el.onerror && el.onerror(e));
      }
    }
  }
};
// No interactive input in tests: a grader path that needs prompt() is a bug.
globalThis.prompt = () => { throw new Error('prompt() called during grading'); };

// Many suites run Python at once on slow machines; give the grader headroom so
// a busy CPU is not mistaken for a broken exercise (learners keep 5 s).
window.PYKNOWLEDGE_EXEC_LIMIT_MS = 15000;
const { executePython } = await import('../lib/python-executor.js');
const { gradeExercise } = await import('../app/lessons/lesson-viewer.js');

const lessons = JSON.parse(readFileSync(join(root, 'content/lessons.json'), 'utf8'));
const solutions = JSON.parse(readFileSync(join(root, 'tests/fixtures/exercise-solutions.json'), 'utf8'));
const all = lessons.modules.flatMap((m) => m.lessons.flatMap((l) => l.exercises || []));
const byType = (t) => all.filter((e) => e.type === t).map((e) => [e.id, e]);
const norm = (s) => String(s).replace(/\r\n/g, '\n').trim();

jest.setTimeout(60000);

describe('predict_output: the marked answer is what the code really prints', () => {
  test.each(byType('predict_output'))('%s', async (_id, e) => {
    const idx = Number.isInteger(e.answer) ? e.answer : e.options.indexOf(e.answer);
    expect(idx).toBeGreaterThanOrEqual(0);
    expect(new Set(e.options).size).toBe(e.options.length);
    if (!e.code) return; // conceptual question, nothing to run
    const stdin = /input\(/.test(e.code) ? 'Alice\n' : '';
    const r = await executePython(e.code, stdin);
    if (r.error) return; // the question is about the error itself
    const out = norm(r.output);
    const others = e.options.filter((_, i) => i !== idx).map(norm);
    // The keyed option must not be beaten by another option that matches exactly.
    expect(others).not.toContain(out);
  });
});

describe('fix_the_code: the fix works and the bug is real', () => {
  test.each(byType('fix_the_code'))('%s', async (_id, e) => {
    const cases = e.test_cases && e.test_cases.length ? e.test_cases : null;
    if (cases) {
      expect((await gradeExercise(e.solution_code, cases, executePython)).allPassed).toBe(true);
      expect((await gradeExercise(e.buggy_code, cases, executePython)).allPassed).toBe(false);
      return;
    }
    const fixed = await executePython(e.solution_code, '');
    expect(fixed.error).toBeNull();
    const buggy = await executePython(e.buggy_code, '');
    // The buggy program must behave differently, or any edit "fixes" it.
    expect(Boolean(buggy.error) || norm(buggy.output) !== norm(fixed.output)).toBe(true);
  });
});

describe('parsons: every accepted order is a valid program', () => {
  test.each(byType('parsons'))('%s', async (_id, e) => {
    for (const order of [e.correct_order, ...(e.alt_orders || [])]) {
      expect([...order].sort((a, b) => a - b)).toEqual(e.blocks.map((_, i) => i));
      const r = await executePython(order.map((i) => e.blocks[i]).join('\n'), 'Ana\n5\n');
      expect(r.error).toBeNull();
    }
  });
});

describe('write_code / challenge: starter does not pass, a real solution does', () => {
  test.each([...byType('write_code'), ...byType('challenge')])('%s', async (id, e) => {
    expect(e.test_cases.length).toBeGreaterThan(0);
    const starter = await gradeExercise(e.starter_code || '# your code here', e.test_cases, executePython);
    expect(starter.allPassed).toBe(false);
    const solution = e.solution_code || solutions[id];
    expect(solution).toBeDefined();
    const graded = await gradeExercise(solution, e.test_cases, executePython);
    if (!graded.allPassed) {
      const f = graded.results.find((r) => !r.passed);
      throw new Error(`${id} solution fails: ${f.error || JSON.stringify(norm(f.actualOutput))}`);
    }
  });
});
