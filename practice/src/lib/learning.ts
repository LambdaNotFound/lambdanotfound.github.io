// Turns the study notes in GoCode into the Learning tab's books and weekly
// plan, and their headings into the knowledge map. Pure, like practice.ts, so
// Vitest covers it. The page loads this module the first time the Learning tab
// or the knowledge map opens.
//
// notes/books.md lists the books, one link each: "- [Kubernetes](<path>)". A
// book is a folder, and the link goes to its README. The README lists the
// parts ("## Part 1: The core model") and under each the chapters ("1.
// [Title](01_file.md): note"); its other "## " headings are the book's
// introduction. A chapter's "## " headings are its sections, and "## Quiz" is
// its quiz (see parseQuiz). A link to any other file is a book in one file:
// "## 3. Title" is a chapter, "### " a section, and the list at the top names
// the parts ("- **One GPU:** Parts 1 to 5."). The plan is one section of its
// file, "## 12-week plan", with a table of weeks.

import { WHOLE, type MapNode } from "./mindmap";
import { daysBetween, sourceUrl } from "./practice";
import { joinPath, parseBlocks, type Block } from "./rfc";
import { maskSiteName } from "./snippet";

export const BOOKS = "notes/books.md";
export const PLAN = "notes/interview_prep/ai_engineer_prep_plan.md";
/** The book whose chapters the plan's "K8s" column numbers. */
const PLANNED = "kubernetes";

export type Prose = Block | { kind: "details"; summary: string; body: Block[] };

export interface Section {
  id: string; // the heading's anchor on GitHub, or "week-4"
  title: string;
  body: Prose[];
  /** What the list of sections calls it, when that isn't its title. */
  short?: string;
  /** The words to search in. */
  text?: string;
  quiz?: Question[];
}

export interface Question {
  ask: string;
  options: string[];
  right: number[]; // indexes of options
  why: Block[];
}

export interface Chapter {
  page: string; // "kubernetes/debugging", the hash after "#learning/"
  no: string; // "" for an appendix
  title: string;
  note: string;
  source: string; // on GitHub
  intro: Prose[];
  text?: string; // the intro's words, to search in
  sections: Section[];
  week?: number;
}

export interface Part {
  title: string;
  chapters: Chapter[];
}

export interface Book {
  id: string; // "kubernetes", also its first page
  short: string;
  title: string;
  /** The first page: the main idea, then the README's other sections. */
  home: Chapter;
  parts: Part[];
}

export interface Week {
  no: number;
  dates: string;
  title: string;
  chapters: string[]; // the Kubernetes chapters' numbers
}

export interface Plan {
  title: string;
  source: string;
  start: string; // the first Monday, YYYY-MM-DD
  intro: Prose[];
  weeks: Week[];
  sections: Section[];
}

export interface Learning {
  books: Book[];
  plan?: Plan;
}

// --- reading Markdown ---

/** The heading's anchor on GitHub. */
export const anchor = (heading: string) =>
  plain(heading)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .trim()
    .replace(/\s/g, "-");

const plain = (s: string) => s.replace(/`|\*\*/g, "");

interface Piece {
  title: string; // "" for the text before the first heading
  text: string;
}

/** Cuts text at its headings of one level, leaving code blocks whole. */
function split(md: string, mark: "##" | "###"): Piece[] {
  const out = [{ title: "", lines: [] as string[] }];
  let inCode = false;
  for (const line of md.split("\n")) {
    if (/^\s*```/.test(line)) inCode = !inCode;
    if (!inCode && line.startsWith(`${mark} `)) out.push({ title: line.slice(mark.length).trim(), lines: [] });
    else out.at(-1)!.lines.push(line);
  }
  return out.map(({ title, lines }) => ({ title, text: lines.join("\n").trim() }));
}

