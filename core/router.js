/**
 * Client-side hash router for PyKnowledge SPA.
 */

import { renderNotFound } from './errors.js';
import { showSkeleton } from '../ui/components/loading.js';
import { animatePageEnter } from '../ui/components/animations.js';
import { observeScrollAnimations } from '../ui/components/scroll-animations.js';
import { isAuthenticated, hasProfiles } from '../storage/auth.js';

const routes = new Map();
let currentRoute = '/';

export function registerRoute(path, handler) {
  routes.set(path, handler);
}

export function getCurrentRoute() {
  const hash = window.location.hash.slice(1) || '/';
  return hash.startsWith('/') ? hash : `/${hash}`;
}

export function navigate(path) {
  window.location.hash = path;
}

export function getRouteParts() {
  const route = getCurrentRoute();
  const parts = route.split('/').filter(Boolean);
  const base = parts.length > 0 ? `/${parts[0]}` : '/';
  return { route, parts, base };
}

export async function handleRoute() {
  const main = document.getElementById('main-content');
  if (!main) return;

  const { route, parts, base } = getRouteParts();
  currentRoute = route;

  // Check route protection for private routes.
  // Guest mode is a first-class flow: "Continue as Guest" bypasses the gate
  // (guest progress is stored under the guest id and migrates into a profile
  // on creation). We only bounce users who have profiles but no session.
  const requiresAuth = ['/dashboard', '/module', '/lesson', '/quiz', '/progress', '/library', '/about'];
  const requiresAccess = requiresAuth.includes(base);

  if (requiresAccess && !isAuthenticated() && hasProfiles()) {
    // Profiles exist but no active session — send to the picker/PIN gate.
    window.location.hash = '#/login';
    return;
  }

  const handler = routes.get(base);
  if (!handler) {
    renderNotFound(main);
    document.title = 'Not Found — PyKnowledge';
    return;
  }

  // Exit current content
  const current = main.querySelector('.page-content');
  if (current && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    current.classList.add('view-exit');
    await new Promise(r => setTimeout(r, 200));
  }

  showSkeleton(main);

  const params = parts.slice(1);
  await handler(main, params, route);
  updatePageTitle(base, params);
  focusMainContent();

  const pageContent = main.querySelector('.page-content') || main.firstElementChild;
  if (pageContent && !pageContent.classList.contains('auth-screen')) {
    // Enter new content
    pageContent.classList.add('view-enter');
    requestAnimationFrame(() => {
      pageContent.classList.add('view-enter-active');
      pageContent.addEventListener('transitionend', () => {
        pageContent.classList.remove('view-enter', 'view-enter-active');
      }, { once: true });
    });
    
    // Stagger children
    const items = pageContent.querySelectorAll('.animate-item');
    items.forEach((item, i) => {
      item.style.transitionDelay = `${i * 60}ms`;
      requestAnimationFrame(() => item.classList.add('is-visible'));
    });
    
    // Observe scroll animations
    observeScrollAnimations(main);
  }
}

function updatePageTitle(base, _params) {
  const titles = {
    '/': 'Home',
    '/dashboard': 'Dashboard',
    '/module': 'Module',
    '/lesson': 'Lesson',
    '/quiz': 'Quiz',
    '/progress': 'Progress',
    '/library': 'Library',
    '/about': 'About',
    '/login': 'Sign In'
  };
  const section = titles[base] || 'PyKnowledge';
  document.title = `${section} — PyKnowledge`;
}


/**
 * Escape goes home ONLY when nothing else owns the key. Without these guards a
 * learner pressing Esc in the code editor or a quiz box lost their unsaved
 * work, and closing the command palette or a celebration also left the page.
 */
export function shouldEscapeGoHome(e) {
  if (e.key !== 'Escape' || e.defaultPrevented) return false;
  if (window.location.hash === '#/' || window.location.hash === '') return false;
  const t = e.target;
  if (t && (t.isContentEditable ||
      (typeof t.closest === 'function' &&
       t.closest('input, textarea, select, [contenteditable="true"], dialog, [role="dialog"], .os-palette-panel')))) {
    return false;
  }
  if (document.querySelector('.celebration-overlay.celebration-active, dialog[open]')) return false;
  // A quiz in progress holds unsaved answers: never throw them away on one key.
  if (getRouteParts().base === '/quiz') return false;
  return true;
}

export function initRouter() {
  window.addEventListener('hashchange', () => handleRoute().catch(console.error));

  document.addEventListener('keydown', (e) => {
    if (shouldEscapeGoHome(e)) navigate('/');
  });

  return handleRoute();
}

function focusMainContent() {
  const main = document.getElementById('main-content');
  if (main) {
    main.setAttribute('tabindex', '-1');
    main.focus();
  }
}

export { currentRoute };