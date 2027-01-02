// A book open at a page, laid out like an ebook: the contents on the left
// with the open chapter's sections, the text beside it, and the next page one
// key away. On a narrow screen the contents slide in from the left.

import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, type Ref } from "react";
import { Body } from "./Blocks";
import { Quiz } from "./Quiz";
import { useReading } from "./Steps";
import { pagesOf, searchBooks, type Book, type Chapter, type Hit, type Learning, type Prose, type Section } from "./lib/learning";

// --- the last chapter open in each book, for "Continue" on the shelf ---

const BOOKMARKS = "practice-bookmarks";

export function loadBookmarks(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(BOOKMARKS) ?? "{}") ?? {};
  } catch {
    return {};
  }
}

function saveBookmark(book: string, page: string) {
  try {
    localStorage.setItem(BOOKMARKS, JSON.stringify({ ...loadBookmarks(), [book]: page }));
  } catch {
    // A browser that keeps nothing still shows the book.
  }
}

// --- what every page of the tab shares ---

export function Top({ crumb, title, children }: { crumb: ReactNode; title: string; children?: ReactNode }) {
  return (
    <header>
      <p className="crumb">{crumb}</p>
      <h1>{title}</h1>
      {children}
    </header>
  );
}

export function OnGitHub({ href }: { href: string }) {
  return (
    <a className="fact" href={href} target="_blank" rel="noopener noreferrer">
      On GitHub ↗
    </a>
  );
}

export function Sections({ intro, sections }: { intro: Prose[]; sections: Section[] }) {
  return (
    <>
      {intro.length > 0 && (
        <div className="step prose">
          <Body prose={intro} />
        </div>
      )}
      {sections.map((s) => (
        <section className="step prose" id={`s-${s.id}`} key={s.id}>
          <h2>{s.title}</h2>
          {s.quiz ? <Quiz questions={s.quiz} /> : <Body prose={s.body} />}
        </section>
      ))}
    </>
  );
}

const named = (c: Chapter) => (c.no ? `${c.no}. ${c.title}` : c.title);

// --- the book ---

const WIDE = "(min-width: 1101px)";

function useWide() {
  return useSyncExternalStore(
    (changed) => {
      const q = matchMedia(WIDE);
      q.addEventListener("change", changed);
      return () => q.removeEventListener("change", changed);
    },
    () => matchMedia(WIDE).matches,
  );
}

interface Props {
  learning: Learning;
  book: Book;
  chapter: Chapter;
  at: string; // the section the link named, if any
  visit: number;
  active: boolean;
}