/** Blocks, with each <details> as one of them. */
export function parseProse(text: string): Prose[] {
  const out: Prose[] = [];
  let rest = text;
  for (;;) {
    const m = /^<details>\s*<summary>(.*?)<\/summary>\n([\s\S]*?)^<\/details>$/m.exec(rest);
    if (!m) return [...out, ...parseBlocks(rest.split("\n"))];
    out.push(...parseBlocks(rest.slice(0, m.index).split("\n")));
    out.push({ kind: "details", summary: m[1], body: parseBlocks(m[2].split("\n")) });
    rest = rest.slice(m.index + m[0].length);
  }
}

/**
 * A chapter's quiz. On GitHub it reads as a list with the answer folded away:
 *
 *     **1. Who starts a pod?**
 *
 *     - A. The scheduler
 *     - B. The kubelet
 *
 *     <details>
 *     <summary>Answer</summary>
 *
 *     **B.** The scheduler only picks the node.
 *
 *     </details>
 *
 * "**A, C.**" is a question with two right answers. A question without an
 * answer among its options is left out.
 */
export function parseQuiz(text: string): Question[] {
  return text
    .split(/^(?=\*\*\d+\. )/m)
    .flatMap((piece) => {
      const ask = piece.match(/^\*\*\d+\. (.+)\*\*$/m)?.[1];
      const options = [...piece.matchAll(/^- ([A-Z])\. (.+)$/gm)];
      const [, letters, why] = piece.match(/<\/summary>\s*\*\*([A-Z](?:, [A-Z])*)\.\*\*\s*([\s\S]*?)\s*<\/details>/) ?? [];
      const right = (letters ?? "").split(", ").map((l) => options.findIndex((o) => o[1] === l));
      if (!ask || right.includes(-1)) return [];
      return [{ ask, options: options.map((o) => o[2]), right, why: parseBlocks(why.split("\n")) }];
    });
}

/** The words a reader sees, without the marks around them. */
const words = (md: string) =>
  md
    .replace(/^```mermaid\n[\s\S]*?^```$/gm, "")
    .replace(/^\s*```.*$|<\/?\w+>|^\|[-| ]+\|$|^\s*- /gm, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[`*|]/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** Hides the site's name, but leaves the addresses of links alone. */
const clean = (md: string) => md.replace(/\r\n?/g, "\n").replace(/(\]\([^)\s]*\))|[^\]]+|\]/g, (s, link) => link ?? maskSiteName(s));

// --- the books ---

/** A page before its links are turned into the page's own. */
interface Draft {
  path: string; // the file it is in
  anchor: string; // its heading, or "" for a whole file
  page: string;
  sections: string[];
}

interface Raw {
  path: string;
  text: string;
  sections: Piece[];
}

const DRILLS = ["Hands-on", "Quiz", "Check yourself", "Read next"];

/** The books notes/books.md lists, with the path of each one's first file. */
export const bookList = (md: string) =>
  [...md.matchAll(/^- \[([^\]]+)\]\(([^)\s]+\.md)\)/gm)].map(([, short, file]) => ({
    id: anchor(short),
    short,
    path: joinPath(BOOKS.replace(/[^/]+$/, ""), file),
  }));

const isFolder = (path: string) => path.endsWith("/README.md");

/** The files of a book's chapters, as its first file lists them. */
export const chapterPaths = (path: string, text: string) =>
  isFolder(path) ? chapterFiles(text).map((file) => path.replace(/[^/]+$/, file)) : [];

/** The chapter files a README lists. */
export const chapterFiles = (readme: string) => [...readme.matchAll(CHAPTER)].map((m) => m[3]);
const CHAPTER = /^(\d+)\. \[([^\]]+)\]\((\d+_\w+\.md)\)(?:: (.*))?$/gm;

const upper = (s: string) => s.slice(0, 1).toUpperCase() + s.slice(1);

/** The paragraph that starts "**The main idea:**". */
const mainIdea = (md: string) => md.split("\n\n").find((p) => p.startsWith("**The main idea:**")) ?? "";

