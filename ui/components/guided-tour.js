/**
 * ui/components/guided-tour.js
 * PyKnowledge — guided tour (spotlight + step card). No dependencies, works
 * offline.
 *
 * Design (from onboarding research):
 *  - short (≤5 steps), always skippable, "Step 2 of 5" counter
 *  - offered once per profile, and replayable from "How it works"
 *  - each step points at the real UI it explains (spotlight), not a slideshow
 *  - accessible: role="dialog" + aria-modal, focus moves into the card and is
 *    trapped there, Esc skips, focus returns where it was, the page behind is
 *    made inert, smooth scrolling is dropped under prefers-reduced-motion
 *
 * Step shape:
 *   { target?: CSS selector (omit for a centred card),
 *     title, body,                      // plain text, escaped here
 *     next?: label for the primary button,
 *     action?: { label, href }          // final-step link that ends the tour
 *     block?: 'start' | 'center'        // scroll position for tall targets }
 */

import { getActiveUser } from '../../storage/auth.js';
import { escapeHtml } from '../../utils/sanitize.js';

const STORE_KEY = 'pk-tour-v1';

// ---- Seen / skipped state, per profile ------------------------------------

function readStore() {
  try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch { return {}; }
}

function userScope() {
  try {
    const u = getActiveUser();
    return (u && u.id) || 'guest';
  } catch { return 'guest'; }
}

export function tourStatus(name) {
  return readStore()[`${userScope()}:${name}`] || null;
}

export function markTour(name, status = 'done') {
  const s = readStore();
  s[`${userScope()}:${name}`] = status;
  try { localStorage.setItem(STORE_KEY, JSON.stringify(s)); } catch { /* storage full or blocked */ }
}

// ---- Engine ----------------------------------------------------------------

let active = null;

const reducedMotion = () =>
  typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const raf = (fn) => (typeof window.requestAnimationFrame === 'function' ? window.requestAnimationFrame(fn) : setTimeout(fn, 16));

export function isTourOpen() { return !!active; }

export function endTour(status = 'skipped') {
  if (!active) return;
  const t = active;
  active = null;
  document.removeEventListener('keydown', t.onKey, true);
  window.removeEventListener('resize', t.onReflow);
  window.removeEventListener('scroll', t.onReflow, true);
  window.removeEventListener('hashchange', t.onHash);
  t.inerted.forEach((el) => el.removeAttribute('inert'));
  t.root.remove();
  document.documentElement.classList.remove('tour-open');
  if (t.name && status) markTour(t.name, status);
  if (t.prevFocus && document.contains(t.prevFocus) && typeof t.prevFocus.focus === 'function') {
    t.prevFocus.focus({ preventScroll: true });
  }
  if (typeof t.onEnd === 'function') t.onEnd(status);
}

