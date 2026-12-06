/*
 * Nova's offline knowledge about PyKnowledge.
 *
 * Shared by the landing-page chat (index.html) and the chatbox demo
 * (nova-chatbox.html). Plain script, no imports: it sets
 * globalThis.NovaKnowledge so both pages can load it with <script src>.
 * Precached by the service worker, so Nova answers with no internet.
 *
 * Keep every fact here true to the app. When the course changes (lesson
 * count, quiz rules), update it here; tests/nova-knowledge.test.js checks
 * the numbers against content/.
 */
(function (root) {
  'use strict';

  const FACTS = {
    team: ['Yusrie Arsad', 'Alfadzrie Alih', 'Najib Ilahan', 'Abukhail Jowak', 'Ryan Taib'],
    // Who built Nova. Only Nova says this, when asked; it is not shown anywhere else.
    novaCreator: 'Kerr Fairtex',
    modules: [
      'Introduction to Python',
      'Control Structures',
      'Loops',
      'Functions',
      'Data Structures',
      'Modules and Imports',
      'Input and Output',
      'Errors and Exceptions',
      'Classes and Object-Oriented Programming'
    ],
    lessons: 28,
    quizzes: 29,
    exercises: 116,
    passMark: 70,
    perTry: 5,
    finalPerTry: 10,
    finalPool: 15
  };

  // Each topic: words that point to it (whole words or phrases) and the answer.
  // The topic with the most matching words wins; ties go to the earlier topic.
  const TOPICS = [
    {
      id: 'nova-creator',
      words: ['who made you', 'who created you', 'who built you', 'who programmed you', 'who developed you',
        'made you', 'created you', 'built you', 'your creator', 'your developer', 'your maker',
        'who made nova', 'who created nova', 'who built nova', 'nova creator', 'creator of nova'],
      answer: `Nova was created by ${FACTS.novaCreator}.`
    },
    {
      id: 'creator',
      words: ['who made', 'who created', 'who built', 'who developed', 'who designed', 'who wrote',
        'who owns', 'who is behind', 'creator', 'created by', 'made by', 'built by', 'developer', 'developers',
        'developed', 'author', 'owner', 'programmer', 'team', 'founder', 'maker'],
      answer: 'PyKnowledge was developed by ' + FACTS.team.slice(0, -1).join(', ')
        + ' and ' + FACTS.team[FACTS.team.length - 1] + '.'
    },
    {
      id: 'about',
      words: ['what is pyknowledge', 'about pyknowledge', 'about this app', 'what is this', 'what does this app',
        'what app', 'pyknowledge', 'purpose', 'tell me about'],
      answer: 'PyKnowledge is a free Python course that works offline. '
        + `It has ${FACTS.modules.length} modules and ${FACTS.lessons} lessons, from your first print() to classes and generators. `
        + 'Every lesson has reading, hands-on code exercises, and a quiz that unlocks the next lesson. '
        + 'Install it once and it works with no internet.'
    },
    {
      id: 'audience',
      words: ['who is it for', 'who is this for', 'for whom', 'target', 'students', 'trac', 'barmm', 'ched',
        'beginner', 'beginners', 'college'],
      answer: 'PyKnowledge is built for TRAC, BARMM and CHED students, and for any beginner. '
        + 'You need no programming experience: Module 1 starts from zero. '
        + 'The topics follow a CHED-aligned order, and it is made for places where the signal is weak.'
    },
    {
      id: 'cost',
      words: ['free', 'price', 'cost', 'pay', 'paid', 'subscription', 'how much', 'money', 'license', 'licence', 'open source'],
      answer: 'PyKnowledge is free. There is no payment, no subscription and no email sign-up. '
        + 'The code is open source under the MIT licence.'
    },
    {
      id: 'modules',
      words: ['modules', 'module', 'curriculum', 'topics', 'syllabus', 'what will i learn', 'contents', 'outline'],
      answer: `PyKnowledge has ${FACTS.modules.length} modules:\n`
        + FACTS.modules.map((m, i) => `${i + 1}. ${m}`).join('\n')
        + `\n${FACTS.lessons} lessons in all. Each module opens when you finish the one before it.`
    },
    {
      id: 'lessons',
      words: ['how many lessons', 'lessons', 'lesson', 'how long', 'duration', 'minutes', 'steps'],
      answer: `There are ${FACTS.lessons} lessons, each about 20 to 50 minutes. Every lesson has 3 steps:\n`
        + '1. Read the lesson\n2. Try the code exercises\n'
        + `3. Pass the quiz (${FACTS.passMark}% or more) to open the next lesson.`
    },
    {
      id: 'quiz',
      words: ['quiz', 'quizzes', 'test', 'exam', 'score', 'pass', 'passing', 'fail', 'failed', 'retry', 'retake', '70'],
      answer: `Every lesson ends with a quiz. It asks ${FACTS.perTry} questions from a larger pool, `
        + `and you pass with ${FACTS.passMark}% (one mistake is allowed). Passing opens the next lesson.\n`
        + '• Retry as often as you like: each try asks different questions.\n'
        + '• After your first failed try, the right answers stay hidden so you can reread and try again. '
        + 'They are shown after a second failed try, or once you pass.\n'
        + '• Some questions show code and ask what it prints.'
    },
    {
      id: 'locked',
      words: ['locked', 'lock', 'unlock', 'cant open', "can't open", 'cannot open', 'next lesson', 'stuck', 'how to go next'],
      answer: `Lessons open one at a time. To open the next lesson, pass the current lesson's quiz with ${FACTS.passMark}% or more. `
        + 'On the dashboard, the Up next card shows your next step and a "Take the quiz" button.'
    },
    {
      id: 'ending',
      words: ['how does it end', 'end', 'ending', 'finish', 'finished', 'complete', 'completion', 'final',
        'capstone', 'certificate', 'graduate', 'last'],
      answer: `When you have passed all ${FACTS.lessons} lessons, the final quiz opens. `
        + `It asks ${FACTS.finalPerTry} of ${FACTS.finalPool} questions from the whole course. `
        + 'Pass it and the dashboard shows "Course complete". '
        + 'There is no printed certificate: your progress page shows every quiz you passed.'
    },
    {
      id: 'exercises',
      words: ['exercise', 'exercises', 'practice', 'parsons', 'challenge', 'challenges', 'fix the code', 'predict', 'write code'],
      answer: `There are ${FACTS.exercises} exercises:\n`
        + '• Predict the Output: read code and guess what it prints\n'
        + '• Write Code: write and run real Python\n'
        + '• Fix the Code: find and fix the bug\n'
        + '• Parsons Problems: put lines of code in the right order\n'
        + '• Challenges: harder problems that go beyond the lesson'
    },
    {
      id: 'run',
      words: ['run code', 'run python', 'run button', 'execute', 'interpreter', 'compiler', 'skulpt', 'python version'],
      answer: 'Your code runs inside the app, on your phone, with no internet and no server. '
        + 'PyKnowledge uses Skulpt, a Python 3 interpreter that runs in the browser. '
        + 'It covers everything the course teaches; a few advanced libraries are not available.'
    },
    {
      id: 'offline',
      words: ['offline', 'internet', 'no signal', 'signal', 'data', 'wifi', 'wi-fi', 'connection', 'without internet', 'load'],
      answer: 'PyKnowledge works fully offline after the first visit:\n'
        + '• Open it once with internet: it saves itself on your phone\n'
        + '• After that, lessons, exercises, quizzes and this chat all work with no signal\n'
        + '• Updates download the next time you are online'
    },
    {
      id: 'install',
      words: ['install', 'download', 'home screen', 'homescreen', 'add to home', 'app icon', 'apk', 'play store', 'get the app'],
      answer: 'To install PyKnowledge:\n'
        + '1. Tap "Download App" on the sign-in screen or dashboard. If your browser offers it, tap Install.\n'
        + '2. Android Chrome: ⋮ menu → Add to Home screen → Install\n'
        + '3. iPhone Safari: Share → Add to Home Screen\n'
        + 'It is not on the Play Store: it installs straight from the website.'
    },
    {
      id: 'progress',
      words: ['progress', 'saved', 'save', 'my data', 'where is my', 'lost', 'another phone', 'sync', 'backup', 'privacy', 'private'],
      answer: 'Your progress is saved only on this device, in this browser. Nothing is sent to a server.\n'
        + '• It does not move to another phone or browser\n'
        + "• Clearing the browser's data deletes it\n"
        + '• On iPhone, add the app to your Home Screen so Safari keeps it'
    },
    {
      id: 'account',
      words: ['account', 'sign up', 'signup', 'register', 'login', 'log in', 'sign in', 'profile', 'pin', 'password', 'guest', 'forgot'],
      answer: 'No email or account is needed. Create a student profile with your name and a PIN of 4 or more digits, '
        + 'or continue as a guest. Several students can share one phone, each with their own profile. '
        + 'There is no PIN reset, so remember your PIN.'
    },
    {
      id: 'tour',
      words: ['how it works', 'how does it work', 'how to use', 'how do i use', 'tour', 'guide', 'help me start',
        'get started', 'getting started', 'start', 'begin', 'first'],
      answer: 'To get started:\n1. Create a profile (or continue as a guest)\n'
        + '2. Open the dashboard: the Up next card shows your next lesson\n'
        + '3. Read, do the exercises, then pass the quiz\n'
        + 'Tap "How it works" on the dashboard any time to replay the guided tour.'
    },
    {
      id: 'achievements',
      words: ['achievement', 'achievements', 'badge', 'badges', 'reward', 'rewards'],
      answer: 'There are 4 achievements: First Steps (finish your first lesson), Quiz Taker (pass your first quiz), '
        + 'Module Master (finish every lesson in a module) and Perfect Score (100% on any quiz). '
        + 'See them on your progress page.'
    },
    {
      id: 'source',
      words: ['github', 'source code', 'repository', 'repo', 'contribute', 'bug', 'report', 'feedback', 'contact', 'support'],
      answer: 'PyKnowledge is open source (MIT licence). '
        + 'The source code is on GitHub at github.com/kerrfairtex/PyKnowledge, '
        + 'and that is the place to report a problem or suggest an idea.'
    },
    {
      id: 'nova',
      words: ['your name', 'who are you', 'what are you', 'ai', 'real ai', 'artificial', 'nova', 'chatbot', 'bot'],
      answer: "I'm Nova, PyKnowledge's helper. I'm a small offline assistant, not a cloud AI: "
        + 'I answer questions about PyKnowledge and Python basics from what I know, with no internet. '
        + 'Ask me how quizzes work, how to install it, or what you will learn.'
    },
    {
      id: 'devices',
      words: ['laptop', 'computer', 'pc', 'desktop', 'tablet', 'phone', 'android', 'iphone', 'ipad', 'browser',
        'chrome', 'safari', 'device', 'devices'],
      answer: 'PyKnowledge runs in any up-to-date browser: Android phones (Chrome), iPhone and iPad (Safari), '
        + 'tablets, and laptops or desktops (Chrome, Edge, Firefox). '
        + 'Your progress stays on the device you use, so pick one device to study on.'
    },
    {
      id: 'thanks',
      words: ['thanks', 'thank you', 'thank', 'ty', 'salamat'],
      answer: "You're welcome! Keep going: every quiz you pass opens the next lesson. Happy coding! 🐍"
    }
  ];

  const HELP = 'I can answer questions about PyKnowledge, for example:\n'
    + '• Who made PyKnowledge?\n• What will I learn? (modules)\n• How do quizzes work?\n'
    + '• How does the course end?\n• Does it work offline? How do I install it?\n'
    + '• Where is my progress saved?';

  function normalize(text) {
    return ' ' + String(text).toLowerCase().replace(/[’`]/g, "'").replace(/[^a-z0-9' -]+/g, ' ')
      .replace(/\s+/g, ' ').trim() + ' ';
  }

  function hits(msg, word) {
    return msg.includes(' ' + word + ' ');
  }

  // Returns { id, answer } for the best topic, or null when nothing matches.
  function lookup(message) {
    const msg = normalize(message);
    let best = null;
    let bestScore = 0;
    for (const topic of TOPICS) {
      let score = 0;
      for (const w of topic.words) if (hits(msg, w)) score += w.includes(' ') ? 2 : 1;
      if (score > bestScore) { best = topic; bestScore = score; }
    }
    return best ? { id: best.id, answer: best.answer } : null;
  }

  root.NovaKnowledge = { FACTS, TOPICS, HELP, lookup };
})(typeof globalThis !== 'undefined' ? globalThis : window);