/**
 * Everything the tab shows. `files` maps a path in GoCode to its text; a book
 * or a plan whose file is missing is left out, and so is a missing chapter.
 */
export function parseLearning(files: Map<string, string>): Learning {
  const texts = new Map([...files].map(([path, text]) => [path, clean(text)]));
  const pages: Draft[] = [];
  const raw = new Map<Chapter, Raw>();
  const chapter = (path: string, heading: string, page: string, [intro, ...sections]: Piece[], head: Pick<Chapter, "no" | "title" | "note">) => {
    const at = heading && anchor(heading);
    const made: Chapter = { page, ...head, title: plain(head.title), source: sourceUrl(path) + (at && `#${at}`), intro: [], sections: [] };
    pages.push({ path, anchor: at, page, sections: sections.map((s) => anchor(s.title)) });
    raw.set(made, { path, text: intro.text, sections });
    return made;
  };

  const books = bookList(texts.get(BOOKS) ?? "").flatMap(({ id, short, path }): Book[] => {
    const text = texts.get(path);
    if (!text) return [];
    const title = text.match(/^# (.*)$/m)?.[1] ?? short;
    const [top, ...rest] = split(text, "##");
    const parts = isFolder(path) ? folderParts(id, path, rest) : fileParts(id, path, top, rest);
    const more = isFolder(path) ? rest.filter((s) => !s.title.startsWith("Part ")) : [];
    const home = chapter(path, "", id, [{ title: "", text: mainIdea(top.text) }, ...more], { no: "", title: "Introduction", note: "" });
    return [{ id, short, title, home, parts }];
  });

  function folderParts(id: string, readme: string, pieces: Piece[]): Part[] {
    return pieces.flatMap(({ title, text }) => {
      const chapters = [...text.matchAll(CHAPTER)].flatMap(([, no, title, file, note = ""]) => {
        const path = readme.replace(/[^/]+$/, file);
        const md = texts.get(path);
        if (!md) return [];
        const page = `${id}/${file.replace(/^\d+_|\.md$/g, "")}`;
        return chapter(path, "", page, split(md.replace(/^# .*\n/, ""), "##"), { no, title, note: upper(note) });
      });
      return chapters.length ? [{ title: title.replace(/^Part \d+: /, ""), chapters }] : [];
    });
  }

  function fileParts(id: string, path: string, top: Piece, pieces: Piece[]): Part[] {
    const named = [...top.text.matchAll(/^- \*\*(.+?):\*\* Parts (\d+) to (\d+)\b/gm)];
    const parts: Part[] = (named.length ? named.map((m) => m[1]) : [""]).map((title) => ({ title, chapters: [] }));
    for (const { title, text } of pieces) {
      const [, no = "", name] = title.match(/^(?:(\d+)\. )?(.*)$/)!;
      const [, short, note = ""] = name.match(/^(.*?)(?:: (.*))?$/)!;
      // A heading without a number belongs to the last part.
      const at = named.findIndex((m) => no && Number(no) >= Number(m[2]) && Number(no) <= Number(m[3]));
      parts.at(at)!.chapters.push(
        chapter(path, title, `${id}/${anchor(short)}`, split(text, "###"), { no, title: short, note: upper(note) }),
      );
    }
    return parts;
  }

  // Every page is known now, so links between them can stay on the page.
  const own = (path: string, text: string) => ownLinks(text, path, pages);
  const prose = (path: string, text: string) => parseProse(own(path, text));
  const planned = books.filter((b) => b.id === PLANNED).flatMap(chaptersOf);
  const plan = texts.has(PLAN) ? parsePlan(texts.get(PLAN)!, prose, planned) : undefined;
  for (const [made, { path, text, sections }] of raw) {
    made.intro = prose(path, text);
    made.text = words(text);
    made.sections = sections.map((s) => {
      const quiz = s.title === "Quiz" ? parseQuiz(own(path, s.text)) : [];
      const about = { id: anchor(s.title), title: plain(s.title) };
      return quiz.length ? { ...about, body: [], quiz } : { ...about, body: prose(path, s.text), text: words(s.text) };
    });
    if (planned.includes(made)) made.week = plan?.weeks.find((w) => w.chapters.includes(made.no))?.no;
  }
  return { books, plan };
}

/** Points links at the page that shows their target, and any others at GitHub. */
function ownLinks(text: string, path: string, pages: Draft[]): string {
  return text.replace(/(\]\()([^)\s]+)(\))/g, (all, open: string, target: string, close: string) => {
    if (/^([a-z][a-z0-9+.-]*:|#learning)/i.test(target)) return all;
    const [rel, at = ""] = target.split("#");
    const file = rel ? joinPath(path.replace(/[^/]+$/, ""), rel) : path;
    return open + (pageOf(file, decodeURIComponent(at), pages) ?? sourceUrl(file) + (at && `#${at}`)) + close;
  });
}

function pageOf(file: string, at: string, pages: Draft[]): string | undefined {
  if (file === PLAN) return "#learning/plan";
  for (const p of pages) {
    if (p.path !== file) continue;
    if (p.anchor === at) return `#learning/${p.page}`;
    if (p.sections.includes(at)) return `#learning/${p.page}/${at}`;
  }
  return undefined;
}

// --- the weekly plan ---

/** The schedule and each week's work. The rest of the file stays on GitHub. */
function parsePlan(md: string, prose: (path: string, text: string) => Prose[], k8s: Chapter[]): Plan | undefined {
  const whole = split(md, "##").find((s) => /^\d+-week plan$/.test(s.title));
  if (!whole) return undefined;
  const pieces = split(whole.text, "###");
  const table = whole.text.match(/^\| Week \| Dates \|.*\n(?:\|.*(?:\n|$))*/m)?.[0].trimEnd() ?? "";
  const weeks = [...table.matchAll(/^\| (\d+) \|([^|]*)\|([^|]*)\|([^|]*)\|/gm)].map((m) => ({
    no: Number(m[1]),
    dates: m[2].trim(),
    title: m[3].trim(),
    chapters: m[4].match(/\d+/g) ?? [],
  }));
  const home = pieces.find((p) => table && p.text.includes(table));
  // A week has a heading of its own ("### Week 1, day by day"), or a line in
  // the list of weeks ("**Week 4: Rollouts**").
  const work = new Map<number, string>();
  for (const { title, text } of pieces) {
    const own = title.match(/^Week (\d+)\b/);
    if (own) work.set(Number(own[1]), text);
    for (const m of text.matchAll(/^\*\*Week (\d+): .*\*\*\n([\s\S]*?)(?=^\*\*Week |$(?![\s\S]))/gm)) work.set(Number(m[1]), m[2]);
  }
  const link = (no: string) => {
    const page = k8s.find((c) => c.no === no)?.page;
    return page ? `[${no}](#learning/${page})` : no;
  };
  const linked = table
    .replace(/^\| (\d+) \|/gm, "| [$1](#learning/plan/week-$1) |")
    .replace(/^(\| \[\d+\][^|]*(?:\|[^|]*){2}\|)([^|]*)/gm, (_all, before: string, chapters: string) => before + chapters.replace(/\d+/g, link));
  return {
    title: whole.title,
    source: sourceUrl(PLAN),
    start: whole.text.match(/\bStarts \w+ (\d{4}-\d\d-\d\d)/)?.[1] ?? "",
    intro: prose(PLAN, home?.text.split("\n\n", 1)[0] ?? ""),
    weeks,
    sections: [
      { id: "all", title: `All ${weeks.length} weeks`, short: "All weeks", body: prose(PLAN, linked) },
      ...weeks
        .filter((w) => work.has(w.no))
        .map((w) => ({ id: `week-${w.no}`, title: `Week ${w.no}: ${w.title}`, short: `Week ${w.no}`, body: prose(PLAN, work.get(w.no)!) })),
    ],
  };
}

/** The week of the plan to show on a day: the first before it starts, the last after it ends. */
export function weekOn(plan: Plan, today: string): { week: Week; when: "next" | "now" | "over" } | undefined {
  if (!plan.weeks.length || !plan.start) return undefined;
  const days = daysBetween(plan.start, today);
  const i = Math.floor(days / 7);
  const week = plan.weeks[Math.max(0, Math.min(plan.weeks.length - 1, i))];
  return { week, when: days < 0 ? "next" : i < plan.weeks.length ? "now" : "over" };
}

// --- finding a page ---

export const allChapters = (l: Learning) => l.books.flatMap(chaptersOf);
export const chaptersOf = (b: Book) => b.parts.flatMap((p) => p.chapters);
/** A book's pages in reading order. */
export const pagesOf = (b: Book) => [b.home, ...chaptersOf(b)];

export interface Hit {
  book: Book;
  chapter: Chapter;
  section?: Section; // none when the words are in the text before the first one
  href: string;
  /** The words around the first match. Every second piece is a match. */
  around: string[];
}

/** Sections that hold every word of the query, those of the open book first. */
export function searchBooks(l: Learning, query: string, open?: Book): Hit[] {
  const asked = [...new Set(query.toLowerCase().split(/\s+/).filter(Boolean))];
  if (!asked.length) return [];
  const found: { hit: Hit; score: number }[] = [];
  for (const book of l.books) {
    for (const chapter of pagesOf(book)) {
      const places: { section?: Section; title: string; text: string }[] = [
        { title: chapter.title, text: chapter.text ?? "" },
        ...chapter.sections.map((section) => ({ section, title: section.title, text: section.text ?? "" })),
      ];
      for (const { section, title, text } of places) {
        const all = `${title} ${text}`.toLowerCase();
        if (!asked.every((w) => all.includes(w))) continue;
        const inTitle = asked.filter((w) => title.toLowerCase().includes(w)).length;
        const times = asked.reduce((n, w) => n + Math.min(5, all.split(w).length - 1), 0);
        const href = `#learning/${chapter.page}${section ? `/${section.id}` : ""}`;
        found.push({
          hit: { book, chapter, section, href, around: around(text, asked) },
          score: (book === open ? 1000 : 0) + inTitle * 20 + times,
        });
      }
    }
  }
  return found.sort((a, b) => b.score - a.score).map((f) => f.hit);
}

function around(text: string, asked: string[]): string[] {
  const any = new RegExp(`(${asked.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi");
  const at = Math.max(0, text.search(any));
  const from = at < 40 ? 0 : text.indexOf(" ", at - 40) + 1;
  const piece = text.slice(from, from + 150);
  const whole = from + 150 >= text.length ? piece : `${piece.replace(/\s\S*$/, "")} …`;
  return `${from ? "… " : ""}${whole}`.split(any);
}

/** The knowledge map: book, part, chapter, section. Exercises and reading lists are left out. */
export function topicMap(l: Learning): MapNode {
  const leaf = (name: string, page: string, count = 1): MapNode => ({ name, count, kids: [], href: `#learning/${page}` });
  const branch = (name: string, kids: MapNode[]): MapNode => ({ name, kids, count: kids.reduce((n, k) => n + k.count, 0) });
  const topic = (c: Chapter) => {
    const name = c.no ? `${c.no}. ${c.title}` : c.title;
    const sections = c.sections.filter((s) => !DRILLS.includes(s.title));
    if (!sections.length) return leaf(name, c.page);
    return branch(name, [leaf(WHOLE, c.page, 0), ...sections.map((s) => leaf(s.title, `${c.page}/${s.id}`))]);
  };
  return branch(
    "Learn",
    l.books.map((b) => branch(b.short, b.parts.filter((p) => p.title !== "Practice").map((p) => branch(p.title, p.chapters.map(topic))))),
  );
}