export function startTour(steps, { name = null, onEnd = null } = {}) {
  endTour(null);
  const list = (steps || []).filter(Boolean);
  if (!list.length) return;

  const root = document.createElement('div');
  root.className = 'tour-root';
  root.innerHTML = `
    <div class="tour-blocker"></div>
    <div class="tour-spot" aria-hidden="true"></div>
    <section class="tour-card" role="dialog" aria-modal="true"
      aria-labelledby="tour-title" aria-describedby="tour-body" tabindex="-1"></section>`;
  document.body.appendChild(root);
  document.documentElement.classList.add('tour-open');

  // Everything else on the page is inert while the tour is open.
  const inerted = [...document.body.children].filter((el) => el !== root && !el.hasAttribute('inert'));
  inerted.forEach((el) => el.setAttribute('inert', ''));

  const t = {
    root, list, name, onEnd, inerted, index: 0, target: null,
    prevFocus: document.activeElement,
    card: root.querySelector('.tour-card'),
    spot: root.querySelector('.tour-spot'),
    onKey: null, onReflow: null, onHash: null
  };
  active = t;

  t.onKey = (e) => {
    if (active !== t) return;
    if (e.key === 'Escape') { e.preventDefault(); endTour('skipped'); return; }
    if (e.key === 'Tab') {
      const f = [...t.card.querySelectorAll('button, a[href]')];
      if (!f.length) return;
      const first = f[0];
      const last = f[f.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === t.card)) {
        e.preventDefault(); last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault(); first.focus();
      }
    }
  };
  let pending = false;
  t.onReflow = () => {
    if (pending) return;
    pending = true;
    raf(() => { pending = false; if (active === t) place(t); });
  };
  // Leaving the page (e.g. a final-step link) closes the tour.
  t.onHash = () => endTour(t.finishing ? 'done' : 'skipped');

  document.addEventListener('keydown', t.onKey, true);
  window.addEventListener('resize', t.onReflow);
  window.addEventListener('scroll', t.onReflow, true);
  window.addEventListener('hashchange', t.onHash);

  t.card.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-tour]');
    if (!btn) return;
    const what = btn.getAttribute('data-tour');
    if (what === 'skip') endTour('skipped');
    else if (what === 'back') show(t, t.index - 1);
    else if (what === 'next') {
      if (t.index >= t.list.length - 1) endTour('done');
      else show(t, t.index + 1);
    } else if (what === 'action') {
      t.finishing = true; // the link navigates; onHash ends the tour as done
    }
  });

  show(t, 0);
}

function show(t, i) {
  // Skip steps whose target isn't on the page (e.g. no exercises section).
  let idx = Math.max(0, Math.min(i, t.list.length - 1));
  const dir = i < t.index ? -1 : 1;
  const visible = (sel) => {
    const el = document.querySelector(sel);
    return !!el && el.getClientRects().length > 0;
  };
  while (t.list[idx] && t.list[idx].target && !visible(t.list[idx].target)) {
    idx += dir;
    if (idx < 0 || idx >= t.list.length) { endTour('done'); return; }
  }
  t.index = idx;
  const step = t.list[idx];
  const counted = t.list.filter((s) => !s.intro);
  const pos = counted.indexOf(step);
  const isLast = idx === t.list.length - 1;
  const hasBack = idx > 0 && !t.list[idx - 1].intro;

  t.card.innerHTML = `
    ${pos > -1 && counted.length > 1 ? `<p class="tour-count">Step ${pos + 1} of ${counted.length}</p>` : ''}
    <h2 class="tour-title" id="tour-title">${escapeHtml(step.title)}</h2>
    <p class="tour-body" id="tour-body">${escapeHtml(step.body)}</p>
    ${counted.length > 1 && pos > -1 ? `<div class="tour-dots" aria-hidden="true">${counted.map((_, k) => `<span class="${k === pos ? 'is-on' : ''}"></span>`).join('')}</div>` : ''}
    <div class="tour-actions">
      ${isLast ? '' : `<button type="button" class="tour-btn tour-btn--text" data-tour="skip">${step.intro ? 'Skip' : 'Skip tour'}</button>`}
      <span class="tour-actions-end">
        ${hasBack ? '<button type="button" class="tour-btn tour-btn--ghost" data-tour="back">Back</button>' : ''}
        ${step.action
          ? `<button type="button" class="tour-btn tour-btn--ghost" data-tour="next">Got it</button>
             <a class="tour-btn tour-btn--primary" data-tour="action" href="${escapeHtml(step.action.href)}">${escapeHtml(step.action.label)}</a>`
          : `<button type="button" class="tour-btn tour-btn--primary" data-tour="next">${escapeHtml(step.next || (isLast ? 'Got it' : 'Next'))}</button>`}
      </span>
    </div>`;

  t.target = step.target ? document.querySelector(step.target) : null;
  t.root.classList.toggle('is-centered', !t.target);

  const focusCard = () => {
    if (active !== t) return;
    place(t);
    const primary = t.card.querySelector('.tour-btn--primary');
    (primary || t.card).focus({ preventScroll: true });
  };

  if (t.target && typeof t.target.scrollIntoView === 'function') {
    const smooth = !reducedMotion();
    t.target.scrollIntoView({ block: step.block || 'center', behavior: smooth ? 'smooth' : 'auto' });
    place(t);
    setTimeout(focusCard, smooth ? 380 : 0);
  } else {
    focusCard();
  }
}

