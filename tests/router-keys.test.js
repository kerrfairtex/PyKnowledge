// Esc must never throw away a learner's unsaved work, and every page gets a
// real tab title. Runs under testEnvironment: 'node' with a manual jsdom.
import { JSDOM } from 'jsdom';

const dom = new JSDOM(`<!doctype html><body>
  <main id="main-content"></main>
  <textarea id="code"></textarea>
  <input id="answer" type="text">
  <div class="os-palette-panel"><input class="os-palette-input"></div>
  <button id="plain">btn</button>
</body>`, { url: 'http://localhost/#/lesson/lesson-1-1' });
const w = dom.window;
for (const k of ['window', 'document', 'location', 'HTMLElement', 'Element', 'Node']) {
  Object.defineProperty(globalThis, k, { value: w[k], configurable: true, writable: true });
}
w.matchMedia = globalThis.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
globalThis.requestAnimationFrame = w.requestAnimationFrame = (cb) => setTimeout(cb, 0);
globalThis.IntersectionObserver = w.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };

const { shouldEscapeGoHome } = await import('../core/router.js');
const esc = (target, init = {}) => {
  const e = new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, ...init });
  Object.defineProperty(e, 'target', { value: target });
  return e;
};
const $ = (s) => w.document.querySelector(s);

describe('Escape key', () => {
  beforeEach(() => { w.location.hash = '#/lesson/lesson-1-1'; });

  test('goes home from a plain spot on a lesson page', () => {
    expect(shouldEscapeGoHome(esc($('#plain')))).toBe(true);
  });
  test('does nothing while typing in the code editor', () => {
    expect(shouldEscapeGoHome(esc($('#code')))).toBe(false);
  });
  test('does nothing in a text answer box', () => {
    expect(shouldEscapeGoHome(esc($('#answer')))).toBe(false);
  });
  test('only closes the command palette, does not leave the page', () => {
    expect(shouldEscapeGoHome(esc($('.os-palette-input')))).toBe(false);
  });
  test('does nothing when another handler already used the key', () => {
    const e = esc($('#plain'));
    e.preventDefault();
    expect(shouldEscapeGoHome(e)).toBe(false);
  });
  test('never abandons a quiz in progress', () => {
    w.location.hash = '#/quiz/lesson-1-1';
    expect(shouldEscapeGoHome(esc($('#plain')))).toBe(false);
  });
  test('ignores other keys', () => {
    expect(shouldEscapeGoHome(esc($('#plain'), { key: 'Enter' }))).toBe(false);
  });
});

describe('page titles', () => {
  test.each([['library', 'Library'], ['about', 'About']])('#/%s has its own title', async (route, title) => {
    const { registerRoute, handleRoute } = await import('../core/router.js');
    registerRoute(`/${route}`, (m) => { m.innerHTML = '<div class="page-content"></div>'; });
    w.location.hash = `#/${route}`;
    await handleRoute();
    expect(w.document.title).toBe(`${title} — PyKnowledge`);
  });
});
