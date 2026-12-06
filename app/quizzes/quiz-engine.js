/**
 * Quiz engine — attempt preparation, scoring, rendering, and record keeping.
 *
 * Every submitted attempt (pass or fail) is written to the student's record
 * (see recordQuizAttempt in core/storage.js) so the app can show real evidence
 * of what was taken, when, and what the result was.
 */

import { validateQuizAnswers } from '../../utils/validator.js';
import { getProgress, markLessonComplete, recordQuizAttempt, getQuizRecord } from '../../core/storage.js';
import { unlockNextModule } from '../../storage/progress.js';
import { checkAchievements } from '../../storage/achievements.js';
import { escapeHtml } from '../../utils/sanitize.js';
import { renderNotFound } from '../../core/errors.js';
import { showSuccess } from '../../ui/components/toast.js';
import { celebrateAchievement } from '../../ui/components/animations.js';

export const PASS_THRESHOLD = 70;

/**
 * "From memory..." reflection prompts carry a model answer for the student to
 * compare against. They cannot be auto-graded (the model answer is a whole
 * sentence), so they are shown as self-checks and never count toward the score.
 */
export function isSelfCheck(question) {
  return Boolean(question && question.reviewPrompt === true);
}

export function calculateScore(questions, answers) {
  const scoredIdx = [];
  (questions || []).forEach((q, i) => { if (!isSelfCheck(q)) scoredIdx.push(i); });

  if (scoredIdx.length === 0) {
    return { score: 0, correct: 0, total: 0, passed: false, details: [], results: {} };
  }

  const all = validateQuizAnswers(questions, answers);
  const results = scoredIdx.map((i) => all[i]);
  const correct = results.filter(Boolean).length;
  const total = scoredIdx.length;
  const score = Math.round((correct / total) * 100);

  const perQuestion = {};
  scoredIdx.forEach((qi, k) => {
    perQuestion[questions[qi].id] = results[k];
  });

  return {
    score,
    correct,
    total,
    passed: score >= PASS_THRESHOLD,
    results: perQuestion,
    details: scoredIdx.map((qi, k) => ({
      questionId: questions[qi].id,
      correct: results[k]
    }))
  };
}

/**
 * Has the learner given a usable answer? Self-checks are optional, so they
 * always count as answered. Used to stop a scored question being skipped.
 */
export function isAnswered(question, answer) {
  if (isSelfCheck(question)) return true;
  if (question.type === 'multiple-choice') return Number.isInteger(answer);
  if (question.type === 'true-false') return typeof answer === 'boolean';
  if (question.type === 'fill-blank') return typeof answer === 'string' && answer.trim() !== '';
  return answer !== null && answer !== undefined;
}

// ---- Answer review: what you answered, what was right, and why -------------

function answerText(q, value) {
  if (value === null || value === undefined || value === '') return '';
  if (q.type === 'multiple-choice') return String((q.options || [])[value] ?? '');
  if (q.type === 'true-false') return value ? 'True' : 'False';
  return String(value);
}

function correctText(q) {
  if (q.type === 'multiple-choice') return String((q.options || [])[Number(q.correctAnswer)] ?? '');
  if (q.type === 'true-false') return q.correctAnswer ? 'True' : 'False';
  return (Array.isArray(q.correctAnswer) ? q.correctAnswer : [q.correctAnswer])
    .map((a) => String(a).trim())
    .join(' or ');
}

/**
 * One entry per SCORED question, in the order the learner saw them. `questions`
 * must be the attempt's own list (options already shuffled), so the chosen and
 * correct option text match what was on screen. `explanation` is optional
 * authoring text on the question.
 */
export function buildAnswerReview(questions, answers, result) {
  const review = [];
  (questions || []).forEach((q, i) => {
    if (isSelfCheck(q)) return;
    review.push({
      number: i + 1,
      id: q.id,
      question: q.question,
      code: typeof q.code === 'string' ? q.code : '',
      correct: Boolean(result && result.results && result.results[q.id]),
      yourAnswer: answerText(q, answers[i]),
      correctAnswer: correctText(q),
      explanation: typeof q.explanation === 'string' ? q.explanation.trim() : ''
    });
  });
  return review;
}

/**
 * `reveal: false` (a first failed try) shows which answers were wrong but not
 * the right answers or explanations, so a retry tests learning rather than
 * memory of this screen. Right answers appear once the learner passes, or
 * after their second failed try.
 */
