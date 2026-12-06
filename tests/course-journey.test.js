// Full-course end-to-end journey against the REAL app.
//
// Boots core/engine.js on the real index.html markup in jsdom, creates a
// profile by tapping the on-screen keypads, then for EVERY lesson: opens it,
// confirms the next lesson is locked, fails the quiz once, retries and passes,
// and follows Continue. Finishes with the capstone and checks the dashboard
// and progress page read 100%, then signs out/in and checks nothing is lost.
//
// Runs under testEnvironment: 'node'; jsdom globals are wired up manually.
import { jest } from '@jest/globals';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { webcrypto } from 'crypto';
import { JSDOM } from 'jsdom';

// E2E_ROOT=dist runs the whole journey against the built site (npm run build).
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = process.env.E2E_ROOT ? join(REPO, process.env.E2E_ROOT) : REPO;
const load = (p) => import(pathToFileURL(join(ROOT, p)).href);
const lessonsData = JSON.parse(readFileSync(join(ROOT, 'content/lessons.json'), 'utf8'));
const quizzesData = JSON.parse(readFileSync(join(ROOT, 'content/quizzes.json'), 'utf8'));
const PIN = '1298'; // includes a 9 on purpose: every digit must be tappable

jest.setTimeout(600000);

// ---- DOM + globals ---------------------------------------------------------
const dom = new JSDOM(readFileSync(join(ROOT, 'index.html'), 'utf8'), {
  url: 'http://localhost/#/login',
  pretendToBeVisual: true
});
const w = dom.window;
const pageErrors = [];
w.addEventListener('error', (e) => pageErrors.push(String(e.message)));
for (const k of ['window', 'document', 'navigator', 'location', 'localStorage', 'sessionStorage',
  'HTMLElement', 'Element', 'Node', 'Event', 'KeyboardEvent', 'MouseEvent', 'CustomEvent',
  'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'history', 'DOMParser']) {
  Object.defineProperty(globalThis, k, { value: w[k], configurable: true, writable: true });
}
globalThis.window = w;
if (!globalThis.crypto?.subtle) Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true });
if (!w.crypto?.subtle) Object.defineProperty(w, 'crypto', { value: webcrypto, configurable: true });
// Reduced motion: skips the router's 200 ms exit animation.
w.matchMedia = globalThis.matchMedia = (q) => ({
  matches: /reduce/.test(q), media: q,
  addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}
});
w.IntersectionObserver = globalThis.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
w.ResizeObserver = globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
w.HTMLCanvasElement.prototype.getContext = () => null;
w.scrollTo = () => {};
w.Element.prototype.scrollIntoView = () => {};
if (!w.HTMLFormElement.prototype.requestSubmit) {
  w.HTMLFormElement.prototype.requestSubmit = function () {
    this.dispatchEvent(new w.Event('submit', { cancelable: true, bubbles: true }));
  };
}
// Content is served from the repo, like the static server would.
globalThis.fetch = w.fetch = async (url) => {
  const p = String(url).replace(/^https?:\/\/[^/]+\//, '').replace(/^\//, '').split('?')[0];
  try {
    const body = readFileSync(join(ROOT, p), 'utf8');
    return { ok: true, status: 200, json: async () => JSON.parse(body), text: async () => body };
  } catch {
    return { ok: false, status: 404, json: async () => ({}), text: async () => '' };
  }
};

// ---- helpers -----------------------------------------------------------------
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
async function settle() { for (let i = 0; i < 6; i++) await tick(5); }
const $ = (s) => w.document.querySelector(s);
const $$ = (s) => [...w.document.querySelectorAll(s)];
const main = () => w.document.getElementById('main-content');
const text = () => main().textContent.replace(/\s+/g, ' ');
async function go(hash) { w.location.hash = hash; await settle(); }
const click = (el) => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
const submit = (form) => form.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
async function waitFor(fn, label, ms = 10000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { const v = fn(); if (v) return v; await tick(20); }
  throw new Error(`timeout waiting for ${label}; screen: ${text().slice(0, 200)}`);
}

const failures = [];
function check(name, cond, detail = '') {
  if (!cond) failures.push(`${name}${detail ? ` (${detail})` : ''}`);
  return Boolean(cond);
}

const bankQuestion = (quiz) => {
  const legend = $('#quiz-form legend').textContent.trim();
  // Code questions share a prompt, so match the code shown with it too.
  const codeEl = $('#quiz-form .quiz-code');
  const code = codeEl ? codeEl.textContent : '';
  const q = quiz.questions.find((x) => x.question.trim() === legend && (x.code || '') === code);
  if (!q) throw new Error(`question on screen is not in ${quiz.id}: ${legend}`);
  return q;
};

function answerCurrent(quiz, wantCorrect) {
  const q = bankQuestion(quiz);
  if (q.reviewPrompt) { const ta = $('#quiz-form textarea'); if (ta) ta.value = 'my answer'; return; }
  if (q.type === 'multiple-choice') {
    const right = q.options[q.correctAnswer];
    $$('#quiz-form .quiz-option')
      .find((l) => (l.textContent.trim() === right) === wantCorrect)
      .querySelector('input').checked = true;
  } else if (q.type === 'true-false') {
    const v = wantCorrect ? q.correctAnswer : !q.correctAnswer;
    $(`#quiz-form input[value="${v ? 'true' : 'false'}"]`).checked = true;
  } else {
    const a = Array.isArray(q.correctAnswer) ? q.correctAnswer[0] : q.correctAnswer;
    // Upper-case + padding: fill-blank grading must ignore case/whitespace.
    $('#quiz-form input[type=text]').value = wantCorrect ? ` ${String(a).toUpperCase()} ` : 'zzz-wrong';
  }
}

async function takeQuiz(quiz, wrongBudget, viaSplash = true) {
  if (viaSplash) click(await waitFor(() => $('#quiz-start-btn'), `start button for ${quiz.id}`));
  await settle();
  await waitFor(() => $('#quiz-form legend'), `questions for ${quiz.id}`);

  // A blank scored answer must not advance.
  const first = bankQuestion(quiz);
  if (!first.reviewPrompt) {
    const legend = $('#quiz-form legend').textContent;
    submit($('#quiz-form')); await settle();
    check(`${quiz.id}: blank answer is blocked`,
      $('#quiz-form legend')?.textContent === legend && !$('#quiz-unanswered').hidden);
  }

  let wrong = 0;
  for (let guard = 0; guard < 60; guard++) {
    const form = $('#quiz-form');
    if (!form || form.hidden) break;
    const beWrong = !bankQuestion(quiz).reviewPrompt && wrong < wrongBudget;
    answerCurrent(quiz, !beWrong);
    if (beWrong) wrong++;
    submit(form);
    await settle();
  }
  return waitFor(() => $('.quiz-result'), `result for ${quiz.id}`);
}

let auth;
let storage;

beforeAll(async () => {
  await load('core/engine.js');
  auth = await load('storage/auth.js');
  storage = await load('core/storage.js');
  await waitFor(() => $('#btn-create-profile'), 'welcome screen');
});

afterAll(() => { dom.window.close(); });

describe('full course: sign up -> every lesson + quiz -> 100%', () => {
  test('sign up by tapping the on-screen keypads only', async () => {
    click($('#btn-create-profile')); await settle();
    $('#reg-name').value = 'Ana Cruz';
    submit($('#register-form')); await settle();

    for (const d of PIN) click($(`#reg-keypad [data-key="${d}"]`));
    click($('#reg-keypad [data-key="enter"]')); await settle();

    const digits = $$('#reg-confirm-keypad [data-key]').map((b) => b.dataset.key).filter((k) => /^\d$/.test(k)).sort();
    expect(digits).toEqual(['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']);
    for (const d of PIN) click($(`#reg-confirm-keypad [data-key="${d}"]`));
    expect($('#reg-pin-confirm').value).toBe(PIN);
    click($('#reg-confirm-keypad [data-key="enter"]'));

    await waitFor(() => $('#dash-greeting'), 'dashboard after sign-up', 20000);
    await settle();
    expect($('#dash-greeting').textContent).toMatch(/Ana/);
    expect(auth.isAuthenticated()).toBe(true);
    expect($('.dash-overall-count').textContent).toMatch(/0\/28 lessons · 0%/);

    // First visit: the guided tour opens on its own, and is skippable.
    expect($('.tour-card')).toBeTruthy();
    expect($('.tour-card').textContent).toMatch(/Welcome to PyKnowledge/);
    click($('.tour-card [data-tour="skip"]'));
    expect($('.tour-root')).toBeNull();
    expect($('#dash-howto')).toBeTruthy();

    // The final quiz stays locked until every lesson is passed.
    await go('#/quiz/capstone-final');
    expect(text()).toMatch(/Quiz Locked/);
    expect(text()).toMatch(/28 of 28 to go/);
  });

  test('every lesson: locked until the previous quiz is passed; fail then pass; Continue moves on', async () => {
    const all = lessonsData.modules.flatMap((m) => m.lessons.map((l) => ({ ...l, moduleId: m.id })));
    let nextHash = null;

    for (let i = 0; i < all.length; i++) {
      const L = all[i];
      const next = all[i + 1];

      if (next && next.moduleId === L.moduleId) {
        await go(`#/lesson/${next.id}`);
        check(`${next.id} is locked before ${L.id} is passed`, /Lesson Locked/.test(text()));
      }

      if (nextHash) {
        await go(nextHash);
      } else {
        await go(`#/module/${L.moduleId}`);
        click($('.module-detail .btn-primary')); await settle();
      }
      if (!check(`${L.id} opens`, $('.lesson-viewer'), text().slice(0, 120))) break;
      check(`${L.id} starts "In progress" with Next disabled`, $('.badge--pending') && $('.lesson-actions button[disabled]'));
      check(`${L.id} renders all exercises`, $$('.exercise-card').length === (L.exercises || []).length);

      // Multi-line predict_output answers must still grade as correct when clicked.
      for (const ex of (L.exercises || []).filter((e) => e.type === 'predict_output')) {
        const idx = Number.isInteger(ex.answer) ? ex.answer : ex.options.indexOf(ex.answer);
        const radio = $(`input[name="ex-${ex.id}"][value="${idx}"]`);
        radio.checked = true;
        click($(`.check-predict-btn[data-exercise-id="${ex.id}"]`));
        const fb = $(`#exercise-${ex.id} .exercise-feedback`);
        check(`${ex.id} correct option is accepted`, fb.classList.contains('success'), fb.textContent.slice(0, 80));
      }

      click($('[data-take-quiz]')); await settle();
      const quiz = quizzesData.quizzes.find((q) => q.id === L.id);
      const scored = quiz.questions.filter((q) => !q.reviewPrompt).length;

      let r = await takeQuiz(quiz, scored - Math.ceil(scored * 0.7) + 1);
      check(`${L.id} attempt 1 fails`, r.classList.contains('failed'));
      check(`${L.id} failing does not complete it`, !storage.getProgress().completedLessons.includes(L.id));

      click($('#quiz-retry')); // retry skips the start splash
      r = await takeQuiz(quiz, 0, false);
      check(`${L.id} attempt 2 passes at 100%`, r.classList.contains('passed') && /Passed with 100%/.test(r.textContent));
      const p = storage.getProgress();
      check(`${L.id} marked complete`, p.completedLessons.includes(L.id));
      check(`${L.id} both attempts recorded`, (p.quizAttempts[L.id] || []).length === 2);

      const cont = [...r.querySelectorAll('a')].find((a) => a.textContent.trim() === 'Continue');
      const want = next ? `#/lesson/${next.id}` : '#/quiz/capstone-final';
      check(`${L.id} Continue -> ${want}`, cont?.getAttribute('href') === want, cont?.getAttribute('href'));
      nextHash = want === '#/dashboard' ? null : want;
    }

    expect(failures).toEqual([]);
  });

  test('capstone passes and reports course complete', async () => {
    await go('#/dashboard');
    await waitFor(() => $('.dash-overall-count'), 'dashboard');
    const fin = $('.dash-next--final .dash-next-btn');
    expect(fin && fin.getAttribute('href')).toBe('#/quiz/capstone-final');
    await go('#/quiz/capstone-final');
    const r = await takeQuiz(quizzesData.quizzes.find((q) => q.id === 'capstone-final'), 0);
    expect(r.classList.contains('passed')).toBe(true);
    expect(r.textContent).toMatch(/Course complete/);
  });

  test('dashboard reads 100%', async () => {
    await go('#/dashboard');
    await waitFor(() => $('.dash-overall-count'), 'dashboard');
    expect($('.dash-overall-count').textContent).toMatch(/28\/28 lessons · 100%/);
    expect($('.dash-overall .dash-bar-fill').style.width).toBe('100%');
    expect($$('.dash-card--done')).toHaveLength(lessonsData.modules.length);
    expect($$('.dash-card--locked')).toHaveLength(0);
    expect(text()).toMatch(/Course complete/);
    expect($('.dash-next--final')).toBeNull();
  });

  test('progress page reads 100%, every quiz passed, all achievements', async () => {
    await go('#/progress');
    const t = text();
    expect(t).toMatch(/100\s*% DONE/);
    expect(t).toMatch(/28\/28 lessons/);
    expect(t).toMatch(/29 of 29 quizzes passed/);
    expect(t).toMatch(/9\s*UNLOCK/);
    expect(t).toMatch(/100\s*AVG/);
    expect(t).not.toMatch(/NOT PASSED|NOT TAKEN/);
    const ach = $$('.achievement-card');
    expect(ach.length).toBeGreaterThan(0);
    expect(ach.every((a) => a.classList.contains('unlocked'))).toBe(true);
  });

  test('failing a retake after passing keeps the pass and best score', async () => {
    await go('#/quiz/lesson-1-1');
    await takeQuiz(quizzesData.quizzes.find((q) => q.id === 'lesson-1-1'), 6);
    const p = storage.getProgress();
    expect(p.completedLessons).toContain('lesson-1-1');
    expect(p.quizScores['lesson-1-1']).toBe(100);
  });

  test('sign out, sign back in with the same PIN: progress is all still there', async () => {
    auth.logout();
    await go('#/dashboard');
    expect(w.location.hash).toMatch(/login/);
    const me = auth.getProfiles()[0];
    expect(await auth.loginWithPin(me.id, PIN)).toBeTruthy();
    expect(storage.getProgress().completedLessons).toHaveLength(28);
    const { validateProgressIntegrity } = await load('storage/progress.js');
    expect(validateProgressIntegrity(lessonsData).tampered).toBe(false);
  });

  test('every other page opens: home, all modules, library, about, unknown route', async () => {
    const pages = [
      ['#/', 'Home'],
      ...lessonsData.modules.map((m) => [`#/module/${m.id}`, 'Module']),
      ['#/library', 'Library'],
      ['#/about', 'About']
    ];
    for (const [hash, title] of pages) {
      await go(hash);
      check(`${hash} renders content`, text().trim().length > 40, text().slice(0, 80));
      check(`${hash} shows no error card`, !$('#main-content .error-card'), text().slice(0, 120));
      check(`${hash} has title "${title} — PyKnowledge"`, w.document.title === `${title} — PyKnowledge`, w.document.title);
    }
    for (const m of lessonsData.modules) {
      await go(`#/module/${m.id}`);
      for (const l of m.lessons) check(`#/module/${m.id} lists ${l.id}`, text().includes(l.title), l.title);
    }
    await go('#/no-such-page');
    check('unknown route shows Not Found', Boolean($('.not-found')) && /Not Found/.test(w.document.title));
    expect(failures).toEqual([]);
  });

  test('no uncaught page errors', () => {
    expect(pageErrors).toEqual([]);
  });
});
