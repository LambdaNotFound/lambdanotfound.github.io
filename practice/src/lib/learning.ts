// Turns the study notes in GoCode's notes/interview_prep/ into the Learning
// tab's books and weekly plan, and their headings into the knowledge map.
// Pure, like practice.ts, so Vitest covers it. The page loads this module the
// first time the Learning tab or the knowledge map opens.
//
// The Kubernetes book is a folder: its README lists the parts ("## Part 1:
// The core model") and under each the chapters ("1. [Title](01_file.md):
// note"), and a chapter's "## " headings are its sections. The inference book
// is one file: "## 3. Title" is a chapter, "### " a section, and the list at
// the top names the parts ("- **One GPU:** Parts 1 to 5."). The plan is one
// section of its file, "## 12-week plan", with a table of weeks.

import { WHOLE, type MapNode } from "./mindmap";
import { daysBetween, sourceUrl } from "./practice";
import { joinPath, parseBlocks, type Block } from "./rfc";
import { maskSiteName } from "./snippet";

const PREP = "notes/interview_prep/";
export const K8S = `${PREP}kubernetes/`;
export const GUIDE = `${PREP}inference_infrastructure_guide.md`;
export const PLAN = `${PREP}ai_engineer_prep_plan.md`;

export type Prose = Block | { kind: "details"; summary: string; body: Block[] };

export interface Section {
  id: string; // the heading's anchor on GitHub, or "week-4"
  title: string;
  body: Prose[];
  /** What the list of sections calls it, when that isn't its title. */
  short?: string;
}

export interface Chapter {
  page: string; // "kubernetes/debugging", the hash after "#learning/"
  no: string; // "" for an appendix
  title: string;
  note: string;
  source: string; // on GitHub
  intro: Prose[];
  sections: Section[];
  week?: number;
}

export interface Part {
  title: string;
  chapters: Chapter[];
}

export interface Book {
  id: string; // "kubernetes"
  short: string;
  title: string;
  lead: Prose[];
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

/** Hides the site's name, but leaves the addresses of links alone. */
const clean = (md: string) => md.replace(/\r\n?/g, "\n").replace(/(\]\([^)\s]*\))|[^\]]+|\]/g, (s, link) => link ?? maskSiteName(s));

// --- the two books ---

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

const DRILLS = ["Hands-on", "Check yourself", "Read next"];

/** The chapter files the Kubernetes README lists. */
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

  const books: Book[] = [];
  const leads = new Map<Book, [string, string]>();

  const readme = texts.get(`${K8S}README.md`);
  if (readme) {
    const parts = split(readme, "##").flatMap(({ title, text }) => {
      const chapters = [...text.matchAll(CHAPTER)].flatMap(([, no, title, file, note = ""]) => {
        const md = texts.get(K8S + file);
        if (!md) return [];
        const page = `kubernetes/${file.replace(/^\d+_|\.md$/g, "")}`;
        return chapter(K8S + file, "", page, split(md.replace(/^# .*\n/, ""), "##"), { no, title, note: upper(note) });
      });
      return chapters.length ? [{ title: title.replace(/^Part \d+: /, ""), chapters }] : [];
    });
    const book = { id: "kubernetes", short: "Kubernetes", title: readme.match(/^# (.*)$/m)?.[1] ?? "Kubernetes", lead: [], parts };
    books.push(book);
    leads.set(book, [`${K8S}README.md`, mainIdea(readme)]);
  }

  const guide = texts.get(GUIDE);
  if (guide) {
    const [top, ...rest] = split(guide, "##");
    const named = [...top.text.matchAll(/^- \*\*(.+?):\*\* Parts (\d+) to (\d+)\b/gm)];
    const parts: Part[] = (named.length ? named.map((m) => m[1]) : [""]).map((title) => ({ title, chapters: [] }));
    for (const { title, text } of rest) {
      const [, no = "", name] = title.match(/^(?:(\d+)\. )?(.*)$/)!;
      const [, short, note = ""] = name.match(/^(.*?)(?:: (.*))?$/)!;
      // A heading without a number belongs to the last part.
      const at = named.findIndex((m) => no && Number(no) >= Number(m[2]) && Number(no) <= Number(m[3]));
      parts.at(at)!.chapters.push(
        chapter(GUIDE, title, `inference/${anchor(short)}`, split(text, "###"), { no, title: short, note: upper(note) }),
      );
    }
    const book = { id: "inference", short: "Inference", title: guide.match(/^# (.*)$/m)?.[1] ?? "Inference", lead: [], parts };
    books.push(book);
    leads.set(book, [GUIDE, mainIdea(top.text)]);
  }

  // Every page is known now, so links between them can stay on the page.
  const prose = (path: string, text: string) => parseProse(ownLinks(text, path, pages));
  for (const [book, [path, text]] of leads) book.lead = prose(path, text);
  const k8s = books.filter((b) => b.id === "kubernetes").flatMap(chaptersOf);
  const plan = texts.has(PLAN) ? parsePlan(texts.get(PLAN)!, prose, k8s) : undefined;
  for (const [made, { path, text, sections }] of raw) {
    made.intro = prose(path, text);
    made.sections = sections.map((s) => ({ id: anchor(s.title), title: plain(s.title), body: prose(path, s.text) }));
    if (made.page.startsWith("kubernetes/")) made.week = plan?.weeks.find((w) => w.chapters.includes(made.no))?.no;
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
  if (!at && file === `${K8S}README.md`) return "#learning/kubernetes";
  if (!at && file === GUIDE) return "#learning/inference";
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
