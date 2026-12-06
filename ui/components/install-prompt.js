/**
 * "Download App" buttons: install PyKnowledge as an app.
 *
 * Every registered button always does something when tapped:
 *  - the browser offered an install (beforeinstallprompt): show its Install box;
 *  - otherwise (iPhone Safari, Firefox, the offer was dismissed or has not
 *    arrived yet): show step-by-step instructions for this phone's browser.
 * Buttons are hidden only when the app is already installed and running as one.
 *
 * The browser fires beforeinstallprompt early, often before this module loads,
 * so index.html captures it in <head> as window.__pkInstallPrompt; this module
 * picks that up as well as listening itself.
 */

const boundButtons = new Set();
let installed = false;

function deferredPrompt() {
  return (typeof window !== 'undefined' && window.__pkInstallPrompt) || null;
}

export function isStandalone() {
  return (
    installed ||
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  );
}

function syncButtonVisibility() {
  const hide = isStandalone();
  boundButtons.forEach((btn) => {
    if (!btn.isConnected) { boundButtons.delete(btn); return; }
    btn.hidden = hide;
  });
}

/** Which instructions fit this browser. */
export function installPlatform(ua = window.navigator.userAgent || '') {
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && window.navigator.maxTouchPoints > 1)) return 'ios';
  if (/Android/i.test(ua)) return /Firefox/i.test(ua) ? 'android-firefox' : 'android';
  return 'desktop';
}

const STEPS = {
  ios: [
    'Open this page in <strong>Safari</strong>.',
    'Tap the <strong>Share</strong> button (the square with an arrow).',
    'Tap <strong>Add to Home Screen</strong>, then <strong>Add</strong>.'
  ],
  android: [
    'Tap the <strong>⋮</strong> menu at the top-right of Chrome.',
    'Tap <strong>Add to Home screen</strong> or <strong>Install app</strong>.',
    'Tap <strong>Install</strong>.'
  ],
  'android-firefox': [
    'Tap the <strong>⋮</strong> menu.',
    'Tap <strong>Install</strong> or <strong>Add to Home screen</strong>.',
    'Confirm with <strong>Add</strong>.'
  ],
  desktop: [
    'In Chrome or Edge, click the <strong>install icon</strong> at the right end of the address bar.',
    'Or open the browser menu and choose <strong>Install PyKnowledge</strong> (or <strong>Apps → Install</strong>).',
    'Click <strong>Install</strong>.'
  ]
};

const HELP_ID = 'install-help';

/** Show install steps for this browser in a small dialog. */
export function showInstallHelp(returnFocus = null) {
  document.getElementById(HELP_ID)?.remove();
  const steps = STEPS[installPlatform()];
  const box = document.createElement('div');
  box.id = HELP_ID;
  box.className = 'install-help';
  box.innerHTML = `
    <div class="install-help-card" role="dialog" aria-modal="true" aria-labelledby="install-help-title">
      <h2 id="install-help-title">Install PyKnowledge</h2>
      <p>Your browser did not offer a one-tap install, so add it yourself:</p>
      <ol>${steps.map((s) => `<li>${s}</li>`).join('')}</ol>
      <p class="install-help-note">Once installed, it opens from your home screen and works with no internet.</p>
      <button type="button" class="btn btn-primary" id="install-help-close">Got it</button>
    </div>`;
  document.body.appendChild(box);

  const closeBtn = box.querySelector('#install-help-close');
  function close() {
    box.remove();
    document.removeEventListener('keydown', onKey);
    if (returnFocus && returnFocus.isConnected) returnFocus.focus();
  }
  function onKey(e) {
    if (e.key === 'Escape') close();
    if (e.key === 'Tab') { e.preventDefault(); closeBtn.focus(); }
  }
  closeBtn.addEventListener('click', close);
  box.addEventListener('click', (e) => { if (e.target === box) close(); });
  document.addEventListener('keydown', onKey);
  closeBtn.focus();
  return box;
}

/** What tapping "Download App" does. Returns 'prompted' or 'help'. */
export async function handleInstallClick(button = null) {
  const prompt = deferredPrompt();
  if (prompt) {
    window.__pkInstallPrompt = null; // an install offer can be shown only once
    try {
      prompt.prompt();
      const choice = await prompt.userChoice;
      if (choice && choice.outcome === 'accepted') { installed = true; syncButtonVisibility(); }
      return 'prompted';
    } catch {
      // Fall through to the manual steps.
    }
  }
  showInstallHelp(button);
  return 'help';
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    window.__pkInstallPrompt = event;
    syncButtonVisibility();
  });
  window.addEventListener('appinstalled', () => {
    installed = true;
    window.__pkInstallPrompt = null;
    syncButtonVisibility();
  });
}

/** Wire a "Download App" button by id. Safe to call again after re-renders. */
export function initInstallPrompt(targetId = 'installAppButton') {
  const button = document.getElementById(targetId);
  if (!button || boundButtons.has(button)) return;
  boundButtons.add(button);
  button.addEventListener('click', () => handleInstallClick(button));
  syncButtonVisibility();
}
