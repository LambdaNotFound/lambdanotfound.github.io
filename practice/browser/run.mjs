// Checks the built page in a headless Chrome: npm run test:browser [commit]
//
// Builds the working tree, and the last commit (or the one named) to compare
// the Coding tab with. The data is GoCode's working tree. It needs clones of
// GoCode and system-design beside this repository, or their folders in GOCODE
// and DESIGNS. Screenshots go to browser/shots/: look at them, since a layout
// can be wrong in ways no check here measures.
//
// It doesn't cover logging grades. CLAUDE.md says how to check that.

import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { launch } from "./chrome.mjs";
import { DESIGN, build, readGoCode, serve } from "./site.mjs";

const against = process.argv[2] ?? "HEAD";
const tmp = realpathSync(mkdtempSync(join(tmpdir(), "practice-")));
const NEW = join(tmp, "new");
const OLD = join(tmp, "old");
const PROFILE = join(tmp, "profile");

let chrome;
process.on("exit", () => {
  chrome?.kill();
  rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => process.exit(130));
setTimeout(() => {
  console.log("Gave up after three minutes.");
  process.exit(1);
}, 180_000).unref();

// --- the data ---

const real = JSON.parse(readGoCode("spaced_repetition/state.json"));

const day = (offset) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(Date.now() + offset * 86_400_000);

const PAUSED = { ...real, paused: { since: day(-10), month: day(-10).slice(0, 7) } };

/** A day with a plan, one of its problems logged with a note that names the site. */
const PLANNED = structuredClone(real);
delete PLANNED.paused;
PLANNED.served[day(0)] = { review: ["20", "49"], new: ["207"] };
PLANNED.log.push({ date: day(0), id: "20", grade: "hard", note: "needed a hint, see LeetCode" });
PLANNED.cards["20"] = { ease: 2.5, lapses: 0, reps: 3, interval: 5, last: day(0), due: day(5) };

/** How many lines the map's boxes hold, counted without the page's parser. */
const ENTRIES = readGoCode("dsa_mind_map.md")
  .split("```mermaid")
  .slice(2) // the text before the first map, and the overview
  .flatMap((map) => [...map.matchAll(/\["`\*\*.+\*\*\n([^`]*)`"\]/g)])
  .reduce((n, [, lines]) => n + lines.split("\n").length, 0);

// --- what the checks share ---

const TABS = ["#coding", "#design", "#learning", "#map"];

const mapReady = (page) =>
  page.until(() => !!document.querySelector(".mm .node") && document.fonts.status === "loaded");

const hidesSiteName = (page) => page.run(() => !/leetcode/i.test(document.title + document.body.innerText));

const fitsAcross = (page) => page.run(() => document.documentElement.scrollWidth <= innerWidth);

/** Whether the rail's highlight comes to rest on the current tab. It slides there, and moves again when the fonts load. */
const marksTab = (page) =>
  page.run(async () => {
    for (let i = 0; i < 40; i++) {
      const tab = document.querySelector('.tabs [aria-current="page"]').getBoundingClientRect();
      const mark = document.querySelector(".hl").getBoundingClientRect();
      if (["left", "top", "width", "height"].every((side) => Math.abs(tab[side] - mark[side]) < 1)) return true;
      await new Promise((done) => setTimeout(done, 50));
    }
    return false;
  });

/** Clicks a tab, waits for its view, and says where its title is. */
async function switchTo(page, hash) {
  await page.run((hash) => {
    [...document.querySelectorAll(".tabs a")].find((a) => a.getAttribute("href").startsWith(hash)).click();
  }, hash);
  // The Design tab's code loads the first time it opens.
  await page.until((hash) => location.hash.startsWith(hash) && !!document.querySelector(".view:not(.off) h1"), hash);
  return page.run(async () => {
    await new Promise((done) => setTimeout(done, 150)); // the scroll position comes back
    const title = document.querySelector(".view:not(.off) h1");
    const { left, top } = title.getBoundingClientRect();
    return { title: title.textContent, left: Math.round(left), top: Math.round(top + scrollY) };
  });
}

/** Finds a problem with the search box and opens it. */
async function find(page, text) {
  await page.run(() => {
    const input = document.querySelector(".find input");
    input.focus();
    input.select();
  });
  await page.type(text);
  await page.press("Enter");
  await page.until(() => !!document.querySelector(".found"));
}

async function showCode(page) {
  await page.run(() => document.querySelector(".found button[aria-controls]").click());
  await page.until(() => !!document.querySelector(".found .shiki"));
}

// --- the Mind Map tab: every node ---

/**
 * Runs in the page. Clicks every node, depth first, and lists what went wrong:
 * a tree node that moved, an outline row that jumped from under the finger,
 * text that wrapped or was cut off, details that didn't open on screen.
 */
async function openEveryNode() {
  const wrong = [];
  const shaded = new Set();
  let entries = 0;
  const $ = (selector) => document.querySelector(selector);
  const isOpen = (node) => node.matches('[aria-expanded="true"], [aria-pressed="true"]');
  const isTree = !!$(".tree");
  const lines = (label) => {
    const text = document.createRange();
    text.selectNodeContents(label);
    return text.getClientRects().length; // one per line
  };

  const visit = async (parent) => {
    for (let i = 0; ; i++) {
      const path = [...parent, i];
      const id = path.join(".");
      const find = () => $(`[data-path="${id}"]`);
      let node = find();
      if (!node) return;

      // A technique with one problem has opened it already.
      if (!isOpen(node)) node.scrollIntoView({ block: "center", behavior: "instant" });
      const before = node.getBoundingClientRect().top;
      const beforeOnPage = before + scrollY;
      if (!isOpen(node)) {
        node.click();
        await new Promise((done) => setTimeout(done)); // let React render
      }
      node = find();
      if (!node || !isOpen(node)) {
        wrong.push(`${id} did not open`);
        continue;
      }

      const { top, bottom } = node.getBoundingClientRect();
      const details = $(".found")?.getBoundingClientRect();
      const atPageEnd = scrollY <= 1 || scrollY >= document.documentElement.scrollHeight - innerHeight - 1;
      if (isTree) {
        if (Math.abs(top + scrollY - beforeOnPage) > 1) wrong.push(`${id} moved`);
        const curves = document.querySelectorAll(".tree path").length;
        if (curves !== document.querySelectorAll(".tree .node").length) wrong.push(`${id} left a node without its curve`);
      } else if (details) {
        if (top < 0 || bottom > innerHeight) wrong.push(`${id} went off screen`);
      } else if (Math.abs(top - before) > 1 && !atPageEnd) {
        wrong.push(`${id} jumped`);
      }
      const wrapped = [...node.querySelectorAll(".c, .n")].some((label) => lines(label) > 1);
      if (wrapped || node.scrollWidth > node.clientWidth + 1) wrong.push(`${id} wraps or is cut off`);
      if (document.documentElement.scrollWidth > innerWidth) wrong.push(`${id} makes the page scroll sideways`);
      if (document.querySelectorAll('.node[aria-pressed="true"]').length > 1) wrong.push(`${id} is not the only one open`);

      if (path.length < 4) {
        await visit(path);
        continue;
      }
      entries++;
      if (!details) {
        wrong.push(`${id} shows no details`);
        continue;
      }
      if (details.top < 0 || details.bottom > innerHeight + 1) wrong.push(`${id} has its details off screen`);
      const number = node.querySelector(".n");
      if (!number) continue; // not a numbered problem, so nothing links it
      const problem = number.textContent;
      if (!$(".found h2").textContent.startsWith(`${problem}. `)) wrong.push(`${id} shows another problem's title`);
      const unsolved = node.textContent.includes("○"); // the map's mark for a problem not solved yet
      const solved = /^(Show code|My solution)/.test($(".found .row").textContent);
      if (solved === unsolved) wrong.push(`${id} ${solved ? "is marked ○ but has a solution" : "has no solution"}`);
      if (number.matches(".ink")) shaded.add(problem);
    }
  };
  await visit([]);
  return { isTree, entries, wrong, shaded: [...shaded].sort() };
}

async function everyNode(ok) {
  const { url } = await serve(NEW, { state: real });
  const logged = Object.keys(real.cards).sort();
  const sizes = [
    ["1400", 1400, 900, true],
    ["1280 dark", 1280, 720, true, { dark: true }],
    ["1080", 1080, 800, true],
    ["900", 900, 800, false],
    ["390 phone", 390, 844, false, { phone: true }],
  ];
  await Promise.all(
    sizes.map(async ([name, width, height, tree, options]) => {
      const page = await chrome.newPage(width, height, options);
      await page.open(`${url}#map`);
      await mapReady(page);
      const { isTree, entries, wrong, shaded } = await page.run(openEveryNode);
      ok(`${name}: is ${tree ? "a tree" : "an outline"}`, isTree === tree);
      ok(`${name}: opens every entry`, entries === ENTRIES, `${entries} of ${ENTRIES}`);
      ok(`${name}: nothing out of place`, wrong.length === 0, `${wrong.length}: ${wrong.slice(0, 5).join(", ")}`);
      ok(`${name}: shades the logged problems`, String(shaded) === String(logged), `${shaded} instead of ${logged}`);
      ok(`${name}: hides the site's name`, await hidesSiteName(page));
      ok(`${name}: no errors`, page.errors.length === 0, page.errors[0]);
    }),
  );
}

// --- the Mind Map tab: search, code, switching tabs ---

async function search(ok) {
  const { url, asked } = await serve(NEW, { state: real });
  const page = await chrome.newPage(1280, 800);
  await page.open(`${url}#map`);
  await mapReady(page);
  const early = asked.filter((path) => /highlight|Design|[Ll]earning|^notes\/|\.(go|py|rs)$/.test(path));
  ok("loads no code, highlighter, design or notes before a click", early.length === 0, String(early));

  const hits = () => page.run(() => document.querySelector(".hits")?.innerText ?? "");
  const link = () => page.run(() => document.querySelector(".found a.btn").href);
  const shows = (number) =>
    page.run((n) => document.querySelector(".found h2").textContent.startsWith(`${n}. `), number);

  await page.click(".find input");
  await page.type("215");
  ok("finds a problem by its number", (await hits()).startsWith("215"), await hits());
  await page.shoot("search");
  await page.press("Enter");
  await page.until(() => !!document.querySelector(".found"));
  const after = await page.run(() => ({
    focusOpen: document.activeElement.matches('.node[aria-pressed="true"]'),
    closed: !document.querySelector(".hits") && document.querySelector(".find input").value === "",
  }));
  ok("Enter opens the first hit", (await shows(215)) && after.focusOpen && after.closed, JSON.stringify(after));

  // 215 is solved with a heap and with quickselect.
  const first = await link();
  await page.click(".jump");
  ok("the other technique links its own solution", (await shows(215)) && (await link()) !== first, await link());
  await showCode(page);
  ok("shows the solution's code", await page.run(() => /215/.test(document.querySelector(".found .shiki").innerText)));
  ok("fits with the code open", await fitsAcross(page));
  await page.shoot("code");

  for (const [text, expected] of [
    ["sliding", /^\s*sliding window\s+tag in /i],
    ["1", /\d+ more\. Keep typing\./],
    ["zzz", /^Nothing matches\.$/],
  ]) {
    await page.run(() => {
      const input = document.querySelector(".find input");
      input.focus();
      input.select();
    });
    await page.type(text);
    ok(`searching "${text}"`, expected.test((await hits()).trim()), await hits());
  }
  await page.press("Escape");
  ok("Escape closes the hits", (await hits()) === "");
  await page.type("z");
  ok("typing opens them again", (await hits()) !== "");
  await page.click("h1");
  ok("a click elsewhere closes them", (await hits()) === "");

  const place = () =>
    page.run(() => {
      scrollTo(0, Math.max(scrollY, 100));
      return JSON.stringify([scrollY, document.querySelector(".mm").innerText]);
    });
  const before = await place();
  const titles = [];
  for (const hash of TABS) titles.push(await switchTo(page, hash));
  ok("the tabs open their views", titles.map((t) => t.title).join() === "Daily Practice,Designs,Learning,Mind Map", JSON.stringify(titles));
  ok("every title is at the same place", new Set(titles.map((t) => `${t.left} ${t.top}`)).size === 1, JSON.stringify(titles));
  ok("the map is as it was left", (await place()) === before);
  ok("the highlight is on its tab", await marksTab(page));
  ok("hides the site's name on every tab", await hidesSiteName(page));

  await page.resize(700, 800);
  await page.until(() => !!document.querySelector(".outline"));
  ok("narrowed: the problem stays open", await page.run(() => !!document.querySelector(".outline .found")));
  ok("narrowed: the highlight is on its tab", await marksTab(page));
  await page.resize(1280, 800);
  await page.until(() => !!document.querySelector(".tree"));
  ok("widened: the problem stays open", await page.run(() => !!document.querySelector(".mm > .found")));
  ok("no errors", page.errors.length === 0, page.errors[0]);
}

// --- phones ---

async function phones(ok) {
  const { url } = await serve(NEW, { state: real });
  await Promise.all(
    [390, 360, 320].map(async (width) => {
      const page = await chrome.newPage(width, 844, { phone: true, dark: width === 360 });
      await page.open(`${url}#map`);
      await mapReady(page);
      const railFits = await page.run(() => {
        const rail = document.querySelector(".rail");
        const tabs = [...document.querySelectorAll(".tabs a")];
        return rail.scrollWidth <= rail.clientWidth && tabs.every((a) => a.scrollWidth <= a.clientWidth + 1);
      });
      ok(`${width}: the tabs fit`, railFits);
      ok(`${width}: the highlight is on its tab`, await marksTab(page));
      ok(`${width}: fits across`, await fitsAcross(page));

      await find(page, "437");
      const onScreen = await page.run(() => {
        const { top, bottom } = document.querySelector(".found").getBoundingClientRect();
        return top > 0 && bottom < innerHeight;
      });
      ok(`${width}: a found problem is on screen`, onScreen);
      await showCode(page);
      ok(`${width}: fits across with the code open`, await fitsAcross(page));
      await page.shoot(`phone-${width}`);

      const scrolled = () => page.run(() => scrollY);
      const before = await scrolled();
      await switchTo(page, "#coding");
      await switchTo(page, "#map");
      const codeOpen = await page.run(() => !!document.querySelector(".outline .found .shiki"));
      ok(`${width}: the map is as it was left`, codeOpen && (await scrolled()) === before);
      ok(`${width}: no errors`, page.errors.length === 0, page.errors[0]);
    }),
  );
}

// --- the Learning tab and the knowledge map ---

const learnReady = (page) =>
  page.until(() => !!document.querySelector(".learn h1") && document.fonts.status === "loaded");

/**
 * Runs in the page. Follows every link of the Learning tab and the knowledge
 * map, and lists the ones that lead nowhere, miss their section, or open a
 * page that scrolls sideways or shows the site's name.
 */
async function followEveryLink() {
  const wrong = [];
  const seen = new Set();
  const settle = () => new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
  const shown = () => document.querySelector(".view:not(.off)");
  const links = () => [...shown().querySelectorAll('a[href^="#learning"]')].map((a) => a.getAttribute("href"));

  // The map shows one branch at a time, so open each to collect its links.
  location.hash = "#map/topics";
  for (let i = 0; i < 100 && !document.querySelector(".map:not(.off) .mm .node"); i++) await new Promise((done) => setTimeout(done, 50));
  const fromMap = new Set();
  const visit = async (parent) => {
    links().forEach((href) => fromMap.add(href));
    for (let i = 0; ; i++) {
      const id = [...parent, i].join(".");
      const find = () => document.querySelector(`.map:not(.off) [data-path="${id}"]`);
      if (!find()) return;
      if (find().getAttribute("aria-expanded") !== "true") find().click();
      await settle();
      if (document.documentElement.scrollWidth > innerWidth) wrong.push(`map ${id} makes the page scroll sideways`);
      // A chapter without sections is a link, so the nodes after it have no path in a row.
      await visit([...parent, i]);
    }
  };
  await visit([]);

  const todo = ["#learning", ...fromMap];
  while (todo.length) {
    const href = todo.pop();
    if (seen.has(href)) continue;
    seen.add(href);
    location.hash = href;
    await settle();
    await settle();
    const title = shown().querySelector("h1")?.textContent;
    if (!title || title === "Not found") wrong.push(`${href} leads nowhere`);
    if (document.documentElement.scrollWidth > innerWidth) wrong.push(`${href} makes the page scroll sideways`);
    if (/leetcode/i.test(shown().innerText)) wrong.push(`${href} shows the site's name`);
    const [, book, page, section] = href.split("/");
    // A section of a book's first page has no chapter in its address.
    const at = book === "plan" ? page : (section ?? (document.getElementById(`s-${page}`) ? page : ""));
    if (at) {
      const heading = document.getElementById(`s-${at}`)?.querySelector("h2");
      const strip = document.querySelector(".learn .bar, .learn .steps");
      const over = strip && (strip.className === "bar" || getComputedStyle(strip).display === "flex");
      const covered = over ? strip.getBoundingClientRect().bottom : 0;
      const top = heading?.getBoundingClientRect().top;
      const atPageEnd = scrollY >= document.documentElement.scrollHeight - innerHeight - 1;
      if (!heading) wrong.push(`${href} has no such section`);
      else if (top < covered - 1 || (top > covered + 40 && !atPageEnd)) wrong.push(`${href} opens with its heading at ${Math.round(top)}`);
    } else if (scrollY > 0 && page) wrong.push(`${href} doesn't open at its top`);
    todo.push(...links());
  }
  return { wrong, pages: new Set([...seen].map((h) => h.split("/").slice(0, 3).join("/"))).size, topics: fromMap.size };
}

/** Every chapter of the books notes/books.md lists, with its page and file. */
const bookFiles = () =>
  [...readGoCode("notes/books.md").matchAll(/^- \[([^\]]+)\]\((\S+\/)README\.md\)/gm)].flatMap(([, name, folder]) =>
    [...readGoCode(`notes/${folder}README.md`).matchAll(/\((\d+_\w+\.md)\)/g)].map(([, file]) => ({
      file: `notes/${folder}${file}`,
      hash: `#learning/${name.toLowerCase()}/${file.replace(/^\d+_|\.md$/g, "")}`,
    })),
  );