export function Reader({ learning, book, chapter, at, visit, active }: Props) {
  const wide = useWide();
  const [hidden, setHidden] = useState(false); // the contents, on a wide screen
  const [drawer, setDrawer] = useState(false); // the contents, on a narrow one
  const [query, setQuery] = useState("");
  const search = useRef<HTMLInputElement>(null);
  const pages = pagesOf(book);
  const i = pages.indexOf(chapter);
  const [prev, next] = [pages[i - 1], pages[i + 1]];
  const beside = wide && !hidden;

  useEffect(() => setDrawer(false), [visit]); // a link was followed
  useEffect(() => {
    if (active && chapter !== book.home) saveBookmark(book.id, chapter.page);
  }, [active, book, chapter]);

  const open = (find: boolean) => {
    if (wide) setHidden(false);
    else setDrawer(true);
    // The field is there once the contents have been drawn.
    if (find) requestAnimationFrame(() => search.current?.select());
  };

  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      const from = e.target as HTMLElement;
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || drawer) return;
      if (from.closest("input, textarea, select, [contenteditable]")) return;
      if (e.key === "/" || e.key === "s") {
        e.preventDefault();
        open(true);
      }
      // In a wide table or a long line of code, the arrows scroll it.
      if (from.closest(".codeblock, .tablewrap, .plate")) return;
      const to = e.key === "ArrowLeft" ? prev : e.key === "ArrowRight" ? next : undefined;
      if (to) location.hash = `#learning/${to.page}`;
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const contents = (
    <Contents
      learning={learning}
      book={book}
      chapter={chapter}
      at={at}
      visit={visit}
      active={active}
      query={query}
      setQuery={setQuery}
      search={search}
      close={() => (wide ? setHidden(true) : setDrawer(false))}
    />
  );
  return (
    <div className={beside ? "reader" : "reader alone"}>
      {beside ? contents : !wide && drawer && <Drawer close={() => setDrawer(false)}>{contents}</Drawer>}
      <div className="design" key={chapter.page}>
        {!beside && (
          <div className="bar">
            <button onClick={() => open(false)}>☰ Contents</button>
            <span>{book.short}</span>
            <button onClick={() => open(true)}>Search</button>
          </div>
        )}
        <Top
          crumb={
            <>
              <a href="#learning">Learning</a> / {chapter === book.home ? book.short : <a href={`#learning/${book.id}`}>{book.short}</a>}
            </>
          }
          title={chapter === book.home ? book.title : named(chapter)}
        >
          <div className="facts">
            {chapter.week && (
              <a className="fact" href={`#learning/plan/week-${chapter.week}`}>
                Week {chapter.week}
              </a>
            )}
            <OnGitHub href={chapter.source} />
          </div>
        </Top>
        <div className="content">
          {chapter === book.home ? (
            <>
              <Sections intro={chapter.intro} sections={[]} />
              <section className="stack" aria-label={book.papers ? "Papers" : "Chapters"}>
                <Chapters book={book} />
              </section>
              <Sections intro={[]} sections={chapter.sections} />
            </>
          ) : (
            <Sections intro={chapter.intro} sections={chapter.sections} />
          )}
          <nav className="turn" aria-label="Previous and next">
            <Turn to={prev} word="← Previous" />
            <Turn to={next} word="Next →" />
          </nav>
        </div>
      </div>
    </div>
  );
}

function Turn({ to, word }: { to?: Chapter; word: string }) {
  return to ? (
    <a href={`#learning/${to.page}`}>
      <span className="small soft">{word}</span>
      <b>{named(to)}</b>
    </a>
  ) : (
    <span />
  );
}