// Spotlight the target and put the card above or below it, whichever has
// more room; on a tiny screen the card sits at the bottom over the page.
function place(t) {
  const vw = window.innerWidth || document.documentElement.clientWidth || 360;
  const vh = window.innerHeight || document.documentElement.clientHeight || 640;
  const cardW = Math.min(420, vw - 24);
  t.card.style.width = `${cardW}px`;
  t.card.style.left = `${Math.round((vw - cardW) / 2)}px`;

  if (!t.target) {
    t.card.style.top = '';
    return;
  }
  const r = t.target.getBoundingClientRect();
  const pad = 6;
  const top = Math.max(4, r.top - pad);
  const bottom = Math.min(vh - 4, r.bottom + pad);
  const left = Math.max(4, r.left - pad);
  const right = Math.min(vw - 4, r.right + pad);
  Object.assign(t.spot.style, {
    top: `${top}px`, left: `${left}px`,
    width: `${Math.max(0, right - left)}px`, height: `${Math.max(0, bottom - top)}px`
  });

  const cardH = t.card.offsetHeight || 200;
  const gap = 12;
  const below = vh - bottom;
  const above = top;
  let y;
  if (below >= cardH + gap + 8) y = bottom + gap;
  else if (above >= cardH + gap + 8) y = top - gap - cardH;
  else y = vh - cardH - 12; // no room either side: dock at the bottom
  t.card.style.top = `${Math.round(Math.max(8, y))}px`;
}

// ---- The tours ---------------------------------------------------------------

/**
 * First-run tour of the dashboard: where to start, the three steps of every
 * lesson (the quiz is the only way forward), progress, the path, and how the
 * course ends.
 * @param {{ nextHref?: string, nextLabel?: string, modules?: number, finalQuestions?: number }} opts
 */
export function dashboardTourSteps({ nextHref = null, nextLabel = 'Start learning', modules = 9, finalQuestions = 10 } = {}) {
  return [
    {
      intro: true,
      title: 'Welcome to PyKnowledge',
      body: 'Here is how the course works, start to finish. 5 quick steps, about 30 seconds.',
      next: 'Show me'
    },
    {
      target: '.dash-next',
      title: 'Start here',
      body: 'This card always shows your next lesson. Tap its big button to open it.'
    },
    {
      target: '.dash-steps',
      title: 'Every lesson has 3 steps',
      body: 'Read the lesson, try the exercises, then take the quiz at the end. The quiz is the only way forward: score 70% or more to open the next lesson. A "Take the quiz" bar stays at the bottom of every lesson, so you never have to hunt for it.'
    },
    {
      target: '.dash-overall',
      title: 'Your progress',
      body: 'One row per module, one box per lesson. A box turns green when you pass its quiz. Tap a green box to review that lesson.'
    },
    {
      target: '.dash-list',
      block: 'start',
      title: 'Your path',
      body: `${modules} modules, in order. Passing every lesson in a module opens the next one. You can go back and review anything you finished.`
    },
    {
      target: '.dash-head',
      block: 'start',
      title: 'How it ends',
      body: `After the last lesson of Module ${modules}, one final quiz opens: ${finalQuestions} questions from every module. Pass it and you complete the course. Want this tour again? Tap "How it works" here.`,
      action: nextHref ? { label: nextLabel, href: nextHref } : null
    }
  ];
}

/** One-time hint on the first lesson a learner opens: where the quiz is. */
export function lessonHintSteps() {
  return [
    {
      target: '.lesson-steps',
      title: 'Read, practice, then quiz',
      body: 'Tap a step to jump to it. Read first, then try the exercises.'
    },
    {
      target: '.lesson-dock:not(.is-hidden)',
      title: 'The quiz is always here',
      body: 'When you are ready, tap "Take the quiz". Score 70% or more to open the next lesson.'
    }
  ];
}