export function answerReviewHtml(review, { reveal = true } = {}) {
  if (!review || review.length === 0) return '';
  const missed = review.filter((r) => !r.correct).length;
  const items = review.map((r) => `
      <li class="quiz-review-item ${r.correct ? 'is-correct' : 'is-wrong'}">
        <p class="quiz-review-q"><span class="quiz-review-mark" aria-hidden="true">${r.correct ? '✓' : '✗'}</span><span class="visually-hidden">${r.correct ? 'Correct.' : 'Incorrect.'}</span> ${escapeHtml(r.question)}</p>
        ${r.code ? `<pre class="quiz-code quiz-code--small"><code>${escapeHtml(r.code)}</code></pre>` : ''}
        <p class="quiz-review-yours">You answered <span class="quiz-review-ans">${r.yourAnswer ? escapeHtml(r.yourAnswer) : 'nothing'}</span></p>
        ${r.correct || !reveal ? '' : `<p class="quiz-review-right">Right answer <strong class="quiz-review-ans">${escapeHtml(r.correctAnswer)}</strong></p>`}
        ${r.explanation && (reveal || r.correct) ? `<p class="quiz-review-why">${escapeHtml(r.explanation)}</p>` : ''}
      </li>`).join('');
  const summary = missed === 0
    ? `See your answers (all ${review.length} right)`
    : `See your answers (${missed} of ${review.length} wrong)`;
  return `
    <details class="quiz-review"${missed ? ' open' : ''}>
      <summary>${summary}</summary>
      ${!reveal && missed ? '<p class="quiz-review-hold">Right answers are hidden for now. Reread the parts listed above and try again: the next try asks different questions. If you miss again, the answers will be shown.</p>' : ''}
      <ol class="quiz-review-list">${items}</ol>
    </details>`;
}

// ---- Attempt preparation: vary what the student sees on each try ----------

function shuffled(list, rng) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Options like "Both A and B" only make sense in their original position.
const POSITIONAL_OPTION = /\b(all|none|both) of the above\b|\bboth [a-d] and [a-d]\b/i;

function withShuffledOptions(q, rng) {
  if (q.type !== 'multiple-choice' || !Array.isArray(q.options) || q.options.length < 2) return q;
  if (q.options.some((o) => POSITIONAL_OPTION.test(String(o)))) return q;
  const order = shuffled(q.options.map((_, i) => i), rng);
  return {
    ...q,
    options: order.map((i) => q.options[i]),
    correctAnswer: order.indexOf(Number(q.correctAnswer))
  };
}

/**
 * Build the question list for one attempt. Pure — pass a seeded `rng` in tests.
 *
 *  - If the quiz defines `questionsPerAttempt`, draw that many SCORED
 *    questions from its pool, preferring ones the student has not seen yet,
 *    then ones they got wrong before. `codePerAttempt` guarantees at least
 *    that many "read this code" questions (those with a `code` field) per try.
 *    At most one unscored self-check ("From memory…") is added, at the end.
 *  - Without `questionsPerAttempt`, every question in the quiz is used.
 *  - The order is shuffled, and never identical to the previous attempt's order.
 *  - Multiple-choice options are shuffled and `correctAnswer` is remapped, so
 *    the answer position can't be memorised.
 *
 * `history` is the quiz's recorded attempts (oldest first).
 */