async function learning(ok) {
  const { url, asked, missing } = await serve(NEW, { state: real });
  const files = bookFiles().length;
  await Promise.all(
    [
      ["1280", 1280, 900],
      ["900 dark", 900, 800, { dark: true }],
      ["390 phone", 390, 844, { phone: true }],
      ["320 phone", 320, 700, { phone: true }],
    ].map(async ([name, width, height, options]) => {
      const page = await chrome.newPage(width, height, options);
      await page.open(`${url}#learning`);
      await learnReady(page);
      const shot = `learning-${name.replace(" ", "-")}`;
      await page.shoot(shot);
      await page.run(() => document.querySelector('section[aria-label="Papers"]').scrollIntoView({ behavior: "instant" }));
      await page.shoot(`${shot}-papers`);
      const { wrong, pages, topics } = await page.run(followEveryLink);
      ok(`${name}: every link leads to its place`, wrong.length === 0, `${wrong.length}: ${wrong.slice(0, 5).join(", ")}`);
      ok(`${name}: reaches every chapter`, pages > files && topics > files, `${pages} pages, ${topics} topics`);
      ok(`${name}: no errors`, page.errors.length === 0, page.errors[0]);
      await page.run(() => (location.hash = "#learning/kubernetes"));
      await page.until(() => /use to build/.test(document.querySelector(".learn h1").textContent));
      await page.shoot(`${shot}-book`);
      await page.run(() => (location.hash = "#learning/kubernetes/debugging"));
      await page.until(() => /Debugging/.test(document.querySelector(".learn h1").textContent));
      await page.shoot(`${shot}-chapter`);
      await page.run(() => (location.hash = "#learning/inference/production"));
      await page.until(() => /production/.test(document.querySelector(".learn h1").textContent));
      await page.shoot(`${shot}-table`);
      await page.run(() => (location.hash = "#learning/papers/orca"));
      await page.until(() => /Orca/.test(document.querySelector(".learn h1").textContent));
      await page.shoot(`${shot}-paper`);
      await page.run(() => (location.hash = "#map/topics"));
      await page.until(() => !!document.querySelector(".map:not(.off) .mm .node"));
      await page.shoot(`${shot}-map`);
    }),
  );
  ok("reads the notes from GoCode", asked.some((path) => path.endsWith("kubernetes/README.md")));

  // Away and back: the chapter, its place and the open branches stay.
  const page = await chrome.newPage(1280, 800);
  await page.open(`${url}#learning/kubernetes/pod_resources/pid-1-and-signals`);
  await learnReady(page);
  const top = () => page.run(() => Math.round(document.getElementById("s-pid-1-and-signals").getBoundingClientRect().top));
  ok("a link to a section opens there", Math.abs((await top()) - 16) < 2, await top());
  const current = () => page.run(() => document.querySelector('.contents [aria-current="location"]')?.textContent);
  await page.run(() => document.querySelector(".learn").dispatchEvent(new WheelEvent("wheel", { bubbles: true })));
  await page.run(() => scrollBy({ top: 300, behavior: "instant" }));
  const before = await page.run(() => scrollY);
  await switchTo(page, "#coding");
  await switchTo(page, "#learning");
  ok("the Learning tab comes back to the same place", (await page.run(() => scrollY)) === before, `${await page.run(() => scrollY)} instead of ${before}`);
  ok("the list of sections follows", !!(await current()), await current());
  await switchTo(page, "#learning");
  await page.until(() => location.hash === "#learning");
  ok("pressed again, it opens the shelf", await page.run(() => document.querySelector(".learn h1").textContent === "Learning"));
  ok("the highlight is on its tab", await marksTab(page));

  // Every paper is on the shelf, under a heading of its own and not among the books.
  const papers = bookFiles().flatMap((f) => (f.hash.startsWith("#learning/papers/") ? f.hash : []));
  const listed = await page.run(() => [...document.querySelectorAll('section[aria-label="Papers"] .toc a')].map((a) => a.getAttribute("href")));
  ok("the shelf lists the papers next to the books", papers.length > 0 && papers.join() === listed.join(), listed.join());

  ok(
    "the shelf offers to go on reading",
    await page.run(() => document.querySelector('.shelf .btn[href="#learning/kubernetes/pod_resources"]')?.textContent === "Continue: 2. Pods and resources"),
  );

  await page.run(() => (location.hash = "#map/topics"));
  const node = '.map:not(.off) .mm a.node:not(.whole)';
  await page.until((n) => !!document.querySelector(n), node);
  const open = () => page.run(() => document.querySelector(".map:not(.off) .mm").innerText);
  const was = await open();
  const target = await page.run((n) => document.querySelector(n).textContent.replace("→", ""), node);
  await page.click(node);
  await page.until((t) => [...document.querySelectorAll(".learn h2")].some((h) => h.textContent === t && h.getBoundingClientRect().top < 40), target);
  ok("a node opens its section", true);
  const back = await switchTo(page, "#map");
  ok("the Mind Map tab opens on the knowledge map again", back.title === "Mind Map" && (await open()) === was);
  await page.click(".map:not(.off) .find input");
  await page.type("fragment");
  await page.press("Enter");
  await page.until(() => location.hash === "#learning/kubernetes/scheduling_gpu/fragmentation");
  ok("search opens a topic", true);
  await page.run(() => (location.hash = "#map"));
  await page.until(() => /^DSA/.test(document.querySelector(".map:not(.off) .root")?.textContent ?? ""));
  ok("the switch shows the problem map", await page.run(() => document.querySelector(".map:not(.off) .seg [aria-current]").textContent === "Problems"));
  ok("no errors on the way", page.errors.length === 0, page.errors[0]);

  await Promise.all([ebook(ok, url), ebookOnPhone(ok, url)]);

  missing.add("notes/interview_prep/ai_engineer_prep_plan.md");
  const planless = await chrome.newPage(1280, 800);
  await planless.open(`${url}#learning`);
  await learnReady(planless);
  ok("works without the plan", await planless.run(() => !document.querySelector(".now") && document.querySelectorAll(".shelf li").length === 2));
  missing.add("notes/books.md");
  const bare = await chrome.newPage(1280, 800);
  await bare.open(`${url}#learning`);
  await bare.until(() => /Could not load/.test(document.querySelector(".view:not(.off)")?.innerText ?? ""));
  missing.clear();
  await bare.run(() => document.querySelector(".view:not(.off) button").click());
  await learnReady(bare); // throws if trying again doesn't bring the notes
  ok("trying again brings the notes", true);
}

