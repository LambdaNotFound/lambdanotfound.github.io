// The Learning tab: a shelf of books, each read like an ebook, guides to papers
// next to them, and the weekly plan. Loaded the first time the tab opens.

import { useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { Body } from "./Blocks";
import { Chapters, OnGitHub, Reader, Sections, Top, loadBookmarks } from "./Reader";
import { Steps } from "./Steps";
import { allChapters, chaptersOf, weekOn, type Book, type Learning, type Plan } from "./lib/learning";
import { pacificNow } from "./lib/practice";

interface Props {
  learning: Learning;
  page: string; // "" for the shelf, "plan", a book, or a chapter's page
  at: string; // a section to open at
  visit: number; // counts the links followed, so following one again jumps again
  active: boolean;
}

export default function LearningTab({ learning, page, at, visit, active }: Props) {
  const { plan, books } = learning;
  const [id, name] = page.split("/");
  const book = books.find((b) => b.id === id);
  // "#learning/kubernetes/setup" is a section of the book's first page.
  const section = book?.home.sections.find((s) => s.id === name)?.id;
  const chapter = book && (page === id || section ? book.home : chaptersOf(book).find((c) => c.page === page));
  const body =
    page === "" ? (
      <Shelf learning={learning} active={active} />
    ) : page === "plan" && plan ? (
      <PlanPage plan={plan} active={active} />
    ) : book && chapter ? (
      <Reader learning={learning} book={book} chapter={chapter} at={section ?? at} visit={visit} active={active} />
    ) : (
      <>
        <Top crumb={<a href="#learning">Learning</a>} title="Not found" />
        <p className="soft">
          No page named “{page}” in the notes. <a href="#learning">See what is here.</a>
        </p>
      </>
    );
  return (
    <Jump at={section ?? at} visit={visit} page={page}>
      {body}
    </Jump>
  );
}

/**
 * Opens a page at the section its link names, or at its top. Diagrams and
 * fonts arrive late and move the text, so it stays on the section until the
 * reader scrolls or presses something.
 */
function Jump({ at, visit, page, children }: { at: string; visit: number; page: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!visit || (!page && !at)) return; // App puts the shelf back where it was
    const go = () => {
      const section = at && document.getElementById(`s-${at}`);
      if (section) section.scrollIntoView({ block: "start", behavior: "instant" });
      else window.scrollTo({ top: 0, behavior: "instant" });
    };
    go();
    if (!at) return;
    const ro = new ResizeObserver(go);
    ro.observe(box.current!);
    const stop = () => ro.disconnect();
    const moves = ["wheel", "touchstart", "pointerdown", "keydown", "hashchange"];
    for (const e of moves) window.addEventListener(e, stop, { passive: true });
    return () => {
      stop();
      for (const e of moves) window.removeEventListener(e, stop);
    };
  }, [at, visit, page]);
  return (
    <div className="learn" ref={box}>
      {children}
    </div>
  );
}

// --- the shelf ---

function Shelf({ learning, active }: { learning: Learning; active: boolean }) {
  // Read again each time the tab comes back, since reading moves the bookmark.
  const marks = useMemo(loadBookmarks, [active]);
  const books = learning.books.filter((b) => !b.papers);
  const papers = learning.books.filter((b) => b.papers);
  return (
    <>
      <Top crumb={papers.length ? "Books, papers and a weekly plan" : "Books and a weekly plan"} title="Learning" />
      {learning.plan && <ThisWeek plan={learning.plan} learning={learning} />}
      <section className="stack" aria-label="Books">
        <h2>Books</h2>
        <ul className="shelf">
          {books.map((b, i) => (
            <OnShelf key={b.id} book={b} color={i % 4} mark={marks[b.id]} />
          ))}
        </ul>
      </section>
      {papers.map((b) => (
        <section className="stack" aria-label={b.short} key={b.id}>
          <h2>
            <a href={`#learning/${b.id}`}>{b.short}</a>
          </h2>
          <Chapters book={b} />
        </section>
      ))}
    </>
  );
}

function OnShelf({ book, color, mark }: { book: Book; color: number; mark?: string }) {
  const chapters = chaptersOf(book);
  const at = chapters.find((c) => c.page === mark);
  return (
    <li>
      <a className={`cover c${color}`} href={`#learning/${book.id}`} tabIndex={-1} aria-hidden="true">
        <span>{book.short}</span>
        <small>{chapters.length} chapters</small>
      </a>
      <div className="blurb">
        <h3>
          <a href={`#learning/${book.id}`}>{book.title}</a>
        </h3>
        <div className="prose small">
          <Body prose={book.home.intro} />
        </div>
        <p className="small soft">{book.parts.map((p) => p.title).join(" · ")}</p>
        <div className="row">
          {at && (
            <a className="btn primary" href={`#learning/${at.page}`}>
              Continue: {at.no && `${at.no}. `}
              {at.title}
            </a>
          )}
          <a className={at ? "btn" : "btn primary"} href={`#learning/${book.id}`}>
            {at ? "Contents" : "Start reading"}
          </a>
        </div>
      </div>
    </li>
  );
}

const WHEN = { next: "Up next", now: "This week", over: "The last week" };

function ThisWeek({ plan, learning }: { plan: Plan; learning: Learning }) {
  const on = weekOn(plan, pacificNow(new Date()).date);
  if (!on) return null;
  const { week, when } = on;
  const chapters = week.chapters.map(({ book, page }) => ({ book, ...allChapters(learning).find((c) => c.page === page)! }));
  return (
    <section className="now" aria-label="Weekly plan">
      <p className="small soft">
        {WHEN[when]}: week {week.no}, {week.dates}
      </p>
      <h2>
        <a href={`#learning/plan/week-${week.no}`}>{week.title}</a>
      </h2>
      {chapters.length > 0 && (
        <div className="facts">
          {chapters.map((c) => (
            <a className="fact" href={`#learning/${c.page}`} key={c.page}>
              {c.book} {c.no}: {c.title}
            </a>
          ))}
        </div>
      )}
      <p className="small">
        <a href="#learning/plan">All {plan.weeks.length} weeks</a>
      </p>
    </section>
  );
}

// --- the plan ---

function PlanPage({ plan, active }: { plan: Plan; active: boolean }) {
  const items = useMemo(() => plan.sections.map((s) => ({ id: `s-${s.id}`, title: s.short ?? s.title })), [plan]);
  return (
    <div className="design">
      <Top
        crumb={
          <>
            <a href="#learning">Learning</a> / Weekly plan
          </>
        }
        title={plan.title}
      >
        <div className="facts">
          <OnGitHub href={plan.source} />
        </div>
      </Top>
      <div className="dbody">
        <Steps label="Sections" items={items} active={active} numbered={false} />
        <div className="content">
          <Sections intro={plan.intro} sections={plan.sections} />
        </div>
      </div>
    </div>
  );
}
