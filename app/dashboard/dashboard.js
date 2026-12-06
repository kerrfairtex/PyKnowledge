/**
 * app/dashboard/dashboard.js
 * PyKnowledge — Dashboard view (route: /dashboard)
 *
 * No framework, no build step — plain DOM rendering.
 *
 * WIRING — already correct in core/engine.js:91. This file's export
 * matches that call exactly:
 *   registerRoute('/dashboard', (m, p, r) => {
 *     clearFrontPageLayout();
 *     renderDashboard(m, p, r, lessonsData);
 *     updateNavbarActiveState();
 *   });
 * No changes needed in engine.js — nothing to edit there.
 *
 * Uses the app's real storage layer instead of reimplementing it:
 *   - getProgress()                         from core/storage.js
 *   - checkPrerequisite(moduleId, lessons)  from storage/progress.js
 * Per PyKnowledge_Build_Orchestration.md: checkPrerequisite(moduleId,
 * lessonsData) → { allowed, reason?, remainingLessons? }. If the real
 * return shape differs from that (e.g. field names), only moduleState()
 * below needs adjusting — nothing else touches it directly.
 */

import { checkPrerequisite, validateProgressIntegrity } from '../../storage/progress.js';
import { escapeHtml } from '../../utils/sanitize.js';
import { getActiveUser } from '../../storage/auth.js';
import { getQuizRecord } from '../../core/storage.js';
import { startTour, tourStatus, dashboardTourSteps } from '../../ui/components/guided-tour.js';
import { initInstallPrompt } from '../../ui/components/install-prompt.js';

// ---- Prerequisite / completion state -----------------------------------

async function moduleState(module, lessonsData, progress) {
  const { done, total } = moduleCompletion(module, progress);

  if (module.prerequisite) {
    const result = await checkPrerequisite(module.id, lessonsData);
    if (!result.allowed) return 'locked';
  }
  return done === total && total > 0 ? 'done' : 'unlocked';
}

function moduleCompletion(module, progress) {
  const total = module.lessons.length;
  const done = module.lessons.filter(l => progress.completedLessons.includes(l.id)).length;
  return { done, total };
}

// ---- Flash messages (fCC-style post-redirect toast) --------------------
// Reads a flash key off the hash query, e.g. #/dashboard?flash=signin-success

const FLASH_MESSAGES = {
  'signin-success': 'Signed in — pick up where you left off.',
  'module-complete': 'Module complete. Next one just unlocked.',
  'quiz-passed': 'Quiz passed — nice work.'
};

function readFlash() {
  const hash = window.location.hash; // "#/dashboard?flash=signin-success"
  const qIndex = hash.indexOf('?');
  if (qIndex === -1) return null;
  const params = new URLSearchParams(hash.slice(qIndex + 1));
  const key = params.get('flash');
  return key && FLASH_MESSAGES[key] ? { key, text: FLASH_MESSAGES[key] } : null;
}

function clearFlashFromUrl() {
  const hash = window.location.hash;
  const qIndex = hash.indexOf('?');
  if (qIndex !== -1) {
    history.replaceState(null, '', window.location.pathname + window.location.search + hash.slice(0, qIndex));
  }
}

// ---- Icons (inline SVG, no icon font/CDN) -------------------------------

const ICONS = {
  book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V4H6.5A2.5 2.5 0 0 0 4 6.5v13Z"/><path d="M4 19.5V6.5"/></svg>',
  loop: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3"/><path d="M18 3v4h-4M6 21v-4h4"/></svg>',
  branch: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M6 3v8a4 4 0 0 0 4 4h4"/><circle cx="6" cy="18" r="2.2"/><circle cx="6" cy="6" r="2.2"/><circle cx="18" cy="15" r="2.2"/></svg>',
  func: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M9 4h1c-2 0-3 1-3 3v3H5v2h2v3c0 2-1 3-3 3h1"/><path d="M14 11l4 4m0-4-4 4"/></svg>',
  stack: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 3 3 8l9 5 9-5-9-5Z"/><path d="m3 13 9 5 9-5"/></svg>',
  flag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M5 21V4"/><path d="M5 4h13l-3 4 3 4H5"/></svg>',
  box: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M21 8 12 3 3 8v8l9 5 9-5V8Z"/><path d="m3 8 9 5 9-5M12 13v8"/></svg>',
  term: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="m7 9 3 3-3 3M13 15h4"/></svg>',
  classes: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="12" cy="7" r="3.2"/><path d="M5.5 20a6.5 6.5 0 0 1 13 0"/></svg>',
  lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m5 13 4 4 10-10"/></svg>'
};
// One icon per module, keyed by module id — no modulo wraparound, so no
// duplicates. Falls back to the book icon for unknown ids.
const MODULE_ICON_MAP = {
  'module-1': ICONS.book,
  'module-2': ICONS.branch,
  'module-3': ICONS.loop,
  'module-4': ICONS.func,
  'module-5': ICONS.stack,
  'module-6': ICONS.box,
  'module-7': ICONS.term,
  'module-8': ICONS.flag,
  'module-9': ICONS.classes
};