const h1 = (page) => page.run(() => document.querySelector(".learn h1").textContent);
const atHash = (page, hash) => page.until((h) => location.hash === h, hash);

/** Answers the open chapter's quiz with every first option, and returns how many questions it had. */
const answerQuiz = (page) =>
  page.run(async () => {
    const settle = () => new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
    const button = (text) => [...document.querySelectorAll(".quiz button")].find((b) => b.textContent.startsWith(text));
    (button("Start") ?? button("Try again")).click();
    await settle();
    let asked = 0;
    while (document.querySelector(".quiz form, form.quiz")) {
      asked++;
      if (!document.querySelector(".quiz .go").disabled) return -1; // nothing is chosen yet
      document.querySelector(".quiz input").click();
      await settle();
      document.querySelector(".quiz .go").click();
      await settle();
    }
    return asked;
  });

/** Every chapter's quiz, the keys and the search, on a wide screen. */
async function ebook(ok, url) {
  const page = await chrome.newPage(1280, 800);
  await page.open(`${url}#learning/kubernetes`);
  await learnReady(page);
  const turn = async (key, title) => {
    await page.press(key);
    await page.until((t) => document.querySelector(".learn h1").textContent === t, title);
  };
  await turn("ArrowRight", "1. The control loop");
  await turn("ArrowRight", "2. Pods and resources");
  await turn("ArrowLeft", "1. The control loop");
  ok("the arrow keys turn the pages", true);

  const wrong = [];
  for (const { file, hash } of bookFiles()) {
    const written = readGoCode(file).match(/^\*\*\d+\. .*\*\*$/gm)?.length ?? 0;
    await page.run((h) => (location.hash = h), hash);
    await page.until((h) => document.querySelector('.contents [aria-current="page"]')?.getAttribute("href") === h && !!document.querySelector(".quiz"), hash);
    const asked = await answerQuiz(page);
    if (!written || asked !== written) wrong.push(`${file} has ${written} questions and asks ${asked}`);
  }
  ok("every chapter has a quiz, and asks all of it", wrong.length === 0, wrong.join(", "));
  await page.run(() => (location.hash = "#learning/kubernetes/networking/quiz"));
  await page.until(() => document.querySelector('.contents [aria-current="location"]')?.textContent === "5.7Quiz");
  ok("the contents mark the section a link opened", true);
  await page.run(() => (location.hash = "#learning/kubernetes/operations"));
  await page.until(() => /^11/.test(document.querySelector(".learn h1").textContent));
  await answerQuiz(page);
  const text = () => page.run(() => document.querySelector(".quiz").innerText);
  ok("the quiz ends with the score", /^\d of \d right\./.test(await text()) && !/Right answer/.test(await text()), await text());
  await page.run(() => [...document.querySelectorAll(".quiz button")].find((b) => b.textContent === "See the answers").click());
  await page.until(() => /Right answer/.test(document.querySelector(".quiz").innerText));
  await page.run(() => document.querySelector(".quiz").scrollIntoView());
  await page.shoot("learning-quiz-answers");

  await page.run(() => document.activeElement.blur());
  await page.press("/");
  await page.until(() => document.activeElement.matches(".contents input"));
  await page.type("sigterm");
  await page.until(() => document.querySelectorAll(".found-in mark").length > 0);
  await page.shoot("learning-search");
  await page.press("ArrowRight");
  ok("the arrow keys stay in the search field", (await h1(page)).startsWith("11."), await h1(page));
  const best = await page.run(() => document.querySelector(".found-in a").getAttribute("href"));
  await page.press("Enter");
  await atHash(page, best);
  await page.press("Escape");
  await page.until(() => !!document.querySelector('.contents [aria-current="page"]'));
  ok("search opens a section, and Escape brings the contents back", true);

  await page.run(() => document.querySelector(".contents .head button").click());
  await page.until(() => !document.querySelector(".contents") && !!document.querySelector(".bar"));
  await page.shoot("learning-no-contents");
  await page.run(() => document.querySelector(".bar button").click());
  await page.until(() => !!document.querySelector(".contents"));
  ok("the contents hide and come back", true);
  ok("the ebook: no errors", page.errors.length === 0, page.errors[0]);
}