export function prepareAttempt(quiz, history = [], rng = Math.random) {
  const bank = quiz.questions || [];

  const seen = new Map();
  const missed = new Map();
  for (const attempt of history) {
    (attempt.questionIds || []).forEach((id) => seen.set(id, (seen.get(id) || 0) + 1));
    (attempt.missed || []).forEach((id) => missed.set(id, (missed.get(id) || 0) + 1));
  }
  // Unseen first, then most-missed, then random.
  const rank = (list) => list
    .map((q) => ({ q, a: seen.get(q.id) || 0, b: -(missed.get(q.id) || 0), r: rng() }))
    .sort((x, y) => x.a - y.a || x.b - y.b || x.r - y.r)
    .map((x) => x.q);

  let chosen = bank;
  let selfCheck = null;
  if (Number.isInteger(quiz.questionsPerAttempt)) {
    const scored = bank.filter((q) => !isSelfCheck(q));
    const size = Math.min(quiz.questionsPerAttempt, scored.length);
    const ranked = rank(scored);
    const pick = ranked.slice(0, size);
    const needCode = Math.min(Number(quiz.codePerAttempt) || 0, size, scored.filter((q) => q.code).length);
    const extra = ranked.filter((q) => q.code && !pick.includes(q));
    while (pick.filter((q) => q.code).length < needCode && extra.length) {
      let drop = -1;
      for (let i = pick.length - 1; i >= 0; i -= 1) if (!pick[i].code) { drop = i; break; }
      if (drop === -1) break;
      pick.splice(drop, 1);
      pick.push(extra.shift());
    }
    chosen = pick;
    selfCheck = rank(bank.filter(isSelfCheck))[0] || null;
  }

  let ordered = shuffled(chosen, rng);
  const last = history.length ? history[history.length - 1].questionIds || [] : [];
  if (ordered.length > 1 && ordered.every((q, i) => q.id === last[i])) {
    ordered = [...ordered.slice(1), ordered[0]];
  }
  if (selfCheck) ordered.push(selfCheck);
  return ordered.map((q) => withShuffledOptions(q, rng));
}

// ---- Rendering --------------------------------------------------------------

function formatWhen(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  try {
    return d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  } catch {
    return d.toISOString().slice(0, 16).replace('T', ' ');
  }
}

/** The student's saved record for this quiz — shown before they start. */
export function recordSummaryHtml(quizId) {
  const rec = getQuizRecord(quizId);
  if (rec.attemptCount === 0 && !rec.passed) {
    return '<p class="quiz-record quiz-record--none" role="status">No attempts recorded yet.</p>';
  }

  const tries = `${rec.attemptCount} attempt${rec.attemptCount === 1 ? '' : 's'}`;
  const status = rec.passed
    ? `<strong class="quiz-record-status is-passed">Passed</strong> with a best of ${rec.bestScore}% over ${tries}.${rec.firstPassedAt ? ` First passed ${escapeHtml(formatWhen(rec.firstPassedAt))}.` : ''}`
    : `<strong class="quiz-record-status is-failed">Not passed yet.</strong> Your best is ${rec.bestScore}% over ${tries}.`;

  const rows = rec.attempts.slice(-5).reverse().map((a, i) => `
      <li class="${a.passed ? 'is-pass' : 'is-fail'}">
        <span class="quiz-record-n">#${rec.attemptCount - i}</span>
        <span class="quiz-record-when">${escapeHtml(formatWhen(a.at))}</span>
        <span class="quiz-record-score">${a.score}%</span>
        <span class="quiz-record-verdict">${a.passed ? 'Pass' : 'Fail'}</span>
      </li>`).join('');

  return `
    <div class="quiz-record" role="status">
      <p>${status}</p>
      ${rows ? `<ol class="quiz-record-list" reversed aria-label="Your latest attempts">${rows}</ol>` : ''}
    </div>`;
}

// Set by renderQuiz so the result screen can find the final quiz.
let allQuizzes = [];