// ---- Curriculum facts (grounded: computed from content/lessons.json) ------
// These numbers are derived from the real content data at render time —
// never hardcoded, so they stay true as lessons are added.

const PYTHON_TRIVIA = [
  'Python is named after Monty Python\'s Flying Circus — not the snake.',
  'The Zen of Python ("import this") has 19 guiding principles written in 1999.',
  'Python runs Instagram, YouTube, Dropbox, and NASA\'s data pipeline.',
  'Lists in Python can hold mixed types: [1, "two", 3.0, True] is valid.',
  'Python\'s creator, Guido van Rossum, released version 0.9.0 in February 1991.',
  'A tuple is an immutable list — once created, it cannot be changed.',
  'f-strings (Python 3.6+) are the fastest way to format text in Python.',
  'Dictionaries power almost everything in Python — even classes use them internally.'
];

function curriculumStats(modules) {
  let exercises = 0;
  let challenges = 0;
  for (const m of modules) {
    for (const l of m.lessons) {
      for (const ex of (l.exercises || [])) {
        exercises += 1;
        if (ex.type === 'challenge') challenges += 1;
      }
    }
  }
  return { exercises, challenges };
}

// ---- Progress map: one row per module, one cell per lesson ---------------
// done = --ok fill, current = outlined glow, upcoming = dim outline.
// Upcoming is NOT a warning state, so it never wears --warn (status colors
// are reserved). Always renders every lesson cell (28 visible at 0%).

function memoryMapHtml(modules, progress) {
  const completed = new Set(progress.completedLessons);
  let currentFound = false;
  return modules.map((m) => {
    const done = m.lessons.filter((l) => completed.has(l.id)).length;
    const cells = m.lessons.map((l, i) => {
      let state = 'locked';
      if (completed.has(l.id)) {
        state = 'done';
      } else if (!currentFound) {
        state = 'current';
        currentFound = true;
      }
      const label = `${escapeHtml(l.title)} (lesson ${i + 1} of ${m.lessons.length}, ${state === 'locked' ? 'not open yet' : state})`;
      return state === 'locked'
        ? `<span class="dash-memmap-cell is-locked" title="${label}" aria-disabled="true"></span>`
        : `<a class="dash-memmap-cell is-${state}" href="#/lesson/${encodeURIComponent(l.id)}" title="${label}" aria-label="${label}"></a>`;
    }).join('');
    return `
      <div class="dash-memmap-row">
        <span class="dash-memmap-mod">M${moduleNumber(m)}</span>
        <span class="dash-memmap-cells">${cells}</span>
        <span class="dash-memmap-count">${done}/${m.lessons.length}</span>
      </div>`;
  }).join('');
}

function pickTrivia() {
  const day = Math.floor(Date.now() / 86400000);
  return PYTHON_TRIVIA[day % PYTHON_TRIVIA.length];
}