async function ebookOnPhone(ok, url) {
  const page = await chrome.newPage(390, 844, { phone: true });
  await page.open(`${url}#learning/kubernetes/debugging`);
  await learnReady(page);
  const drawer = () => page.run(() => !!document.querySelector(".drawer[open]"));
  ok("phone: the contents start closed", !(await drawer()));
  await page.run(() => document.querySelector(".bar button").click());
  await page.until(() => !!document.querySelector(".drawer[open]"));
  await page.run(() => new Promise((done) => setTimeout(done, 250)));
  ok("phone: the contents fit", await page.run(() => document.querySelector(".drawer").scrollWidth <= document.querySelector(".drawer").clientWidth));
  await page.shoot("learning-phone-contents");
  await page.run(() => document.querySelector('.drawer a[href="#learning/kubernetes/networking"]').click());
  await page.until(() => !document.querySelector(".drawer") && /Networking/.test(document.querySelector(".learn h1").textContent));
  ok("phone: a chapter opens and the contents close", (await h1(page)) === "5. Networking", await h1(page));
  await page.run(() => document.querySelector(".quiz button").click());
  await page.until(() => !!document.querySelector("form.quiz"));
  await page.run(() => document.querySelector("form.quiz").scrollIntoView({ block: "center" }));
  await page.shoot("learning-phone-quiz");
  ok("phone: the quiz fits", await fitsAcross(page));
  ok("phone: no errors", page.errors.length === 0, page.errors[0]);
}