/** A book's chapters with what each is about, for its first page and the shelf's papers. */
export function Chapters({ book }: { book: Book }) {
  return (
    <>
      {book.parts.map((p, i) => (
        <div className="part" key={i}>
          <h3>{p.title}</h3>
          <ul className="toc">
            {p.chapters.map((c) => (
              <li key={c.page}>
                <a href={`#learning/${c.page}`}>
                  <span className="n">{c.no}</span>
                  <b>{c.title}</b>
                  <span className="wk">{c.week && `week ${c.week}`}</span>
                  {c.note && <span className="about">{c.note}</span>}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </>
  );
}

/** The contents over the page. The browser keeps the focus inside, and Escape closes it. */
function Drawer({ close, children }: { close: () => void; children: ReactNode }) {
  const box = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    box.current!.showModal();
    box.current!.focus(); // not the first link, which a touch never chose
  }, []);
  return (
    <dialog
      className="drawer"
      aria-label="Contents"
      tabIndex={-1}
      ref={box}
      onClose={close}
      onClick={(e) => e.target === e.currentTarget && close()}
    >
      {children}
    </dialog>
  );
}

// --- the contents ---

interface ContentsProps {
  learning: Learning;
  book: Book;
  chapter: Chapter;
  at: string;
  visit: number;
  active: boolean;
  query: string;
  setQuery: (q: string) => void;
  search: Ref<HTMLInputElement>;
  close: () => void;
}

function Contents({ learning, book, chapter, at, visit, active, query, setQuery, search, close }: ContentsProps) {
  const list = useRef<HTMLDivElement>(null);
  const [inView] = useReading(chapter.sections.map((s) => `s-${s.id}`).join(" "), active);
  // A short section can be over before the line that decides what is being
  // read, so a section opened by a link stays marked until the reader moves.
  const [opened, setOpened] = useState(at);
  useEffect(() => {
    setOpened(at);
    const moved = () => setOpened("");
    const moves = ["wheel", "touchmove", "keydown", "pointerdown"];
    for (const e of moves) window.addEventListener(e, moved, { passive: true });
    return () => moves.forEach((e) => window.removeEventListener(e, moved));
  }, [at, visit]);
  const reading = opened ? `s-${opened}` : inView;
  const hits = useMemo(() => searchBooks(learning, query, book), [learning, query, book]);

  // Keep the open chapter in view, moving only the list.
  useLayoutEffect(() => {
    const box = list.current!;
    if (query) box.scrollTop = 0;
    const here = box.querySelector<HTMLElement>('[aria-current="page"]')?.parentElement;
    if (!here) return;
    const [at, view] = [here.getBoundingClientRect(), box.getBoundingClientRect()];
    if (at.top < view.top || at.bottom > view.bottom) box.scrollTop += at.top - view.top - 60;
  }, [chapter, query]);

  const item = (c: Chapter) => {
    const here = c === chapter;
    return (
      <li key={c.page}>
        <a className={c.no ? undefined : "bare"} href={`#learning/${c.page}`} aria-current={here ? "page" : undefined}>
          {c.no && <span className="n">{c.no}.</span>}
          {c.title}
        </a>
        {here && c.sections.length > 0 && (
          <ol>
            {c.sections.map((s, i) => (
              <li key={s.id}>
                <a className={c.no ? undefined : "bare"} href={`#learning/${c.page}/${s.id}`} aria-current={reading === `s-${s.id}` ? "location" : undefined} onClick={() => again(s.id)}>
                  {c.no && (
                    <span className="n">
                      {c.no}.{i + 1}
                    </span>
                  )}
                  {s.title}
                </a>
              </li>
            ))}
          </ol>
        )}
      </li>
    );
  };

  return (
    <nav className="contents" aria-label="Contents">
      <div className="head">
        <a href={`#learning/${book.id}`}>{book.title}</a>
        <button onClick={close} aria-label="Hide the contents" title="Hide the contents">
          ✕
        </button>
      </div>
      <div className="find">
        <input
          ref={search}
          type="search"
          value={query}
          placeholder="Search books and papers"
          aria-label="Search books and papers"
          autoComplete="off"
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape" && query) {
              e.preventDefault(); // clears the search before it closes the drawer
              setQuery("");
            }
            if (e.key === "Enter" && hits[0]) location.hash = hits[0].href;
          }}
        />
      </div>
      <div className="pages" ref={list}>
        {query.trim() ? (
          <Hits hits={hits} open={book} />
        ) : (
          <>
            <ol>{item(book.home)}</ol>
            {book.parts.map((p, i) => (
              <section key={i}>
                <h2>{p.title}</h2>
                <ol>{p.chapters.map(item)}</ol>
              </section>
            ))}
            <p className="keys">
              <kbd>←</kbd> <kbd>→</kbd> change the page, <kbd>/</kbd> searches
            </p>
          </>
        )}
      </div>
    </nav>
  );
}

/** Following a link to where the address already points does nothing, so scroll there. */
function again(id: string) {
  if (decodeURI(location.hash).endsWith(`/${id}`)) document.getElementById(`s-${id}`)?.scrollIntoView({ block: "start" });
}

const SHOWN = 20;

function Hits({ hits, open }: { hits: Hit[]; open: Book }) {
  return (
    <>
      <p className="small soft" role="status">
        {hits.length === 0 ? "Nothing matches." : hits.length > SHOWN ? `The best ${SHOWN} of ${hits.length} places` : `${hits.length} ${hits.length === 1 ? "place" : "places"}`}
      </p>
      <ol className="found-in">
        {hits.slice(0, SHOWN).map((h) => (
          <li key={h.href}>
            <a href={h.href}>
              <b>{h.section?.title ?? h.chapter.title}</b>
              <span className="soft">
                {h.book !== open && `${h.book.short} › `}
                {named(h.chapter)}
              </span>
              <span className="around">{h.around.map((piece, i) => (i % 2 ? <mark key={i}>{piece}</mark> : piece))}</span>
            </a>
          </li>
        ))}
      </ol>
    </>
  );
}
