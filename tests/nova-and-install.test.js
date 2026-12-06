/**
 * @jest-environment jsdom
 */
import { readFileSync } from 'fs';
import { jest } from '@jest/globals';

// nova-knowledge.js is a plain script that sets globalThis.NovaKnowledge.
new Function(readFileSync('ui/components/nova-knowledge.js', 'utf8'))();
const Nova = globalThis.NovaKnowledge;
const lessons = JSON.parse(readFileSync('content/lessons.json', 'utf8'));
const quizzes = JSON.parse(readFileSync('content/quizzes.json', 'utf8'));
const mods = lessons.modules || lessons;
const id = (q) => Nova.lookup(q)?.id ?? null;

describe('Nova knows the project', () => {
  test.each([
    ['Who made this app?', 'creator'],
    ['who created pyknowledge', 'creator'],
    ['Who is the developer?', 'creator'],
    ['who made you?', 'nova-creator'],
    ['Who created Nova?', 'nova-creator'],
    ['who built you', 'nova-creator'],
    ['What is PyKnowledge?', 'about'],
    ['Is it free?', 'cost'],
    ['what modules are there', 'modules'],
    ['how do quizzes work', 'quiz'],
    ['I failed the quiz, can I retry?', 'quiz'],
    ['how does the course end', 'ending'],
    ['is there a certificate', 'ending'],
    ['does it work offline without internet', 'offline'],
    ['how do I install it on my phone', 'install'],
    ['where is my progress saved', 'progress'],
    ['I forgot my PIN', 'account'],
    ['are you a real AI?', 'nova'],
    ['what exercises are there', 'exercises'],
    ['the next lesson is locked', 'locked']
  ])('%s -> %s', (q, want) => {
    expect(id(q)).toBe(want);
  });

  test('Nova names its own creator; PyKnowledge credits the team', () => {
    expect(Nova.lookup('who created nova?').answer).toBe('Nova was created by Kerr Fairtex.');
    const app = Nova.lookup('who made this app?').answer;
    expect(app).toContain('Yusrie Arsad');
    expect(app).not.toContain('Kerr');
  });

  test('Kerr Fairtex appears in no answer except Nova\'s creator', () => {
    for (const t of Nova.TOPICS) if (t.id !== 'nova-creator') expect(t.answer).not.toContain('Kerr');
    expect(Nova.HELP).not.toContain('Kerr');
  });

  test('no page shows the name', () => {
    for (const f of ['index.html', 'nova-chatbox.html', 'privacy.html', '404.html', 'app/about/about-view.js',
      'app/home/front-page.js', 'app/dashboard/dashboard.js', 'app/auth/auth-screen.js']) {
      expect(readFileSync(f, 'utf8')).not.toMatch(/Kerr Fairtex/);
    }
  });

  test('small talk and Python questions are left to the chat', () => {
    expect(id('hi')).toBeNull();
    expect(id('tell me a joke')).toBeNull();
    expect(id('calc 5 + 3')).toBeNull();
  });

  test('numbers match the real course content', () => {
    const allLessons = mods.flatMap((m) => m.lessons || []);
    const exercises = allLessons.reduce((n, l) => n + (l.exercises || []).length, 0);
    expect(Nova.FACTS.modules).toEqual(mods.map((m) => m.title));
    expect(Nova.FACTS.lessons).toBe(allLessons.length);
    expect(Nova.FACTS.quizzes).toBe(quizzes.quizzes.length);
    expect(Nova.FACTS.exercises).toBe(exercises);
    const final = quizzes.quizzes.find((q) => q.id === 'capstone-final');
    expect(Nova.FACTS.finalPerTry).toBe(final.questionsPerAttempt);
    expect(Nova.FACTS.finalPool).toBe(final.questions.filter((q) => !q.reviewPrompt).length);
    const lessonQuiz = quizzes.quizzes.find((q) => q.id === 'lesson-1-1');
    expect(Nova.FACTS.perTry).toBe(lessonQuiz.questionsPerAttempt);
  });
});

describe('chatbox works offline', () => {
  const sw = readFileSync('service-worker.js', 'utf8');
  const page = readFileSync('nova-chatbox.html', 'utf8');
  test('page and knowledge are precached', () => {
    expect(sw).toContain("'/nova-chatbox.html'");
    expect(sw).toContain("'/ui/components/nova-knowledge.js'");
  });
  test('page loads nothing from the internet', () => {
    expect(page).not.toMatch(/<(link|script)[^>]+(href|src)="https?:/);
    expect(page).toContain('src="ui/components/nova-knowledge.js"');
  });
});

describe('Download App button', () => {
  let mod;
  beforeAll(async () => {
    window.matchMedia = () => ({ matches: false });
    mod = await import('../ui/components/install-prompt.js');
  });
  afterEach(() => {
    document.body.innerHTML = '';
    window.__pkInstallPrompt = null;
  });

  function button() {
    document.body.innerHTML = '<button id="b" class="btn" hidden>Download App</button>';
    mod.initInstallPrompt('b');
    return document.getElementById('b');
  }

  test('is shown even before the browser offers an install', () => {
    expect(button().hidden).toBe(false);
  });

  test('with no install offer, a tap shows the steps', async () => {
    const b = button();
    expect(await mod.handleInstallClick(b)).toBe('help');
    const help = document.getElementById('install-help');
    expect(help).not.toBeNull();
    expect(help.querySelectorAll('li').length).toBeGreaterThanOrEqual(3);
    document.getElementById('install-help-close').click();
    expect(document.getElementById('install-help')).toBeNull();
  });

  test('with an install offer (even one that fired early), a tap opens it', async () => {
    const offer = { prompt: jest.fn(), userChoice: Promise.resolve({ outcome: 'accepted' }) };
    window.__pkInstallPrompt = offer;
    const b = button();
    expect(await mod.handleInstallClick(b)).toBe('prompted');
    expect(offer.prompt).toHaveBeenCalled();
    expect(b.hidden).toBe(true); // installed now
  });

  test('picks the right steps per phone', () => {
    expect(mod.installPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)')).toBe('ios');
    expect(mod.installPlatform('Mozilla/5.0 (Linux; Android 14) Chrome/120')).toBe('android');
    expect(mod.installPlatform('Mozilla/5.0 (Windows NT 10.0) Chrome/120')).toBe('desktop');
  });
});
