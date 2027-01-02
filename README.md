# lambdanotfound.github.io

Personal site, published by `.github/workflows/deploy.yml` on every push to `main`.

## Daily Practice (`practice/`)

https://lambdanotfound.github.io/practice/ shows the day's practice plan, grade buttons for each problem, a "Show code" button that reveals your own solution, your note on what went wrong last time, and a board of every problem shaded by how well it should still be remembered.

There is no backend. The plan is picked once a day, usually between midnight and 4 AM Pacific, by `spaced_repetition/sr.py` in [GoCode](https://github.com/LambdaNotFound/GoCode) and recorded in its `state.json`; the page reads that file and `problems.json` straight from GoCode on each visit (GitHub caches them for about five minutes). "Show code" fetches the solution file that GoCode's README links for the problem, cuts out that problem's part (`src/lib/snippet.ts`) and highlights it with shiki; nothing is fetched, and shiki is not loaded, until the button is pressed. Logging is a comment on the plan's "Daily Practice YYYY-MM-DD" issue in GoCode, which the page finds in GitHub's issue list when the plan loads. GitHub can't prefill a comment, so "Log on GitHub" copies the lines and opens the issue for you to paste them; GoCode's `log-solve` workflow then logs the grades and replies. With a GitHub token saved under "Set up one-tap logging" (fine-grained, the GoCode repository only, Issues: Read and write), "Log now" posts the comment through GitHub's API. If the plan's issue can't be found, both fall back to a "Practice log YYYY-MM-DD" issue, prefilled or created. To save a note, add it in parentheses to a pasted line, `54 hard (needed a hint)`; the problem's row shows it until you log that problem on a later day without one. Grades not yet sent and the token are kept in this browser's localStorage. A sent problem, or one logged today, always has a "Grade again" button, for a comment never posted or a grade to change: it brings back the grade buttons with the current grade pressed, a different grade goes in the Log box, and pressing the pressed grade again puts the problem back as it was. GoCode keeps the last log of a problem on a day, so a log from an earlier day gets no "Grade again": a new grade for it would be a second review, not a correction.

### The Design tab

The rail on the left switches between Coding (the plan above), Design, Mind Map and Learning. Design shows the system designs from [system-design](https://github.com/LambdaNotFound/system-design): each `design_docs/<slug>/rfc.md` there, laid out in eight steps in the order of a system design interview (functional requirements, non-functional requirements, core entities, API, data flow, architecture diagram, high-level design, low-level design and deep dives), with each requirement ID a chip that shows its text, Mermaid diagrams drawn in the browser, and each deep dive's chosen option above the ones it rejected. The content is copied in when the page is built: the deploy workflow checks out system-design into `practice/designs-src/` and Vite bundles the RFCs. The deploy runs daily as well as on every push here, so a design pushed to system-design shows up by the next morning, or at once from "Run workflow".

### The Mind Map tab

Every solved problem by technique, from GoCode's [dsa_mind_map.md](https://github.com/LambdaNotFound/GoCode/blob/main/dsa_mind_map.md): click a family, a tag, a technique, then a problem. The problem's details link the solution that uses that technique and the tag's template, and list any other technique it is solved with. A problem you have logged has its number shaded the way the ink board shades it. The search box finds problems by number or name, and tags and techniques by name. The page reads the map on each visit, like the plan, so an edit pushed to GoCode shows within about five minutes. On a narrow screen the tree becomes an outline that opens in place.

The switch at the top changes to the knowledge map: the Learning tab's books, parts, chapters and sections. Its last level opens that section in the Learning tab.

### The Learning tab

The study notes from GoCode, as a shelf of ebooks: numbered contents beside the text, previous and next, search, and a quiz in each chapter. GoCode's [notes/books.md](https://github.com/LambdaNotFound/GoCode/blob/main/notes/books.md) lists the books, so a new one needs only its folder and a line there. Above the shelf is the week you are in of the weekly plan, which links each week to its chapters. The page reads the notes the first time the tab opens, so an edit pushed to GoCode shows within about five minutes, with no deploy.

```bash
cd practice
git clone https://github.com/LambdaNotFound/system-design designs-src   # optional: the Design tab's content
npm ci
npm run dev     # http://localhost:5173/practice/, reading the live data
npm test        # Vitest, pure logic in src/lib/
npm run build   # type check, then build to practice/dist
npm run test:browser   # drive the built page in headless Chrome
```

`npm run test:browser` builds the working tree and the last commit, opens the page in many sizes against the clone of GoCode beside this one, and saves screenshots in `practice/browser/shots/`. It needs Google Chrome and clones of GoCode and system-design; `practice/browser/run.mjs` says how to point it elsewhere. GitHub is blocked in it, so it never logs anything.

`VITE_DATA_BASE=http://localhost:8000/ npm run build` makes a build that reads the data from another base URL, for testing against fixture files.

One-time setup: in the repository's Settings > Pages, set Source to "GitHub Actions".