// ---- Up next: the one thing to do now ---------------------------------
// Says where the learner is (module X of N, lesson Y of Z), what the steps
// of a lesson are, and gives one big button. Nothing else competes with it.
function primaryContinueButton(modules, progress, finalQuiz = null, quizzes = []) {
  for (let mi = 0; mi < modules.length; mi++) {
    const m = modules[mi];
    const { done, total } = moduleCompletion(m, progress);
    if (done < total) {
      const kicker = done > 0 ? 'Continue module' : 'Start module';
      const li = m.lessons.findIndex(l => !progress.completedLessons.includes(l.id));
      const nextLesson = m.lessons[li];
      const lessonLabel = nextLesson ? nextLesson.title : m.title;
      return `
        <section class="dash-primary dash-next" aria-labelledby="dash-next-title">
          <p class="dash-next-kicker">Up next · ${kicker} ${mi + 1} of ${modules.length} · Lesson ${li + 1} of ${total}</p>
          <h2 id="dash-next-title" class="dash-next-title">${escapeHtml(lessonLabel)}</h2>
          <p class="dash-next-module">${escapeHtml(m.title)}</p>
          <ol class="dash-steps" aria-label="How a lesson works">
            <li><span class="dash-step-num">1</span><span><strong>Read</strong> the lesson</span></li>
            <li><span class="dash-step-num">2</span><span><strong>Practice</strong> the exercises</span></li>
            <li class="dash-step--quiz"><span class="dash-step-num">3</span><span><strong>Pass the quiz</strong> (70%) to open the next lesson</span></li>
          </ol>
          <a class="btn btn-primary btn-lg dash-next-btn" href="#/lesson/${encodeURIComponent(nextLesson.id)}">
            ${done > 0 ? 'CONTINUE' : 'START'}: ${escapeHtml(lessonLabel)}
          </a>
          ${quizPanelHtml(nextLesson, quizzes)}
        </section>`;
    }
  }
  // Every lesson passed: the course ends with the final quiz.
  const fin = finalQuiz;
  if (fin && !getQuizRecord(fin.id).passed) {
    return `
        <section class="dash-primary dash-next dash-next--final" aria-labelledby="dash-next-title">
          <p class="dash-next-kicker">Up next · Last step · Final quiz</p>
          <h2 id="dash-next-title" class="dash-next-title">${escapeHtml(fin.title.replace(/^Final Capstone:\s*/, 'Final quiz: '))}</h2>
          <p class="dash-next-module">All ${modules.length} modules done. ${fin.questions.length} questions from every module. Pass with 70% to complete the course.</p>
          <a class="btn btn-primary btn-lg dash-next-btn" href="#/quiz/${encodeURIComponent(fin.id)}">START: Final quiz</a>
        </section>`;
  }
  return `
    <div class="dash-primary">
      <span class="dash-all-done">&#10003; Course complete. Every module${fin ? ' and the final quiz' : ''} passed.</span>
    </div>`;
}

// ---- The quiz for the next lesson: the gate, so it gets its own panel ------
// Shows how many questions a try asks, the pass mark, and the learner's record
// so far, with a direct link (the quiz for the next lesson is always open).
function quizPanelHtml(lesson, quizzes) {
  const quiz = (quizzes || []).find((q) => q.id === lesson.id);
  if (!quiz) return '';
  const scored = quiz.questions.filter((q) => q.reviewPrompt !== true).length;
  const perTry = Number.isInteger(quiz.questionsPerAttempt) ? Math.min(quiz.questionsPerAttempt, scored) : scored;
  const rec = getQuizRecord(quiz.id);
  const status = rec.attemptCount > 0
    ? `Best so far ${rec.bestScore}% after ${rec.attemptCount} ${rec.attemptCount === 1 ? 'try' : 'tries'}. Each try asks new questions.`
    : 'Not taken yet. Read the lesson first, then come here.';
  return `
          <div class="dash-quiz" role="group" aria-labelledby="dash-quiz-title">
            <p class="dash-quiz-kicker">The gate to the next lesson</p>
            <p class="dash-quiz-title" id="dash-quiz-title">${escapeHtml(quiz.title.replace(/^Quiz:\s*/, 'Quiz: '))}</p>
            <p class="dash-quiz-meta">${perTry} questions · pass with 70% · ${escapeHtml(status)}</p>
            <a class="btn dash-quiz-btn" href="#/quiz/${encodeURIComponent(quiz.id)}">${rec.attemptCount > 0 ? 'Try the quiz again' : 'Take the quiz'}</a>
          </div>`;
}

// ---- Tour replay request (set by the account menu before navigating here) --
function consumeTourRequest() {
  try {
    if (sessionStorage.getItem('pk-tour-request') !== 'dashboard') return false;
    sessionStorage.removeItem('pk-tour-request');
    return true;
  } catch { return false; }
}