export function renderQuiz(main, quizId, quizzesData, lessonsData) {
  allQuizzes = (quizzesData && quizzesData.quizzes) || [];
  const quiz = quizzesData.quizzes.find((q) => q.id === quizId);
  if (!quiz) {
    renderNotFound(main, 'Quiz');
    return;
  }

  // Direct-URL gating: a quiz should only be reachable after its preceding
  // lesson is complete, matching the sequential lock in the lesson viewer.
  const progress = getProgress();
  const gateLessonId = quiz.lessonId || quiz.id;
  let lessonModule = null;
  let lessonIndex = -1;
  for (const mod of lessonsData.modules || []) {
    const idx = mod.lessons.findIndex((l) => l.id === gateLessonId);
    if (idx > -1) { lessonModule = mod; lessonIndex = idx; break; }
  }
  // The final quiz (a special assessment, id differs from its lessonId) opens
  // only once every lesson in the course is passed.
  if (quiz.lessonId && quiz.id !== quiz.lessonId) {
    const all = (lessonsData.modules || []).flatMap((m) => m.lessons);
    const left = all.filter((l) => !progress.completedLessons.includes(l.id));
    if (left.length) {
      main.innerHTML = `
        <div class="error-card" role="alert">
          <h2>Quiz Locked</h2>
          <p>The final quiz opens after you pass every lesson. ${left.length} of ${all.length} to go.</p>
          <a href="#/lesson/${escapeHtml(left[0].id)}" class="btn btn-primary">Go to next lesson</a>
        </div>`;
      return;
    }
  }

  if (lessonModule && lessonIndex > 0) {
    const prevLesson = lessonModule.lessons[lessonIndex - 1];
    if (!progress.completedLessons.includes(prevLesson.id)) {
      main.innerHTML = `
        <div class="error-card" role="alert">
          <h2>Quiz Locked</h2>
          <p>Complete "${escapeHtml(prevLesson.title)}" first.</p>
          <a href="#/lesson/${escapeHtml(prevLesson.id)}" class="btn btn-primary">Go to Lesson</a>
        </div>`;
      return;
    }
  }

  const rec = getQuizRecord(quiz.id);
  const poolScored = quiz.questions.filter((q) => !isSelfCheck(q)).length;
  const poolSelf = quiz.questions.length - poolScored;
  const pooled = Number.isInteger(quiz.questionsPerAttempt);
  const scoredCount = pooled ? Math.min(quiz.questionsPerAttempt, poolScored) : poolScored;
  const selfCheckCount = pooled ? Math.min(1, poolSelf) : poolSelf;
  const poolNote = pooled && poolScored > scoredCount
    ? ` Each try picks ${scoredCount} of ${poolScored} questions, so a retry asks different ones.`
    : '';
  const startLabel = rec.passed ? 'Retake for practice' : rec.attemptCount > 0 ? 'Try again' : 'Start the quiz';
  const intro = rec.passed
    ? 'You have already passed. A retake is only practice: your pass stays saved.'
    : 'Take your time. If you don\'t pass, you can try again as often as you like.';

  // Show a Start splash before revealing questions
  main.innerHTML = `
    <section class="quiz-container quiz-intro" aria-labelledby="quiz-title">
      <p class="os-boot-line" aria-hidden="true">$ quiz --start ${escapeHtml(quiz.id)}</p>
      <h2 id="quiz-title">${escapeHtml(quiz.title)}</h2>
      <p class="quiz-facts">${scoredCount} questions. You need ${PASS_THRESHOLD}% to pass.${poolNote}${selfCheckCount ? ` Plus ${selfCheckCount} self-check${selfCheckCount === 1 ? '' : 's'} that ${selfCheckCount === 1 ? 'isn\'t' : 'aren\'t'} scored.` : ''}</p>
      <p class="quiz-intro-note">${intro}</p>
      ${recordSummaryHtml(quiz.id)}
      <div class="quiz-actions">
        <button type="button" id="quiz-start-btn" class="btn btn-primary btn-lg">${startLabel}</button>
        <a href="#/lesson/${escapeHtml(quiz.lessonId || quizId)}" class="btn btn-ghost">Back to the lesson</a>
      </div>
    </section>`;

  document.getElementById('quiz-start-btn').addEventListener('click', () => {
    showQuizQuestions(main, quiz, lessonsData);
  });
}

