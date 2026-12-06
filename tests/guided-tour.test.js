import { JSDOM } from 'jsdom';

const dom = new JSDOM(`<!DOCTYPE html><body>
  <button id="before">before</button>
  <main id="main-content">
    <section class="a" style="height:10px">A</section>
    <section class="b">B</section>
  </main></body>`, { url: 'http://localhost/#/dashboard' });
const w = dom.window;
globalThis.window = w;
globalThis.document = w.document;
globalThis.localStorage = w.localStorage;
globalThis.sessionStorage = w.sessionStorage;
globalThis.HTMLElement = w.HTMLElement;
w.Element.prototype.scrollIntoView = () => {};
// jsdom has no layout: report a box for everything except .hidden-target.
w.Element.prototype.getClientRects = function () {
  return this.classList.contains('hidden-target') ? [] : [{}];
};

const tour = await import('../ui/components/guided-tour.js');
const $ = (s) => w.document.querySelector(s);
const press = (key, opts = {}) => w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key, bubbles: true, ...opts }));
const steps = () => [
  { intro: true, title: 'Hi <b>', body: 'Intro', next: 'Show me' },
  { target: '.a', title: 'Step A', body: 'Body A' },
  { target: '.b', title: 'Step B', body: 'Body B', action: { label: 'Go', href: '#/lesson/x' } }
];

afterEach(() => { tour.endTour(null); localStorage.clear(); });

test('opens a labelled modal dialog, escapes text, makes the page inert', () => {
  $('#before').focus();
  tour.startTour(steps(), { name: 't1' });
  const card = $('.tour-card');
  expect(card.getAttribute('role')).toBe('dialog');
  expect(card.getAttribute('aria-modal')).toBe('true');
  expect($('#tour-title').innerHTML).toBe('Hi &lt;b&gt;');
  expect($('#main-content').hasAttribute('inert')).toBe(true);
  expect($('.tour-root').classList.contains('is-centered')).toBe(true);
  expect(w.document.activeElement.textContent).toBe('Show me');
});

test('next / back move through steps with a counter that skips the intro', () => {
  tour.startTour(steps(), { name: 't2' });
  $('[data-tour="next"]').click();
  expect($('#tour-title').textContent).toBe('Step A');
  expect($('.tour-count').textContent).toBe('Step 1 of 2');
  expect($('[data-tour="back"]')).toBeNull(); // no going back to the intro
  $('[data-tour="next"]').click();
  expect($('#tour-title').textContent).toBe('Step B');
  expect($('[data-tour="back"]')).toBeTruthy();
  expect($('[data-tour="action"]').getAttribute('href')).toBe('#/lesson/x');
  $('[data-tour="back"]').click();
  expect($('#tour-title').textContent).toBe('Step A');
});

test('finishing marks done, removes inert and restores focus', () => {
  $('#before').focus();
  tour.startTour(steps(), { name: 't3' });
  $('[data-tour="next"]').click();
  $('[data-tour="next"]').click();
  $('[data-tour="next"]').click(); // "Got it" on the last step
  expect($('.tour-root')).toBeNull();
  expect($('#main-content').hasAttribute('inert')).toBe(false);
  expect(tour.tourStatus('t3')).toBe('done');
  expect(w.document.activeElement.id).toBe('before');
});

test('Escape skips and is remembered', () => {
  tour.startTour(steps(), { name: 't4' });
  press('Escape');
  expect($('.tour-root')).toBeNull();
  expect(tour.tourStatus('t4')).toBe('skipped');
});

test('leaving the page closes the tour', () => {
  tour.startTour(steps(), { name: 't5' });
  w.dispatchEvent(new w.HashChangeEvent('hashchange'));
  expect(tour.isTourOpen()).toBe(false);
});

test('steps whose target is missing or hidden are skipped', () => {
  $('.a').classList.add('hidden-target');
  tour.startTour([
    { target: '.a', title: 'Hidden', body: '' },
    { target: '.nope', title: 'Missing', body: '' },
    { target: '.b', title: 'Shown', body: '' }
  ], { name: 't6' });
  expect($('#tour-title').textContent).toBe('Shown');
  $('.a').classList.remove('hidden-target');
});

test('dashboard tour explains the quiz gate and how the course ends', () => {
  const s = tour.dashboardTourSteps({ nextHref: '#/lesson/lesson-1-1', modules: 9, finalQuestions: 10 });
  const text = s.map((x) => `${x.title} ${x.body}`).join(' ');
  expect(s.filter((x) => !x.intro)).toHaveLength(5);
  expect(text).toMatch(/quiz is the only way forward/);
  expect(text).toMatch(/70%/);
  expect(text).toMatch(/final quiz opens: 10 questions/);
  expect(s[s.length - 1].action.href).toBe('#/lesson/lesson-1-1');
});