// --- a direct link, and files that don't arrive ---

async function arrivals(ok) {
  const { url, missing } = await serve(NEW, { state: real });

  const linked = await chrome.newPage(1280, 800);
  await linked.open(`${url}#design/${DESIGN}`);
  await linked.until(() => !!document.querySelector(".design") && document.fonts.status === "loaded");
  await linked.shoot("design");
  await switchTo(linked, "#coding");
  const back = await linked.run(() => document.querySelectorAll(".tabs a")[1].getAttribute("href"));
  ok("the Design tab remembers a design opened by its link", back === `#design/${DESIGN}`, back);

  missing.add("dsa_mind_map.md");
  const mapless = await chrome.newPage(1280, 800);
  await mapless.open(`${url}#map`);
  await mapless.until(() => /Could not load/.test(document.querySelector(".view:not(.off)")?.innerText ?? ""));
  ok("the Coding tab works without the map", await mapless.run(() => !!document.querySelector(".view.off .board")));
  missing.clear();
  await mapless.run(() => document.querySelector(".view:not(.off) button").click());
  await mapReady(mapless); // throws if trying again doesn't bring the map

  missing.add("README.md");
  const bare = await chrome.newPage(1280, 800);
  await bare.open(`${url}#map`);
  await mapReady(bare);
  await find(bare, "56");
  ok("the map works without the README", await bare.run(() => /^56\. \S/.test(document.querySelector(".found h2").textContent)));
}

