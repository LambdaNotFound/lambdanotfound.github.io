// The Learning tab: the study notes as books with chapters, and the weekly
// plan. Loaded the first time the tab opens.

import { Fragment, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { BlockView, Blocks, Text } from "./Blocks";
import { Steps } from "./Steps";
import { allChapters, chaptersOf, weekOn, type Book, type Chapter, type Learning, type Plan, type Prose, type Section } from "./lib/learning";
import { pacificNow } from "./lib/practice";

interface Props {
  learning: Learning;
  page: string; // "" for the contents, "plan", or a chapter's page
  at: string; // a section to open at, or a book on the contents page
  visit: number; // counts the links followed, so following one again jumps again
  active: boolean;
}

export default function LearningTab({ learning, page, at, visit, active }: Props) {
  const book = learning.books.find((b) => chaptersOf(b).some((c) => c.page === page));
  const chapter = book && chaptersOf(book).find((c) => c.page === page);
  const { plan } = learning;
  const body =
    page === "" ? (
      <Contents learning={learning} />
    ) : page === "plan" && plan ? (
      <PlanPage plan={plan} active={active} />
    ) : book && chapter ? (
      <ChapterPage key={page} book={book} chapter={chapter} active={active} />
    ) : (
      <>
        <Top crumb={<a href="#learning">Learning</a>} title="Not found" />
        <p className="soft">
          No page named “{page}” in the notes. <a href="#learning">See what is here.</a>
        </p>
      </>
    );
  return (
    <Jump at={at} visit={visit} page={page}>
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
    if (!visit || (!page && !at)) return; // App puts the contents page back where it was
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

function Top({ crumb, title, children }: { crumb: ReactNode; title: string; children?: ReactNode }) {
  return (
    <header>
      <p className="crumb">{crumb}</p>
      <h1>{title}</h1>
      {children}
    </header>
  );
}

const named = (c: Chapter) => (c.no ? `${c.no}. ${c.title}` : c.title);

// --- the contents page ---

function Contents({ learning }: { learning: Learning }) {
  return (
    <>
      <Top crumb="Books and a weekly plan" title="Learning" />
      {learning.plan && <ThisWeek plan={learning.plan} learning={learning} />}
      {learning.books.map((b) => (
        <section className="book" id={`s-${b.id}`} key={b.id}>
          <div className="prose">
            <h2>{b.title}</h2>
            <Body prose={b.lead} />
          </div>
          {b.parts.map((p, i) => (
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
        </section>
      ))}
    </>
  );
}

const WHEN = { next: "Up next", now: "This week", over: "The last week" };

function ThisWeek({ plan, learning }: { plan: Plan; learning: Learning }) {
  const on = weekOn(plan, pacificNow(new Date()).date);
  if (!on) return null;
  const { week, when } = on;
  const chapters = allChapters(learning).filter((c) => c.week === week.no);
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
              {c.no} {c.title}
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

// --- a page to read: a chapter, or the plan ---

function Reading({ intro, sections, active, numbered, children }: { intro: Prose[]; sections: Section[]; active: boolean; numbered: boolean; children?: ReactNode }) {
  const items = useMemo(() => sections.map((s) => ({ id: `s-${s.id}`, title: s.short ?? s.title })), [sections]);
  return (
    <div className={items.length > 1 ? "dbody" : undefined}>
      {items.length > 1 && <Steps label="Sections" items={items} active={active} numbered={numbered} />}
      <div className="content">
        {intro.length > 0 && (
          <div className="step prose">
            <Body prose={intro} />
          </div>
        )}
        {sections.map((s) => (
          <section className="step prose" id={`s-${s.id}`} key={s.id}>
            <h2>{s.title}</h2>
            <Body prose={s.body} />
          </section>
        ))}
        {children}
      </div>
    </div>
  );
}

function ChapterPage({ book, chapter: c, active }: { book: Book; chapter: Chapter; active: boolean }) {
  const all = chaptersOf(book);
  const i = all.indexOf(c);
  return (
    <div className="design">
      <Top
        crumb={
          <>
            <a href="#learning">Learning</a> / <a href={`#learning/${book.id}`}>{book.short}</a>
          </>
        }
        title={named(c)}
      >
        <div className="facts">
          {c.week && (
            <a className="fact" href={`#learning/plan/week-${c.week}`}>
              Week {c.week}
            </a>
          )}
          <OnGitHub href={c.source} />
        </div>
      </Top>
      <Reading intro={c.intro} sections={c.sections} active={active} numbered>
        <nav className="turn" aria-label="Chapters">
          <Turn to={all[i - 1]} word="Previous" />
          <Turn to={all[i + 1]} word="Next" />
        </nav>
      </Reading>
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

function PlanPage({ plan, active }: { plan: Plan; active: boolean }) {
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
      <Reading intro={plan.intro} sections={plan.sections} active={active} numbered={false} />
    </div>
  );
}

function OnGitHub({ href }: { href: string }) {
  return (
    <a className="fact" href={href} target="_blank" rel="noopener noreferrer">
      On GitHub ↗
    </a>
  );
}

function Body({ prose }: { prose: Prose[] }) {
  return (
    <>
      {prose.map((b, i) => (
        <Fragment key={i}>
          {b.kind === "details" ? (
            <details>
              <summary>
                <Text text={b.summary} />
              </summary>
              <div className="inner">
                <Blocks blocks={b.body} />
              </div>
            </details>
          ) : (
            <BlockView b={b} />
          )}
        </Fragment>
      ))}
    </>
  );
}