function showQuizQuestions(main, quiz, lessonsData) {
  // Fresh draw for every attempt: new order, shuffled options, unseen-first.
  const questions = prepareAttempt(quiz, getQuizRecord(quiz.id).attempts);
  const total = questions.length;
  const answers = new Array(total).fill(null);
  let current = 0;

  function segmentedProgress() {
    return questions.map((_, i) => {
      const cls = i === current ? 'is-current' : i < current ? 'is-done' : '';
      return `<span class="quiz-seg ${cls}"></span>`;
    }).join('');
  }

  function questionHtml(q, i) {
    const code = q.code ? `<pre class="quiz-code" tabindex="0" aria-label="Code for this question"><code>${escapeHtml(q.code)}</code></pre>` : '';
    if (isSelfCheck(q)) {
      return `
        <fieldset class="quiz-question quiz-selfcheck">
          <legend class="quiz-prompt">${escapeHtml(q.question)}</legend>
          <p class="quiz-hint">Not scored. Write an answer if you like; you'll see a model answer at the end.</p>
          <textarea name="q${i}" class="quiz-input" rows="4" aria-label="Your answer (optional)" autocomplete="off"></textarea>
        </fieldset>`;
    }
    if (q.type === 'multiple-choice') {
      const options = q.options.map((opt, j) => `
        <label class="quiz-option"><input type="radio" name="q${i}" value="${j}" required>${escapeHtml(opt)}</label>`).join('');
      return `<fieldset class="quiz-question quiz-q-choice"><legend class="quiz-prompt">${escapeHtml(q.question)}</legend>${code}<div class="quiz-options">${options}</div></fieldset>`;
    }
    if (q.type === 'true-false') {
      return `
        <fieldset class="quiz-question quiz-q-tf">
          <legend class="quiz-prompt">${escapeHtml(q.question)}</legend>
          ${code}
          <div class="quiz-options">
            <label class="quiz-option"><input type="radio" name="q${i}" value="true" required>True</label>
            <label class="quiz-option"><input type="radio" name="q${i}" value="false" required>False</label>
          </div>
        </fieldset>`;
    }
    if (q.type === 'fill-blank') {
      return `
        <fieldset class="quiz-question quiz-q-blank">
          <legend class="quiz-prompt">${escapeHtml(q.question)}</legend>
          ${code}
          <div class="quiz-repl">
            <span class="quiz-repl-prompt" aria-hidden="true">&gt;&gt;&gt;</span>
            <input type="text" name="q${i}" class="quiz-input" required aria-label="Your answer" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="next">
          </div>
        </fieldset>`;
    }
    return '';
  }

  function recordAnswer(i) {
    const q = questions[i];
    if (isSelfCheck(q) || q.type === 'fill-blank') {
      const input = document.querySelector(`[name="q${i}"]`);
      answers[i] = input ? input.value : '';
    } else if (q.type === 'multiple-choice') {
      const sel = document.querySelector(`input[name="q${i}"]:checked`);
      answers[i] = sel ? parseInt(sel.value, 10) : null;
    } else if (q.type === 'true-false') {
      const sel = document.querySelector(`input[name="q${i}"]:checked`);
      answers[i] = sel ? sel.value === 'true' : null;
    }
  }

  function restoreAnswer(i) {
    const q = questions[i];
    const a = answers[i];
    if (a === null || a === undefined) return;
    if (isSelfCheck(q) || q.type === 'fill-blank') {
      const input = document.querySelector(`[name="q${i}"]`);
      if (input) input.value = a;
    } else if (q.type === 'multiple-choice') {
      const sel = document.querySelector(`input[name="q${i}"][value="${a}"]`);
      if (sel) sel.checked = true;
    } else if (q.type === 'true-false') {
      const sel = document.querySelector(`input[name="q${i}"][value="${a ? 'true' : 'false'}"]`);
      if (sel) sel.checked = true;
    }
  }

  function renderCurrent() {
    const q = questions[current];
    const isLast = current === total - 1;
    main.innerHTML = `
      <section class="quiz-container quiz-run" aria-labelledby="quiz-title">
        <header class="quiz-run-head">
          <h2 id="quiz-title" class="quiz-run-title">${escapeHtml(quiz.title)}</h2>
          <p class="quiz-count">Question ${current + 1} of ${total}</p>
        </header>
        <div class="quiz-progress" role="progressbar" aria-valuemin="1" aria-valuemax="${total}"
          aria-valuenow="${current + 1}" aria-label="Question ${current + 1} of ${total}">
          ${segmentedProgress()}
        </div>
        <form id="quiz-form" novalidate>
          ${questionHtml(q, current)}
          <p id="quiz-unanswered" class="quiz-unanswered" role="alert" hidden>Pick or type an answer first.</p>
          <div class="quiz-nav">
            ${current > 0 ? '<button type="button" id="quiz-prev" class="btn btn-ghost">Back</button>' : ''}
            <button type="submit" id="quiz-next" class="btn btn-primary">${isLast ? 'Submit answers' : 'Next'}</button>
          </div>
        </form>
        <div id="quiz-results" hidden></div>
      </section>`;

    restoreAnswer(current);
    const form = document.getElementById('quiz-form');
    form.addEventListener('input', () => {
      const msg = document.getElementById('quiz-unanswered');
      if (msg) msg.hidden = true;
    });

    const prevBtn = document.getElementById('quiz-prev');
    if (prevBtn) {
      prevBtn.addEventListener('click', () => {
        recordAnswer(current);
        current -= 1;
        renderCurrent();
      });
    }

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      recordAnswer(current);
      // The form is novalidate, so enforce "answer required" here: a skipped
      // scored question must not move on (or be submitted).
      if (!isAnswered(questions[current], answers[current])) {
        const msg = document.getElementById('quiz-unanswered');
        if (msg) msg.hidden = false;
        return;
      }
      if (current < total - 1) {
        current += 1;
        renderCurrent();
      } else {
        handleQuizSubmit(main, quiz, lessonsData, questions, answers);
      }
    });
  }

  renderCurrent();
}

