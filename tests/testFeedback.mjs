import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildFeedbackCopyText,
  buildFeedbackGmailUrl,
  buildFeedbackMailtoUrl,
  FEEDBACK_DEFAULT_SUBJECT,
  FEEDBACK_MAILTO_RECIPIENTS,
  FEEDBACK_RECIPIENTS,
  FEEDBACK_RECIPIENTS_DISPLAY,
  formatFeedbackBody,
} from '../src/utils/feedback.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.join(__dirname, '..');

console.log('Testing Feedback Recipients, Mailto/Gmail URLs, Electron & Landing Wiring...\n');

// 1. Verify feedback recipients include both eknowlton@gmail.com and ethan@01a.in
assert.ok(FEEDBACK_RECIPIENTS.includes('eknowlton@gmail.com'), 'Must include eknowlton@gmail.com');
assert.ok(FEEDBACK_RECIPIENTS.includes('ethan@01a.in'), 'Must include ethan@01a.in');
assert.strictEqual(FEEDBACK_MAILTO_RECIPIENTS, 'eknowlton@gmail.com,ethan@01a.in');
assert.strictEqual(FEEDBACK_RECIPIENTS_DISPLAY, 'eknowlton@gmail.com, ethan@01a.in');
console.log('✔ Test 1 Passed: Both eknowlton@gmail.com and ethan@01a.in are configured as recipients.');

// 2. Verify mailto, Gmail compose, and clipboard draft builders
const mailtoUrl = buildFeedbackMailtoUrl({
  subject: 'Bug report',
  body: 'Steps to reproduce',
  appVersion: '1.2.10',
});
assert.ok(mailtoUrl.startsWith('mailto:eknowlton@gmail.com,ethan@01a.in?'), 'Mailto URL must address both recipients');
assert.ok(mailtoUrl.includes('subject=Bug%20report'), 'Mailto URL must encode subject');
assert.ok(mailtoUrl.includes('DevVault%20v1.2.10'), 'Mailto URL must include app version tag');

const gmailUrl = buildFeedbackGmailUrl({
  subject: 'Feature idea',
  body: 'Add dark terminal theme',
});
assert.ok(gmailUrl.startsWith('https://mail.google.com/mail/?view=cm&fs=1&to='), 'Gmail URL must use compose endpoint');
assert.ok(
  gmailUrl.includes(encodeURIComponent('eknowlton@gmail.com,ethan@01a.in')),
  'Gmail URL must address both recipients'
);
assert.ok(gmailUrl.includes('su=Feature%20idea'), 'Gmail URL must encode subject');

const copyText = buildFeedbackCopyText({ body: 'Great app!' });
assert.ok(copyText.includes('To: eknowlton@gmail.com, ethan@01a.in'));
assert.ok(copyText.includes(`Subject: ${FEEDBACK_DEFAULT_SUBJECT}`));
assert.ok(copyText.includes('Great app!'));

assert.strictEqual(
  formatFeedbackBody('Already tagged DevVault v1.0.0', '1.0.0'),
  'Already tagged DevVault v1.0.0',
  'Should not duplicate app version tag'
);
console.log('✔ Test 2 Passed: Mailto, Gmail compose, and clipboard draft builders work properly.');

// 3. Verify Electron handles mailto: in setWindowOpenHandler, will-navigate, and shell:openExternal
const mainMjs = fs.readFileSync(path.join(rootDir, 'electron', 'main.mjs'), 'utf8');
assert.ok(mainMjs.includes("url.startsWith('mailto:')"), 'electron/main.mjs must allow mailto: external URLs');
assert.ok(
  mainMjs.includes('isAllowedExternalUrl(url)') &&
    mainMjs.includes('setWindowOpenHandler') &&
    mainMjs.includes("on('will-navigate'"),
  'electron/main.mjs must route mailto: via setWindowOpenHandler, will-navigate, and shell:openExternal'
);
console.log('✔ Test 3 Passed: Electron routes mailto: links through shell.openExternal.');

// 4. Verify App, Sidebar, FeedbackModal, and externalLinks wiring
const externalLinksSrc = fs.readFileSync(path.join(rootDir, 'src', 'utils', 'externalLinks.ts'), 'utf8');
assert.ok(
  externalLinksSrc.includes('window.electronAPI?.openExternal'),
  'openExternalUrl must prefer Electron IPC openExternal when running in desktop'
);

const sidebarSrc = fs.readFileSync(path.join(rootDir, 'src', 'components', 'Sidebar.tsx'), 'utf8');
assert.ok(sidebarSrc.includes('onOpenFeedback'), 'Sidebar must accept onOpenFeedback callback');
assert.ok(sidebarSrc.includes('openExternalUrl'), 'Sidebar must use openExternalUrl fallback when standalone');

const appSrc = fs.readFileSync(path.join(rootDir, 'App.tsx'), 'utf8');
assert.ok(appSrc.includes('FeedbackModal') && appSrc.includes('onOpenFeedback'), 'App.tsx must wire FeedbackModal');

const modalSrc = fs.readFileSync(path.join(rootDir, 'src', 'components', 'FeedbackModal.tsx'), 'utf8');
assert.ok(
  modalSrc.includes('buildFeedbackMailtoUrl') &&
    modalSrc.includes('buildFeedbackGmailUrl') &&
    modalSrc.includes('buildFeedbackCopyText'),
  'FeedbackModal must offer email app, Gmail compose, and clipboard copy options'
);
console.log('✔ Test 4 Passed: In-app Sidebar, App.tsx, externalLinks, and FeedbackModal are properly wired.');

// 5. Verify Landing Page sends feedback to both recipients and includes fallback modal
const landingSrc = fs.readFileSync(path.join(rootDir, 'landing', 'src', 'app', 'page.tsx'), 'utf8');
assert.ok(
  landingSrc.includes('eknowlton@gmail.com') && landingSrc.includes('ethan@01a.in'),
  'Landing page feedback must include both eknowlton@gmail.com and ethan@01a.in'
);
assert.ok(
  landingSrc.includes('FEEDBACK_GMAIL_URL') && landingSrc.includes('feedbackModalOpen'),
  'Landing page must expose Gmail/copy fallback modal when Send Feedback is clicked'
);
console.log('✔ Test 5 Passed: Landing page Send Feedback targets both recipients with fallback controls.');

console.log('\nAll Feedback tests passed successfully!');
