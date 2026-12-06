/**
 * In-app About view (route: /about).
 *
 * The installed app never shows the marketing landing page, so this view
 * carries the "what is this / who made it" story INSIDE the app: what the
 * course covers, why it's offline-first, how to use it, and the place
 * context. Reachable from the auth welcome screen and the navbar.
 */

import { escapeHtml } from '../../utils/sanitize.js';
import { animatePageEnter } from '../../ui/components/animations.js';

export function renderAbout(main) {
  const modules = [
    ['Introduction to Python', 'print(), variables, data types, and reading input.'],
    ['Control Structures', 'if, elif and else, and your first loops.'],
    ['Loops', 'for and while loops, break, continue, and loops inside loops.'],
    ['Functions', 'Your own functions: parameters, return values, scope.'],
    ['Data Structures', 'Lists, tuples, sets, dictionaries, and comprehensions.'],
    ['Modules and Imports', 'Splitting code into files and using the standard library.'],
    ['Input and Output', 'f-strings, reading and writing files, and JSON.'],
    ['Errors and Exceptions', 'try and except, raising errors, and finally.'],
    ['Classes and Objects', 'Your own types, inheritance, iterators and generators.']
  ];

  const moduleRows = modules.map(([title, desc], i) => `
    <li class="about-module-row">
      <span class="about-module-num">${i + 1}</span>
      <div>
        <strong>${escapeHtml(title)}</strong>
        <p>${escapeHtml(desc)}</p>
      </div>
    </li>`).join('');

  main.innerHTML = `
    <div class="about-view page-content">
      <header class="about-hero">
        <p class="os-boot-line" aria-hidden="true">$ cat about.txt</p>
        <div class="auth-logo" aria-hidden="true">🐍</div>
        <h1>About PyKnowledge</h1>
        <p class="about-lede">A free Python course for students in Tawi-Tawi and across
        BARMM. It runs on shared computers and keeps working when the signal drops.</p>
      </header>

      <section class="about-card">
        <h2>What is PyKnowledge?</h2>
        <p>PyKnowledge is a Python course you can install as an app. It has nine
        CHED-aligned modules and was made for TRAC students in Bongao, Tawi-Tawi, where
        the internet is unreliable and school computers are shared.</p>
        <p>After the first visit, the whole course works <strong>offline</strong>: 28 lessons,
        116 exercises, 29 quizzes, the reference library, and a Python runner. There is
        no online account, nothing you do is sent anywhere, and there are no ads or fees.</p>
      </section>

      <section class="about-card">
        <h2>How the course works</h2>
        <p>The lessons go in order, from your first print() to classes. Each lesson has:</p>
        <ul class="about-feature-list">
          <li><strong>Reading</strong> with worked code examples</li>
          <li><strong>Predict the output</strong>: read code and guess what it prints</li>
          <li><strong>Fix the code</strong>: find the bug, with hints if you need them</li>
          <li><strong>Parsons problems</strong>: put lines of code in the right order</li>
          <li><strong>Write code</strong>: write Python and run it in the app</li>
          <li><strong>Challenges</strong>: harder problems with several steps</li>
        </ul>
        <p>Every lesson ends with a quiz of 5 questions. Score 70% or more to open the next
        lesson; you can retry as often as you like, and each try asks different questions.
        Finish every lesson in a module to open the next module. After the last lesson,
        a final quiz of 10 questions covers the whole course.</p>
      </section>

      <section class="about-card">
        <h2>The nine modules</h2>
        <ul class="about-modules">${moduleRows}</ul>
        <p class="about-note">Pass all 28 lesson quizzes and the final quiz to finish
        the course.</p>
      </section>

      <section class="about-card">
        <h2>Reference Library</h2>
        <p>The Library has <strong>nine cheat sheets</strong>, one per module, with syntax
        examples and common mistakes. It also has a <strong>glossary</strong> of 24 Python
        terms, from "Argument" to "Yield", that you can search.</p>
        <p>The Library is never locked, so you can look anything up at any time, offline too.</p>
      </section>

      <section class="about-card">
        <h2>Why it works offline</h2>
        <p>Signal on the islands can drop for hours or days, so PyKnowledge does not need it:</p>
        <ul class="about-feature-list">
          <li><strong>Everything is saved on install</strong>: lessons, quizzes, exercises,
          the library and the Python runner (Skulpt) are stored on your device</li>
          <li><strong>Progress stays on the device</strong>: finished lessons, quiz scores and
          achievements are saved in this browser</li>
          <li><strong>One profile per student</strong>: on a shared computer, each student
          makes a profile with a PIN, so progress stays separate</li>
          <li><strong>Guest mode</strong>: start without a profile; your guest progress
          moves into a profile when you make one</li>
          <li><strong>No data costs</strong>: after the first visit the app uses no
          mobile data</li>
        </ul>
      </section>

      <section class="about-card">
        <h2>Built in Tawi-Tawi</h2>
        <p>The course started as coursework for TRAC and BARMM CHED students in Bongao,
        Tawi-Tawi. It was built and tested on one phone and a shared laptop.</p>
        <p>The pace, the examples and the choice to work offline come from teaching there:
        weak signal, and students sharing devices.</p>
        <p>The lessons follow CHED and BARMM education standards used by schools across
        the islands.</p>
      </section>

      <section class="about-card">
        <h2>Who built this</h2>
        <p>PyKnowledge was developed by Yusrie Arsad, Alfadzrie Alih, Najib Ilahan,
        Abukhail Jowak and Ryan Taib, as a community project for TRAC students.</p>
        <p>It is written in plain JavaScript with no framework, and runs Python with
        Skulpt. It is hosted on Render and can be packaged for Google Play.</p>
        <p>The source code is public under the MIT licence. Teachers and students who
        want to improve the lessons, translate them into Filipino or a local language,
        or add exercises are welcome to help.</p>
        <div class="about-photos" aria-hidden="true">
          <img src="ui/assets/place/academic-building.jpg" alt="" loading="lazy" />
          <img src="ui/assets/place/island-aerial-view.jpg" alt="" loading="lazy" />
        </div>
      </section>

      <footer class="about-footer">
        <p>MIT licensed · <a href="https://github.com/kerrfairtex/PyKnowledge" target="_blank" rel="noopener">Source code</a></p>
        <p class="about-privacy">Your data stays on this device. The privacy policy is at
        pyknowledge.onrender.com/privacy.html (needs internet).</p>
      </footer>
    </div>`;

  animatePageEnter(main.querySelector('.page-content'));
}
