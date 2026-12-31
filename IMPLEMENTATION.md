# Folio delivery checklist

## V4 — Storage and documents

- [x] Migrate legacy browser libraries to IndexedDB and retain newly uploaded originals across reloads.
- [x] Extract and render PDF pages with PDF.js, with a 300-page import limit.
- [x] Export and restore browser libraries in Notebook settings. Copy and recover local Python libraries with backup.py.
- [x] Keep the storage mode stable after connecting to the API.

## V5 — Interface and study tools

- [x] Use the full browser viewport, pastel cards and a light palette across Home, Workspace, Revision, Exams, the reader and dialogs.
- [x] Use the heading “Your study space”, custom SVG branding and responsive navigation.
- [x] Start with no example notebook and keep the library empty after deleting its last notebook.
- [x] Open the profile and progress panel only from Account.
- [x] Create, edit, recolor and delete sticky notes in Studio.
- [x] Highlight selected extracted text and speaker notes in four colors with optional comments and source citations.

## V6 — Exam preparation

- [x] Identify past papers, count repeat questions and rank common terms.
- [x] Generate timed mocks using past questions or source titles, with marks and same-tab recovery.
- [x] Compare keyword coverage against cited passages, flag missing keywords and save results to Studio. Scores require human review.

## V8 — Productivity

- [x] Study calendar, exams, deadlines and daily tasks by notebook.
- [x] Draggable and resizable sticky board linked to Studio.
- [x] Pomodoro focus and break timer with device persistence.
- [x] Global search, page bookmarks, recently opened sources and reading progress.

The whiteboard was explicitly excluded.

## V10 — Accounts and collaboration

- [x] Installable browser app with offline shell and local persistence.
- [x] Google and GitHub sign-in buttons and Supabase sign-out. Both live authorization redirects were checked from the local app.
- [ ] Complete an interactive login for each provider, confirm the account email and test sign-out.
- [x] Private backup, opt-in queued uploads and cross-device restore with conflict detection.
- [x] Markdown sharing, invitation-only notebook snapshots and collaborative discussions.
- [x] Local browser simulation of the cloud flow, including reconnect and a conflicting device.

## Navigation and scanned documents

- [x] Keep the main navigation visible across screens and slide the bubble across every rail option, desk tab and mobile workspace tab. Move on activation only. Hover and focus leave the bubble in place. Respect reduced motion.
- [x] Run on-device English OCR on scanned PDF uploads, retry existing unreadable pages, and rebuild the local search index after recognition.
- [x] Add Google configuration guidance inside Account and a provider check with `npm.cmd run check:google`.
- [x] Verify desktop and mobile navigation with `npm.cmd run test:nav` and image-only PDF search with `npm.cmd run test:ocr`.

- [x] Google Drive backup, restore, remembered auto-sync with offline retries and conflict checks and a sign-out choice for both library formats.
- [x] Email magic links and optional SMS verification based on enabled providers.
- [x] Configure the three public Vercel variables for production and preview.

## Deployment

- [x] Publish the redesigned Account panel and in-app library backup controls to [production](https://folio-notebook-pi.vercel.app/).
- [x] Verify that Google and GitHub buttons reach their respective provider pages from production.
- [x] Simulate Drive upload failure, retry and restore in a fresh browser session with `npm.cmd run test:cloud`.
- [x] Correct the GitHub OAuth client ID in Supabase. The user checked sign-ins. The automated check reached both login pages.
- [ ] Verify live Drive backup and recovery, private cloud sync and study-room access with disposable notebooks. See [cloud checks](CLOUD.md).
- [ ] Verify the hosted site with a fresh browser profile and test export, recovery and data retention.

## Verification

Run the Python suite, production build and the Chrome suites from the README. The browser suites use temporary data. The populated previews are test fixtures. Home-preview.png shows the actual first launch.

## Answer settings and onboarding

- [x] Start with a single notebook tile and provide an email sign-in button alongside Google and GitHub.
- [x] Save a choice of local Ollama, personal Gemini, Claude or OpenAI key, chat handoff or excerpts per signed-in account in this browser.
- [x] Simulate model responses, source numbering, provider switching and chat handoff destinations.
- [ ] Validate with a real paid API or an installed local Ollama model.

- [x] Keep email sign-in aligned with the other buttons. Show chat-provider shortcuts in Account and notebook chat, including for guests. Validate the saved citations for desktop answers.

- [x] Discover installed Ollama models on request and allow guest local answers without a key.
- [x] Merge account and settings into a single navigation menu with a profile editor and SVG model shortcuts.

- [x] Place export and restore directly inside the navbar account panel.
- [x] Handle subject metadata locally and screen study questions, selected context, fallback excerpts and generated chat answers.
- [x] Answer broad study questions with representative source passages and add cited heading lists across selected pages.