function selfCheckReviewHtml(questions, answers) {
  const items = questions
    .map((q, i) => ({ q, a: answers[i] }))
    .filter(({ q }) => isSelfCheck(q))
    .map(({ q, a }) => {
      const model = Array.isArray(q.correctAnswer) ? q.correctAnswer.join(' / ') : String(q.correctAnswer);
      return `
        <li>
          <p class="quiz-review-q">${escapeHtml(q.question)}</p>
          <p class="quiz-review-yours">You wrote <span class="quiz-review-ans">${a ? escapeHtml(a) : 'nothing'}</span></p>
          <p class="quiz-review-right">Model answer <span class="quiz-review-ans">${escapeHtml(model)}</span></p>
        </li>`;
    }).join('');
  return items ? `<div class="quiz-selfcheck-review"><h4>Self-checks, not scored</h4><ul>${items}</ul></div>` : '';
}

function handleQuizSubmit(main, quiz, lessonsData, questions, answers) {
  const result = calculateScore(questions, answers);
  const resultsEl = document.getElementById('quiz-results');
  const form = document.getElementById('quiz-form');

  form.hidden = true;
  resultsEl.hidden = false;

  // Save the attempt FIRST — pass or fail — so there is always a record.
  const saved = recordQuizAttempt(quiz.id, {
    score: result.score,
    correct: result.correct,
    total: result.total,
    passed: result.passed,
    questionIds: questions.map((q) => q.id),
    missed: result.details.filter((d) => !d.correct).map((d) => d.questionId)
  });
  const savedLine = `<p class="quiz-saved">Saved to your record as attempt ${saved.number}, ${escapeHtml(formatWhen(saved.at))}.</p>`;
  const scoreHtml = `
        <p class="quiz-score" aria-hidden="true"><span class="quiz-score-prompt">&gt;&gt;&gt; score</span><span class="quiz-score-value">${result.score}</span></p>`;
  const selfChecks = selfCheckReviewHtml(questions, answers);
  // Show every scored question with the learner's answer. The right answer and
  // explanation are held back after a first failed try (see answerReviewHtml).
  const failsSoFar = getQuizRecord(quiz.id).attempts.filter((a) => !a.passed).length;
  const reveal = result.passed || failsSoFar >= 2 || getQuizRecord(quiz.id).passed;
  const reviewHtml = answerReviewHtml(buildAnswerReview(questions, answers, result), { reveal });

  const focusHeading = () => {
    const h = resultsEl.querySelector('h3');
    if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: false }); }
  };

  if (result.passed) {
    // Complete the quiz's associated lesson, not quiz.id: quiz.id may differ from
    // quiz.lessonId (e.g. capstone-final -> lesson-9-3), and a quiz id must never
    // be stored as a lesson id. The score itself is saved under quiz.id by
    // recordQuizAttempt above, so no score is passed here.
    const lessonId = quiz.lessonId || quiz.id;
    markLessonComplete(lessonId);
    unlockNextModule(lessonId, lessonsData);
    const newAchievements = checkAchievements(lessonsData);

    if (newAchievements.length > 0) {
      newAchievements.forEach((a) => {
        showSuccess(`Achievement unlocked: ${a.title}`);
        celebrateAchievement(a.title);
      });
    }

    const achievementHtml = newAchievements.length > 0
      ? `<div class="achievements">${newAchievements.map((a) => `<p class="achievement">🏆 ${escapeHtml(a.title)}: ${escapeHtml(a.description)}</p>`).join('')}</div>`
      : '';

    // Capstone: quiz ID differs from its associated lesson ID => course-level
    // completion, not a module unlock.
    const isCapstone = quiz.id !== lessonId;

    // Determine the true next lesson: the next lesson in this module, or the
    // first lesson of the next module, or the dashboard if this was the last.
    let continueHref = '#/dashboard';
    if (!isCapstone) {
      let currentModule = null;
      let lessonIndex = -1;
      for (const mod of lessonsData.modules || []) {
        const idx = mod.lessons.findIndex((l) => l.id === lessonId);
        if (idx > -1) { currentModule = mod; lessonIndex = idx; break; }
      }
      if (currentModule && lessonIndex > -1) {
        const nextLesson = currentModule.lessons[lessonIndex + 1];
        if (nextLesson) {
          continueHref = `#/lesson/${escapeHtml(nextLesson.id)}`;
        } else {
          const modNum = parseInt(String(currentModule.id).split('-')[1], 10) || 0;
          const nextMod = lessonsData.modules.find((m) => m.id === `module-${modNum + 1}`);
          if (nextMod && nextMod.lessons.length > 0) {
            continueHref = `#/lesson/${escapeHtml(nextMod.lessons[0].id)}`;
          } else {
            // Last lesson of the course: the final quiz is the next step.
            const finalQ = allQuizzes.find((q) => q.lessonId && q.id !== q.lessonId);
            if (finalQ) continueHref = `#/quiz/${escapeHtml(finalQ.id)}`;
          }
        }
      }
    }

    let unlockLine;
    if (isCapstone) {
      unlockLine = '<p class="quiz-unlock">Course complete. You have passed every module.</p>';
    } else {
      const moduleId = findModuleForLesson(lessonId, lessonsData);
      const moduleNum = parseInt(String(moduleId).split('-')[1], 10) || 0;
      const nextModuleNum = moduleNum + 1;
      const hasNext = lessonsData.modules.some((m) => m.id === `module-${nextModuleNum}`);
      const lessonIsLastInModule = (lessonsData.modules.find((m) => m.id === moduleId) || { lessons: [] })
        .lessons.slice(-1)[0]?.id === lessonId;
      unlockLine = !lessonIsLastInModule
        ? ''
        : hasNext
          ? `<p class="quiz-unlock">Module ${nextModuleNum} is now open.</p>`
          : '<p class="quiz-unlock">All modules passed. The final quiz is now open: pass it to complete the course.</p>';
    }

    resultsEl.innerHTML = `
      <div class="quiz-result passed" role="status">
        ${scoreHtml}
        <h3>Passed with ${result.score}%</h3>
        <p>${result.correct} of ${result.total} right. You needed ${PASS_THRESHOLD}%.</p>
        ${unlockLine}
        ${achievementHtml}
        <div class="quiz-actions">
          <a href="${continueHref}" class="btn btn-primary btn-lg">Continue</a>
          <a href="#/progress" class="btn btn-ghost">View my record</a>
        </div>
        ${reviewHtml}
        ${selfChecks}
        ${savedLine}
      </div>`;
    focusHeading();
  } else {
    const concepts = [...new Set(result.details
      .filter((d) => !d.correct)
      .map((d) => questions.find((x) => x.id === d.questionId))
      .filter((q) => q && q.concept)
      .map((q) => q.concept))];
    const weakSpots = concepts.map((c) => `<li>${escapeHtml(c)}</li>`).join('');

    resultsEl.innerHTML = `
      <div class="quiz-result failed" role="alert">
        ${scoreHtml}
        <h3>Not passed yet: ${result.score}%</h3>
        <p>${result.correct} of ${result.total} right. You need ${PASS_THRESHOLD}%. Try again as often as you like; each try mixes up the questions.</p>
        ${weakSpots ? `<div class="quiz-weak"><p>Go over these again:</p><ul class="quiz-weak-list">${weakSpots}</ul></div>` : ''}
        <div class="quiz-actions">
          <button type="button" id="quiz-retry" class="btn btn-primary btn-lg">Try again</button>
          <a href="#/lesson/${escapeHtml(quiz.lessonId || quiz.id)}" class="btn btn-ghost">Reread the lesson</a>
        </div>
        ${reviewHtml}
        ${selfChecks}
        ${savedLine}
      </div>`;

    focusHeading();
    document.getElementById('quiz-retry').addEventListener('click', () => {
      showQuizQuestions(main, quiz, lessonsData);
    });
  }
}

function findModuleForLesson(lessonId, lessonsData) {
  for (const mod of lessonsData.modules) {
    if (mod.lessons.some((l) => l.id === lessonId)) return mod.id;
  }
  return '';
}