// --- the Coding tab, next to the other build's ---

async function codingTab(ok) {
  for (const [name, state, width] of [
    ["paused, 1280", PAUSED, 1280],
    ["with a plan, 1280", PLANNED, 1280],
    ["with a plan, 390", PLANNED, 390],
  ]) {
    const seen = await Promise.all(
      [OLD, NEW].map(async (dist) => {
        const { url } = await serve(dist, { state });
        const page = await chrome.newPage(width, 900, { phone: width < 500 });
        await page.open(url);
        await page.until(() => !!document.querySelector(".board") && document.fonts.status === "loaded");
        if (state === PLANNED) {
          await page.run(() => document.querySelector(".item button[aria-controls]").click());
          await page.until(() => !!document.querySelector(".shiki"));
          await page.run(() => document.querySelector(".g.good").click());
        }
        if (dist === NEW) {
          ok(`${name}: hides the site's name`, await hidesSiteName(page));
          ok(`${name}: fits across`, await fitsAcross(page));
          ok(`${name}: no errors`, page.errors.length === 0, page.errors[0]);
          await page.shoot(`coding-${name.replace(/\W+/g, "-")}`);
        }
        return page.run(() =>
          [...document.querySelector(".view").querySelectorAll("*")].map((el) => {
            const { width, height, left } = el.getBoundingClientRect();
            const text = [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.data).join("");
            const tag = el.cloneNode(false).outerHTML.replace(/_r_\w+_/g, "id"); // React numbers its ids
            return { html: `${tag} ${text}`, box: [width, height, left] };
          }),
        );
      }),
    );
    // The same text can measure 1/64 px wider from one page to the next.
    const differs = (a, b) => a?.html !== b?.html || a.box.some((side, k) => Math.abs(side - b.box[k]) > 0.5);
    const [was, now] = seen;
    const at = [...(was.length > now.length ? was : now).keys()].find((i) => differs(was[i], now[i]));
    const show = (el) => (el ? `${el.html} ${el.box}` : "nothing");
    ok(`${name}: same as in ${against}`, at === undefined, `fine if you meant it: ${show(was[at])} is now ${show(now[at])}`);
  }
}