// ---- Greeting (time-aware, uses the signed-in user's name) ----------------

function greetUser() {
  const user = getActiveUser();
  const first = user && user.displayName ? escapeHtml(user.displayName.split(' ')[0]) : null;
  const h = new Date().getHours();
  const timeGreeting = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  return first ? `${timeGreeting}, ${first}` : 'Welcome back';
}

// ---- Render --------------------------------------------------------------

export async function renderDashboard(main, _params, _route, lessonsData, quizzesData = null) {
  // Stale-render guard: only the latest invocation may paint.
  const renderId = Symbol('dashboard-render');
  renderDashboard._latest = renderId;
  const isLatest = () => renderDashboard._latest === renderId;

  main.innerHTML = `<div class="dash page-content"><p class="dash-loading">Loading your dashboard…</p></div>`;

  if (!lessonsData || !Array.isArray(lessonsData.modules)) {
    main.innerHTML = `<div class="dash page-content"><p class="dash-error">Curriculum data isn't available yet.</p></div>`;
    return;
  }

  const { progress } = validateProgressIntegrity(lessonsData);
  const modules = lessonsData.modules;
  const totalLessons = modules.reduce((n, m) => n + m.lessons.length, 0);
  const totalDone = progress.completedLessons.length;
  const stats = curriculumStats(modules);
  const overallPct = totalLessons ? Math.round((totalDone / totalLessons) * 100) : 0;
  // The course's last step: a special assessment whose id is not a lesson id.
  const finalQuiz = ((quizzesData && quizzesData.quizzes) || [])
    .find((q) => q.lessonId && q.id !== q.lessonId) || null;

  // Resolve ALL module cards before painting once — no out-of-order flicker.
  const cardsHtml = (await Promise.all(
    modules.map((m) => moduleCardHtml(m, lessonsData, progress, MODULE_ICON_MAP[m.id] || ICONS.book))
  )).join('');

  if (!isLatest()) return; // a newer navigation superseded this render

  const flash = readFlash();

  main.innerHTML = `
    <div class="dash page-content">
      <div class="dash-bg-grid" aria-hidden="true"></div>
      ${flash ? `
        <div class="dash-toast" role="status">
          <span>${flash.text}</span>
          <button class="dash-toast-dismiss" aria-label="Dismiss">${ICONS.check}</button>
        </div>` : ''}

      <header class="dash-head">
        <p class="os-boot-line" aria-hidden="true">$ whoami</p>
        <div class="dash-head-row">
          <h1 id="dash-greeting">${greetUser()}</h1>
          <div class="dash-head-actions">
            <button type="button" class="dash-howto-btn dash-install-btn" id="dashDownloadButton" hidden>Download App</button>
            <button type="button" class="dash-howto-btn" id="dash-howto">How it works</button>
          </div>
        </div>
      </header>

      ${primaryContinueButton(modules, progress, finalQuiz, (quizzesData && quizzesData.quizzes) || [])}

      <section class="dash-overall" aria-label="Overall progress">
        <div class="dash-overall-row">
          <span>Your progress</span>
          <span class="dash-overall-count">${totalDone}/${totalLessons} lessons · ${overallPct}%</span>
        </div>
        <div class="dash-memmap" role="group"
          aria-label="Lessons by module: ${totalDone} of ${totalLessons} lessons complete">
          ${memoryMapHtml(modules, progress)}
        </div>
        <div class="dash-bar"><div class="dash-bar-fill" style="width:${overallPct}%"></div></div>
      </section>

      <h2 class="dash-section-title" id="dash-path-title">Your path</h2>
      <p class="dash-section-note">Modules open in order. Finish one to open the next.</p>
      <ol class="dash-list">${cardsHtml}</ol>

      <details class="dash-facts dash-about">
        <summary class="dash-facts-title">About this course</summary>
        <div class="dash-facts-grid">
          <div class="dash-fact">
            <strong class="dash-fact-value"><span class="dash-fact-num">${modules.length}</span><span class="dash-fact-unit">MOD</span></strong>
            <span>modules in a set path — each one unlocks the next</span>
          </div>
          <div class="dash-fact">
            <strong class="dash-fact-value"><span class="dash-fact-num">${stats.exercises}</span><span class="dash-fact-unit">EX</span></strong>
            <span>hands-on exercises, from reading code to writing your own</span>
          </div>
          <div class="dash-fact">
            <strong class="dash-fact-value"><span class="dash-fact-num">${stats.challenges}</span><span class="dash-fact-unit">CH</span></strong>
            <span>coding challenges that go beyond the basics</span>
          </div>
          <div class="dash-fact">
            <strong class="dash-fact-value"><span class="dash-fact-num">0</span><span class="dash-fact-unit">KB NET</span></strong>
            <span>needed after install — everything runs on this device</span>
          </div>
        </div>
        <p class="dash-trivia">
          <span class="dash-trivia-label">$ fortune</span> ${escapeHtml(pickTrivia())}
        </p>
      </details>

    </div>
  `;

  // Guided tour: offered once per profile, replayable from "How it works".
  const runTour = () => {
    const next = main.querySelector('.dash-next-btn');
    startTour(dashboardTourSteps({
      nextHref: next ? next.getAttribute('href') : null,
      nextLabel: totalDone > 0 ? 'Continue learning' : 'Start my first lesson',
      modules: modules.length,
      finalQuestions: finalQuiz ? finalQuiz.questions.length : 10
    }), { name: 'dashboard' });
  };
  main.querySelector('#dash-howto')?.addEventListener('click', runTour);
  initInstallPrompt('dashDownloadButton');
  if (consumeTourRequest() || (!tourStatus('dashboard') && totalDone === 0)) runTour();

  if (flash) {
    clearFlashFromUrl();
    main.querySelector('.dash-toast-dismiss')?.addEventListener('click', () => {
      main.querySelector('.dash-toast')?.remove();
    });
  }
}

