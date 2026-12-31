# Folio

A single-user, on-device study notebook. React and TypeScript provide the interface. FastAPI extracts and indexes presentations and PDFs. SQLite stores notebooks, slide-level chunks, 384-dimensional vectors, citations, notes and chat history. The browser only talks to the local app.

## Start in the prepared Windows workspace

Double-click **start.cmd** or run it from PowerShell. Open [Folio](http://127.0.0.1:8765). If an instance is already running, use that link. Keep the terminal open while studying. Stop with Ctrl+C.

Folio opens on **Your study space**. A fresh library has zero notebooks. Choose **Start a new notebook**, name it, and use **Add sources** in the workspace. Choose the checkboxes that define your question's scope. Click a numbered citation to return to a passage. The viewer downloads the original when available.

Deleting the last notebook leaves the library empty. Older unmodified Deep Learning examples are hidden on the dashboard. Personal notebooks remain available. Screenshots and automated tests use temporary data.

Open **Account** on the dashboard to see your local profile and activity. Click the illustrated profile to change your display name. This is a local preference. Optional Google and GitHub sign-in, email links, SMS and Drive backups are described in [cloud setup](CLOUD.md). See [the implementation checklist](IMPLEMENTATION.md).

## V10 offline and cloud features

After the first online load of a production static build, the browser can install Folio and reopen its cached interface offline. Use your browser’s install or Add to Home Screen command. The local Python version requires the running API. **Account → Share** downloads a Markdown copy without a cloud account. See [cloud configuration](CLOUD.md) for Google sign-in, backup sync and shared notebook rooms.

## Answer settings on the web and desktop

Use the **Account** icon at the end of the navigation bar on any screen. The pencil edits your display name. Export and restore are available directly below your profile. Expand Study tools or Notebook settings for device preferences.

Open **Account → Answer settings** or **AI models** in notebook chat. ChatGPT, Gemini, Claude and Local model have shortcuts. Use **More models and API keys** for other options. Pick one option and save it. Folio keeps the preference per account on this browser. Guests can use external chats or local Ollama for the current tab. Sign in to save a model or personal key. New users start with source excerpts in the web app and the built-in model on desktop.

- **Use my chat account** prepares a prompt from the question and selected material. Review and copy the prompt, then open ChatGPT, Claude, Gemini, Perplexity or Le Chat and paste it into your own chat. No Gmail permissions, subscription detection or automatic transfer are involved.
- **Answer in Folio** uses an individual provider key. Gemini requests go to Google directly. OpenAI and Claude requests use the authenticated Vercel function in `api/answer.js`. It forwards the supplied key and prompt to the chosen provider. API access and charges depend on the provider account. An ordinary chat subscription alone does not configure the API.
- **Local LLM** calls Ollama on this computer at `http://127.0.0.1:11434`. Select **Local model → Check Ollama** to list installed models or enter a model name manually. Install the named model locally, allow only the Folio origin in `OLLAMA_ORIGINS`, restart Ollama and grant local network permission if asked. Keep Ollama bound to loopback. Browser network restrictions can prevent this connection.

Asking with an API sends the question and up to six matching passages. Folio maps each valid returned source number back to its page. Check those references. An unavailable model falls back to excerpts. This applies to notebook chat and exam-style answers. The desktop Python app keeps its existing local model selection as the default. From localhost or 127.0.0.1 on port 8765, OpenAI and Claude use the Folio production relay. Gemini connects directly to Google.

Saved keys use AES-GCM in a separate IndexedDB database. The non-exportable browser key is stored on the same device. This protects against accidental inclusion in a ZIP, not against malicious scripts on the same origin or someone with access to your browser profile. Use a private browser profile. Signing out leaves settings for the next sign-in. **Remove saved key**, changing providers or clearing site data removes the saved credential. Only one provider key is retained per account. Provider access can be revoked at the provider. Never place a personal key in a Vite variable.

Run `node tests/answers.mjs` to check the provider choices, mock requests, relay and handoffs without using paid API calls.

## V8 study desk

Open a notebook or create your first one. The home dashboard has five shortcuts for the current notebook and library.

- **Calendar** schedules tasks, deadlines and exams. Pick a date or use All tasks. Completion, editing and deletion are saved per notebook. An exam date from Revision also appears here.
- **Sticky board** displays Studio sticky notes. Drag the handle at the top, resize from the corner and click the text to edit it. Arrange notes resets the layout.
- **Focus** starts a 25-minute work session or five-minute break. Change durations while paused. The timer survives navigation and reload. Start each new phase manually.
- **Search** or Ctrl/Cmd+K searches across notebooks, source text, speaker notes, chats, saved notes and highlights. Select a result to open it.
- **Bookmarks** lists saved pages and recently opened sources with counts of distinct pages visited. Toggle the bookmark in the document toolbar to save or remove a page.

## V6 exam practice

Choose your sources in the workspace, then open **Exams**. Check the files that contain past papers. Leave the reference slides and readings unchecked in the Exams list. Folio detects numbered and common English question prompts, groups exact repeats after normalizing case and punctuation, and counts terms by question. Check the linked pages for wrapped lines, unusual marks and missed questions.

Start a timed mock from the detected questions or generate explanation prompts from the titles of selected readings. Choose up to 20 questions and 1–120 minutes. The clock continues through navigation and reloads in the same tab. The attempt stays in browser session storage until you start a new exam or close the tab. Use **Save results to Studio** for a permanent note with your answers and review terms.

Scores estimate keyword coverage only. Folio finds a passage by shared question terms, looks for up to ten different non-prompt terms in the answer and scales the matched fraction by the marks. Unmatched questions require self-review. This cannot judge arguments, negation, synonyms or mathematical correctness. Compare your answer with the linked source and the course marking scheme.

## V5 dashboard and annotations

**Library → Account** shows the current notebook's daily goal, last seven days of ratings, difficult card count and optional exam date. Use **Revision → Study plan** to change the goal or date.

Open a source, switch to **Extracted text** or **Speaker notes**, select a passage and choose **Save highlight**. Choose yellow, pink, mint or lilac and add an optional comment. The viewer lists saved annotations for that page and field. Select one to highlight the passage. The citation on the Studio note returns to that page. Deleting the source removes associated annotations.

Use **Studio → Sticky notes → +** to pin a colored reminder to a notebook. Click the reminder to edit, recolor or delete it. These notes and source highlights are included in backups.

## V4 storage and recovery

The static site uses IndexedDB, keyword retrieval and PDF.js. Use a modern browser on HTTPS or localhost. Notebooks stay in that browser profile and site origin. The initial load migrates existing localStorage notebooks. Old uploads whose originals were already lost retain extracted text only. Reimport those files to get original previews. The web interface runs English OCR locally on PDF uploads with missing page text. For existing files, use the source menu → Retry OCR for missing pages, or open Extracted text → Run OCR on this page. Check names, formulas and numbers against the original. The Python version uses its own SQLite library. These two stores do not sync.

- **Browser** — Open Account and choose **Export library**. The unencrypted ZIP includes the entire browser library and available originals. Restore only your own backups. Restore replaces all browser notebooks. Export the current library first. ZIP processing uses memory proportional to library size. Browser storage limits still apply.
- **Desktop** — In Account, choose **Export library** to download an unencrypted desktop ZIP up to 1 GB. **Restore library** replaces all desktop notebooks after confirmation. Export a copy first. Browser and desktop ZIP formats are separate.
- **Optional full folder copy** — Stop Folio. Run the following PowerShell commands from the project directory. Use a new destination for each copy. The second command restores to a separate directory. The last two start Folio against that copy. Remove the environment variable to return to the default library.

~~~powershell
.venv\Scripts\python.exe backup.py ..\FolioBackup
.venv\Scripts\python.exe backup.py ..\FolioRestored --from-folder ..\FolioBackup
$env:FOLIO_DATA = (Resolve-Path ..\FolioRestored).Path
.\start.cmd
~~~

## V3 daily revision

Open [Revision](http://127.0.0.1:8765/#revision) for the current notebook. Set a daily goal and optional exam date under **Study plan**. The default is 15 ratings a day. The plan, cards and review history stay in the local notebook database.

1. Choose source checkboxes in the workspace. **Build my deck** or **Add cards** suggests editable fill-in-the-blank cards from readable source sentences. Suggestions rotate among files, avoid recognizable past papers and retain the page reference. Review the wording and click **Add to revision**. You can also import an existing flashcard or quiz set, or write your own card.
2. **Start review** prioritizes difficult cards that are due, then other due cards, then new material. It uses all active cards in this notebook, regardless of the current chat selection. The daily target sets the session size. You may continue beyond it.
3. Recall the answer, press Space to reveal it, and rate it with keys 1–4. Again schedules a five-minute retry. For new cards Hard, Good and Easy start at one, two and four days. Subsequent ratings adjust intervals using a per-card multiplier. A selected exam date brings later reviews forward when a final pre-exam review is possible. The displayed interval includes that adjustment.
4. Use **Undo rating** in the same session to correct a mistake. **Practice** shows answers without changing schedules or completion counts. A streak counts consecutive local calendar days with a scheduled rating. The forecast excludes cards you have never reviewed.
5. **All cards** supports searching, filtering by source or unit, editing, pausing, resuming and deleting. Deleting a card also deletes its rating history. Removing a source removes the cards derived from it. Editing a card keeps its prior schedule.

The dashboard reports self-rated recall and searchable page coverage separately. It cannot establish mastery of a subject. Screenshots in this project use temporary example data.

## V2 study workflows

- Open [Library](http://127.0.0.1:8765/#library) to filter notebooks by semester or subject. Use Notebook settings → Edit notebook details to set those labels. The folder button beside Sources assigns files to units. Check a unit to include all of its sources.
- Open a citation to see its passage, the page preview and a searchable title outline. The Extracted text or Speaker notes tab highlights exact matches. Legacy answers may have only a paraphrase, which cannot be highlighted verbatim.
- Change Chat in the composer to an exam length of 2, 5, 10 or 15 marks. These are practice formats. The app reduces the answer length when evidence is limited. It does not grade against a university marking scheme.
- Choose Mind map in Studio to explore semantic groups of pages. Select a branch and then a leaf to inspect the cited excerpt. Formula sheet detects mathematical expressions in extracted text, groups related expressions by embedding similarity and includes nearby text. Always check the original notation. Some native Office formulas can be read on new imports. Image-only formulas and complex math structures can be missed.
- Notes and answers support Markdown, tables and dollar-delimited LaTeX. Open a note, generated study document or the download icon under a chat response for Markdown, Word, or Print / PDF. Choose Save as PDF in the print dialog. Word and Markdown retain mathematical source text. Print uses rendered math.
- Notebook settings → Answer model changes the local model for the entire app. Use Excerpts only, the bundled Qwen model, or an optional larger instruction-tuned GGUF compatible with the installed llama.cpp runtime. Place trusted weights with a suitable chat template in `.models`, refresh and select the file. The app loads one model at a time. Larger models require more memory and may take longer on CPU.

## Set up a clean checkout

Use Python 3.12, uv, curl, Node 22.17+ and npm. The following commands are for PowerShell from the project folder.

```powershell
uv venv .venv --python 3.12
uv pip install -r requirements.txt
uv pip install --only-binary llama-cpp-python --index https://abetlen.github.io/llama-cpp-python/whl/cpu llama-cpp-python==0.3.2
.venv\Scripts\python.exe download_models.py
npm.cmd ci
npm.cmd run build
.\start.cmd
```

The downloader verifies weights with SHA-256. Rerun it after interrupted transfers. It needs a few GB of free disk space during assembly. For a lighter installation skip the llama-cpp-python command and add `--embed-only` to the downloader. To force excerpts even when Qwen is installed, set `$env:FOLIO_EXTRACT_ONLY='1'` before starting.

- [MiniLM quantized ONNX](https://huggingface.co/Xenova/all-MiniLM-L6-v2) embeds chunks locally. Hybrid ranking combines cosine similarity, inverse-frequency term overlap and title matches. A local [MS MARCO cross-encoder](https://huggingface.co/Xenova/ms-marco-MiniLM-L-6-v2) reranks up to 18 candidates. Existing installations can add the reranker by running the downloader with `--embed-only`.
- [Qwen2.5 1.5B Instruct GGUF](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF) generates answers locally on CPU. The first request loads the model. Generated lines must point to a retrieved block and pass term and numeric checks. Unusable output falls back to labeled excerpts. The model can still make factual mistakes. Verify citations.
- Full summaries pick highlights across readable pages and optionally add a generated overview of representative passages. The study guide collects source text. Comparisons present excerpts by topic. Quizzes and flashcards use fill-in-the-blank prompts. These tools work without the language model.
- OCR targets printed English on scanned PDF pages. Image-only slides, handwriting, diagrams and equations may remain unsearchable. Previewed PowerPoint geometry is approximate. Legacy PPT uses LibreOffice if `soffice` is on PATH or `FOLIO_SOFFICE` points to the executable. Otherwise Folio attempts a text outline. Convert older files to PPTX if text is missing. Unit summaries use explicit unit labels in filenames or page titles.
- Source limits are 50 MB and 300 pages per upload, 2,000 pages per notebook. Keep the app open while a file is indexing. Data is stored unencrypted in `.study` unless `FOLIO_DATA` is set. Deleting a file also removes dependent answers and generated material. Back up this folder with the app stopped.
- This is a local MVP for trusted personal files. There are no remote accounts, isolated worker processes or multi-user permissions. Keep the service on loopback. See [the roadmap](STUDY_PLATFORM_PLAN.md) for production goals.

## Development and checks

Start the API with `start.cmd` and run `npm.cmd run dev` for Vite with an API proxy. Rebuild after frontend changes. Restart the API after Python changes. The browser test creates and removes its own temporary database, using installed Chrome by default.

```powershell
.venv\Scripts\python.exe -m pytest -q --basetemp=.test-tmp
npm.cmd run build
npm.cmd run test:ui
npm.cmd run test:static
npm.cmd run test:cloud
npm.cmd run test:nav
npm.cmd run test:ocr
```


### Chat safety

Subject questions use the notebook subject field. Chat checks selected passages for common instruction overrides, credential patterns and source code filenames before composing an answer, showing fallback excerpts or preparing a prompt to share. The Vercel relay reconstructs the prompt and sets its own instructions. These checks can miss disguised content or omit legitimate programming material. Review prompts before sharing. Source search and the document reader still show original text, and existing chat history is unchanged.

### Questions about the whole notebook

Try “What is in the PDFs?”, “What should I study?”, “Summarize everything” or “List all topics”. Overview answers sample up to six eligible passages across selected sources, prioritizing a first passage from each file. Questions explicitly about PDFs use only selected PDFs. In-app topic lists also collect distinct page and section headings across eligible pages with citations. Headings depend on the text and OCR available, so they may miss concepts without headings. External chat handoffs use the sampled passages only.