// --- a problem logged today and one due, up close ---

async function shading(ok) {
  const { url } = await serve(NEW, { state: PLANNED });
  await Promise.all(
    [
      ["map-dark", 1280, "49", { dark: true }],
      ["map-light", 1280, "20"],
      ["map-phone", 390, "20", { phone: true }],
    ].map(async ([name, width, problem, options]) => {
      const page = await chrome.newPage(width, 844, options);
      await page.open(`${url}#map`);
      await mapReady(page);
      await find(page, problem);
      ok(`${name}: shades ${problem}`, await page.run(() => !!document.querySelector('.leaf[aria-pressed="true"] .n.ink')));
      ok(`${name}: hides the site's name`, await hidesSiteName(page));
      await page.shoot(name);
    }),
  );
}

// --- run them ---

let failed = 0;

async function group(name, checks) {
  let passed = 0;
  const wrong = [];
  const ok = (what, holds, detail) => {
    if (holds) passed++;
    else wrong.push(detail ? `${what} (${detail})` : what);
  };
  try {
    await checks(ok);
  } catch (e) {
    wrong.push(`stopped: ${e.message}`);
  }
  failed += wrong.length;
  console.log(`${name}: ${passed} passed${wrong.length ? `, ${wrong.length} FAILED` : ""}`);
  for (const line of wrong) console.log(`  FAIL ${line}`);
}

await Promise.all([build(NEW), build(OLD, against)]);
mkdirSync(PROFILE);
chrome = await launch({ profile: PROFILE, shots: join(import.meta.dirname, "shots") });
await Promise.all([
  group("Map, every node", everyNode),
  group("Map, search and tabs", search),
  group("Phones", phones),
  group("Learning", learning),
  (async () => {
    await group("Links and missing files", arrivals);
    await group("Coding tab", codingTab);
    await group("Map, shading", shading);
  })(),
]);
await chrome.close();
console.log(failed ? `${failed} checks failed.` : "All passed. Now look at browser/shots/.");
process.exit(failed ? 1 : 0);