function moduleNumber(module) {
  const n = String(module.id || '').split('-')[1];
  return n || '?';
}

// The prerequisite module's number (what must be finished to unlock this one).
function prereqNumber(module, lessonsData) {
  const prereq = lessonsData.modules.find((m) => m.id === module.prerequisite);
  return prereq ? moduleNumber(prereq) : '?';
}

async function moduleCardHtml(module, lessonsData, progress, icon) {
  const state = await moduleState(module, lessonsData, progress); // 'locked' | 'unlocked' | 'done'
  const { done, total } = moduleCompletion(module, progress);
  const pct = total ? Math.round((done / total) * 100) : 0;

  let action;
  if (state === 'locked') {
    const prereq = lessonsData.modules.find(m => m.id === module.prerequisite);
    action = `<p class="dash-card-locked-note">Complete all lessons in &quot;${prereq ? escapeHtml(prereq.title) : 'the previous module'}&quot; first</p>`;
  } else {
    const label = state === 'done' ? 'Review module' : (done > 0 ? 'Continue module' : 'Start module');
    action = `<a class="dash-card-btn" href="#/module/${encodeURIComponent(module.id)}">${label}</a>`;
  }

  const lockedAttr = state === 'locked' ? ' aria-disabled="true"' : '';
  const connector = state === 'locked' ? '' : '<div class="dash-card-connector" aria-hidden="true"></div>';
  return `
    <li class="dash-card dash-card--${state}"${lockedAttr}>
      ${connector}
      <div class="dash-card-icon" aria-hidden="true">${icon}</div>
      <div class="dash-card-body">
        <p class="dash-card-kicker">Module ${moduleNumber(module)} of ${lessonsData.modules.length}</p>
        <div class="dash-card-title-row">
          <h3>${escapeHtml(module.title)}</h3>
          ${state === 'locked' ? `<span class="dash-chip dash-chip--locked">${ICONS.lock} LOCKED: finish M${prereqNumber(module, lessonsData)}</span>` : ''}
          ${state === 'done' ? `<span class="dash-chip dash-chip--done">${ICONS.check} DONE</span>` : ''}
          ${state === 'unlocked' ? `<span class="dash-chip dash-chip--open">OPEN</span>` : ''}
        </div>
        <p class="dash-card-desc">${escapeHtml(module.description || '')}</p>
        <div class="dash-bar dash-bar--small"><div class="dash-bar-fill" style="width:${pct}%"></div></div>
        <div class="dash-card-count">${done}/${total} lessons</div>
        ${action}
      </div>
    </li>
  `;
}
