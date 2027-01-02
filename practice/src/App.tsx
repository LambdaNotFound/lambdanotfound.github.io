import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type CSSProperties,
  type Dispatch,
  type ReactNode,
} from "react";
import { MapSwitch, MindMap, TopicMap } from "./MindMap";
import { Solution } from "./Solution";
import { inkClass, inkStyle } from "./ink";
import { loadData, loadLearning, type Loaded } from "./lib/data";
import {
  DIFFICULTY_NAME,
  GRADES,
  byCategory,
  commentRequest,
  daysBetween,
  findDailyIssue,
  formatDate,
  issueListRequest,
  lastNote,
  logIssueError,
  logIssueRequest,
  logIssueUrl,
  loggedSince,
  memory,
  pacificNow,
  pickView,
  servedIds,
  slipLines,
  type Card,
  type DailyIssue,
  type Grade,
  type LogEntry,
  type Problem,
  type State,
  type View,
} from "./lib/practice";
import {
  emptySession,
  loadSession,
  loadToken,
  reducer,
  saveSession,
  saveToken,
  type Action,
} from "./lib/session";
import { maskSiteName } from "./lib/snippet";

// Coming back to the tab after this long fetches the data again.
const STALE_MS = 2 * 60_000;

// The Design tab's code and the designs it shows load the first time it opens.
const DesignTab = lazy(() => import("./Design"));
const LearningTab = lazy(() => import("./Learning"));

// --- tabs ---

/**
 * #coding (or no hash), #design for the list of designs, #design/<slug> for
 * one, #map and #map/topics for the two maps, #learning for the contents,
 * #learning/plan/<section> and #learning/<book>/<chapter>/<section>.
 */
type Route =
  | { tab: "coding" }
  | { tab: "design"; slug: string }
  | { tab: "map"; topics: boolean }
  | { tab: "learning"; page: string; at: string };

function readRoute(): Route {
  const h = decodeURIComponent(location.hash.replace(/^#/, ""));
  if (h === "design") return { tab: "design", slug: "" };
  if (h.startsWith("design/")) return { tab: "design", slug: h.slice("design/".length) };
  if (h === "map" || h === "map/topics") return { tab: "map", topics: h === "map/topics" };
  const [tab, book = "", chapter = "", at = ""] = h.split("/");
  if (tab !== "learning") return { tab: "coding" };
  if (book === "plan") return { tab: "learning", page: "plan", at: chapter };
  // "#learning/kubernetes" is the contents, at that book.
  return chapter ? { tab: "learning", page: `${book}/${chapter}`, at } : { tab: "learning", page: "", at: book };
}

const COVER: Route & { tab: "learning" } = { tab: "learning", page: "", at: "" };

const routeHash = (r: Route) => {
  const parts = r.tab === "design" ? [r.slug] : r.tab === "map" ? [r.topics ? "topics" : ""] : r.tab === "learning" ? [r.page, r.at] : [];
  return "#" + [r.tab, ...parts].filter(Boolean).map(encodeURI).join("/");
};

/** One per page, for its scroll position. */
const routeKey = (r: Route) => routeHash(r.tab === "learning" ? { ...r, at: "" } : r);

/**
 * The tab rail and the views. A view stays mounted once opened, so switching
 * keeps grades, open code panels, the maps' open branches and each view's
 * scroll position; the incoming view fades in and the rail's highlight
 * slides to its tab.
 */
export default function App() {
  // `visit` counts the links followed into the Learning tab, which open a page
  // at its top or at a section. Its tab link doesn't count: that goes back to
  // where you were.
  const [{ route, visit }, setNav] = useState(() => ({ route: readRoute(), visit: 1 }));
  const byTab = useRef(false);
  const practice = useLive(loadData, true);
  // The Design tab opens on the design you last had open there, or on the list.
  const [lastSlug, setLastSlug] = useState(route.tab === "design" ? route.slug : "");
  const [designSeen, setDesignSeen] = useState(route.tab === "design");
  const [mapSeen, setMapSeen] = useState(route.tab === "map");
  const designSlug = route.tab === "design" ? route.slug : lastSlug;
  const designOpened = designSeen || route.tab === "design";
  const mapOpened = mapSeen || route.tab === "map";
  // The Mind Map tab opens on the map you last had open there, and the
  // Learning tab on the page. Pressed again, Learning goes to its contents.
  const [lastTopics, setLastTopics] = useState(route.tab === "map" && route.topics);
  const [lastPage, setLastPage] = useState(route.tab === "learning" ? route : undefined);
  const topics = route.tab === "map" ? route.topics : lastTopics;
  const reading = route.tab === "learning" ? route : lastPage;
  const notes = useLive(loadLearning, !!reading || (mapOpened && topics));
  const scrolls = useRef<Record<string, number>>({});
  const shown = useRef(routeKey(route));
  const views = useRef<Record<Route["tab"], HTMLDivElement | null>>({ coding: null, design: null, map: null, learning: null });
  const tabs = useRef<Record<Route["tab"], HTMLAnchorElement | null>>({ coding: null, design: null, map: null, learning: null });
  const highlight = useRef<HTMLSpanElement>(null);
  const seenVisit = useRef(visit);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const onHash = () => {
      scrolls.current[shown.current] = window.scrollY;
      const back = byTab.current;
      byTab.current = false;
      setNav(({ visit }) => ({ route: readRoute(), visit: back ? visit : visit + 1 }));
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const placeHighlight = useCallback(() => {
    const tab = tabs.current[route.tab];
    const hl = highlight.current;
    if (!tab || !hl) return;
    hl.style.width = `${tab.offsetWidth}px`;
    hl.style.height = `${tab.offsetHeight}px`;
    hl.style.transform = `translate(${tab.offsetLeft}px, ${tab.offsetTop}px)`;
  }, [route.tab]);

  useLayoutEffect(() => {
    placeHighlight();
    // A link into the Learning tab says where to be: the tab scrolls there.
    const followed = visit !== seenVisit.current && route.tab === "learning" && (route.page || route.at);
    seenVisit.current = visit;
    const key = routeKey(route);
    if (key === shown.current) return;
    const tabChanged = shown.current.split("/")[0] !== `#${route.tab}`;
    shown.current = key;
    if (route.tab === "design") {
      setLastSlug(route.slug);
      setDesignSeen(true);
    }
    if (route.tab === "map") {
      setMapSeen(true);
      setLastTopics(route.topics);
    }
    if (route.tab === "learning") setLastPage(route);
    if (tabChanged) {
      const view = views.current[route.tab];
      view?.classList.remove("enter");
      void view?.offsetWidth; // restart the fade
      view?.classList.add("enter");
    }
    if (!followed) window.scrollTo({ top: scrolls.current[key] ?? 0, behavior: "instant" });
  }, [route, visit, placeHighlight]);

  useEffect(() => {
    // The highlight slides only after it has been placed once.
    const id = requestAnimationFrame(() => setReady(true));
    // The tabs change size with the window, and once the web fonts arrive.
    const ro = new ResizeObserver(placeHighlight);
    for (const tab of Object.values(tabs.current)) if (tab) ro.observe(tab);
    return () => {
      cancelAnimationFrame(id);
      ro.disconnect();
    };
  }, [placeHighlight]);

  const view = (tab: Route["tab"], body: ReactNode) => (
    <div
      className={route.tab === tab ? "view" : "view off"}
      aria-hidden={route.tab !== tab}
      ref={(el) => {
        views.current[tab] = el;
      }}
      onAnimationEnd={(e) => e.currentTarget.classList.remove("enter")}
    >
      {body}
    </div>
  );

  const link = (tab: Route["tab"], href: string, name: string, icon: ReactNode) => (
    <a
      href={href}
      aria-current={route.tab === tab ? "page" : undefined}
      onClick={() => {
        byTab.current = route.tab !== tab;
      }}
      ref={(el) => {
        tabs.current[tab] = el;
      }}
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {icon}
      </svg>
      {name}
    </a>
  );

  return (
    <div className="shell">
      <nav className="rail" aria-label="Practice">
        <div className="brand">
          <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden="true">
            <rect width="32" height="32" rx="6" fill="var(--ink)" />
            <rect x="7" y="9" width="18" height="3" rx="1.5" fill="var(--mark)" />
            <rect x="7" y="15" width="13" height="3" rx="1.5" fill="var(--paper)" />
            <rect x="7" y="21" width="8" height="3" rx="1.5" fill="var(--paper)" opacity=".5" />
          </svg>
          <span>Practice</span>
        </div>
        <div className={ready ? "tabs ready" : "tabs"}>
          <span className="hl" ref={highlight} aria-hidden="true" />
          {link("coding", "#coding", "Coding", <path d="M8 6 2 12l6 6M16 6l6 6-6 6" />)}
          {link(
            "design",
            designSlug ? `#design/${encodeURIComponent(designSlug)}` : "#design",
            "Design",
            <>
              <rect x="3" y="3" width="7" height="6" rx="1" />
              <rect x="14" y="15" width="7" height="6" rx="1" />
              <rect x="14" y="3" width="7" height="6" rx="1" />
              <path d="M10 6h4M17.5 9v6" />
            </>,
          )}
          {link(
            "map",
            topics ? "#map/topics" : "#map",
            "Mind Map",
            <>
              <circle cx="5" cy="12" r="3" />
              <circle cx="19" cy="5" r="2.5" />
              <circle cx="19" cy="19" r="2.5" />
              <path d="M8 12h3c4 0 1.5-7 5.5-7M11 12c4 0 1.5 7 5.5 7" />
            </>,
          )}
          {link(
            "learning",
            routeHash(route.tab === "learning" ? COVER : (lastPage ?? COVER)),
            "Learning",
            <path d="M12 6c-2-1.6-5-2-9-2v14c4 0 7 .4 9 2 2-1.6 5-2 9-2V4c-4 0-7 .4-9 2zM12 6v14" />,
          )}
        </div>
      </nav>
      <main className="views">
        {view(
          "coding",
          practice.data ? (
            <Page data={practice.data} />
          ) : (
            <Waiting crumb={formatDate(pacificNow(new Date()).date)} title="Daily Practice" {...practice} />
          ),
        )}
        {designOpened &&
          view(
            "design",
            <Suspense fallback={<p className="soft">Loading the designs…</p>}>
              <DesignTab slug={designSlug} active={route.tab === "design"} />
            </Suspense>,
          )}
        {mapOpened &&
          view(
            "map",
            <>
              <Shown when={!topics}>
                {practice.data?.map.kids.length ? (
                  <MindMap data={practice.data} active={route.tab === "map" && !topics} />
                ) : (
                  <Waiting
                    crumb="Problems by technique"
                    title="Mind Map"
                    {...practice}
                    error={practice.error || (practice.data ? "GoCode's mind map did not arrive, or its format changed" : "")}
                  >
                    <MapSwitch topics={false} />
                  </Waiting>
                )}
              </Shown>
              {(topics || notes.data) && (
                <Shown when={topics}>
                  {notes.data ? (
                    <TopicMap root={notes.data.topics} active={route.tab === "map" && topics} />
                  ) : (
                    <Waiting crumb="Topics by book and chapter" title="Mind Map" {...notes}>
                      <MapSwitch topics />
                    </Waiting>
                  )}
                </Shown>
              )}
            </>,
          )}
        {reading &&
          view(
            "learning",
            notes.data ? (
              <Suspense fallback={<Waiting crumb="Books and a weekly plan" title="Learning" {...notes} />}>
                <LearningTab
                  learning={notes.data.learning}
                  page={reading.page}
                  at={reading.at}
                  visit={visit}
                  active={route.tab === "learning"}
                />
              </Suspense>
            ) : (
              <Waiting crumb="Books and a weekly plan" title="Learning" {...notes} />
            ),
          )}
      </main>
    </div>
  );
}

/** One of the two maps. The other keeps its open branch while it is hidden. */
function Shown({ when, children }: { when: boolean; children: ReactNode }) {
  return <div className={when ? "map" : "map off"}>{children}</div>;
}

// --- GoCode's data ---

interface Live<T> {
  data: T | null;
  error: string;
  loading: boolean;
  load: () => Promise<void>;
}

/** Loads once it is wanted, and again when you come back to the page after a while. */
function useLive<T>(fetchAll: () => Promise<T>, wanted: boolean): Live<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [loadedAt, setLoadedAt] = useState(0);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await fetchAll());
      setLoadedAt(Date.now());
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [fetchAll]);

  useEffect(() => {
    if (wanted) void load();
  }, [load, wanted]);

  useEffect(() => {
    const onShow = () => {
      if (wanted && document.visibilityState === "visible" && Date.now() - loadedAt > STALE_MS) void load();
    };
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, [load, loadedAt, wanted]);

  return { data, error, loading, load };
}

interface WaitingProps extends Omit<Live<unknown>, "data"> {
  crumb: string;
  title: string;
  children?: ReactNode; // under the title
}

/**
 * A view with nothing to show yet. Coming back to the tab refreshes the data,
 * so a loaded page needs no button for it: only a load that failed offers to
 * try again.
 */
function Waiting({ crumb, title, error, loading, load, children }: WaitingProps) {
  return (
    <>
      <header>
        <p className="crumb">{crumb}</p>
        <h1>{title}</h1>
        {children}
      </header>
      {error ? (
        <p className="small soft footer">
          <span className="err">Could not load the data: {error}</span>
          <button onClick={() => void load()} disabled={loading}>
            {loading ? "Loading…" : "Try again"}
          </button>
        </p>
      ) : (
        <p className="soft">Loading…</p>
      )}
    </>
  );
}

// --- the Coding tab: today's plan ---

function Page({ data }: { data: Loaded }) {
  const { problems, state, solutions } = data;
  const { date: today, hour } = pacificNow(new Date());
  const view = pickView(state, today);
  const byId = useMemo(() => new Map(problems.map((p) => [p.id, p])), [problems]);

  const planDate = view.kind === "plan" ? view.date : today;
  const reviewIds = view.kind === "plan" ? view.plan.review.filter((id) => byId.has(id)) : [];
  const newIds = view.kind === "plan" ? view.plan.new.filter((id) => byId.has(id)) : [];
  const ids = [...reviewIds, ...newIds];

  const [session, dispatch] = useReducer(reducer, planDate, (d) => loadSession() ?? emptySession(d));
  const idKey = ids.join(",");
  useEffect(() => {
    dispatch({ type: "open", date: planDate, ids: idKey ? idKey.split(",") : [] });
  }, [planDate, idKey]);
  useEffect(() => saveSession(session), [session]);

  const logged = (id: string) => loggedSince(state, id, planDate);
  // A logged problem joins the slip only when graded again with a new grade.
  const pending = slipLines(
    ids.filter((id) => logged(id)?.grade !== session.grades[id]),
    session.grades,
  );
  const done = ids.length > 0 && ids.every((id) => logged(id));

  return (
    <>
      <header>
        <p className="crumb">{formatDate(today)}</p>
        <h1>Daily Practice</h1>
        <p className="lead">{lead(view, today, hour, reviewIds.length, newIds.length, done)}</p>
        {view.kind === "paused" && (
          <div className="row">
            <a className="btn primary" href={logIssueUrl(today, "resume")} target="_blank" rel="noopener noreferrer">
              Resume
            </a>
            <span className="small soft">Opens a GitHub issue that says “resume”. Submit it, and a plan for today follows.</span>
          </div>
        )}
      </header>

      {view.kind === "plan" && (
        <section className="cols" aria-label="Plan">
          <div className="stack">
            <h2>{view.isToday ? count(ids.length, "problem") + " today" : `Plan from ${formatDate(view.date)}`}</h2>
            <ul className="list">
              {ids.map((id) => (
                <Item
                  key={id}
                  problem={byId.get(id)!}
                  card={state.cards[id]}
                  isNew={newIds.includes(id)}
                  logged={logged(id)}
                  note={lastNote(state, id)}
                  sent={session.sent[id]}
                  grade={session.grades[id]}
                  solutions={solutions.get(byId.get(id)!.slug) ?? NONE}
                  today={today}
                  dispatch={dispatch}
                />
              ))}
            </ul>
          </div>
          <Slip date={today} planDate={planDate} lines={pending} onSend={() => dispatch({ type: "send" })} />
        </section>
      )}

      <Board problems={problems} state={state} today={today} planIds={ids} />
    </>
  );
}

const NONE: string[] = [];

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function lead(view: View, today: string, hour: number, reviews: number, fresh: number, done: boolean): string {
  switch (view.kind) {
    case "paused":
      return `Paused since ${formatDate(view.since)}: plans stop after a week without a log. Resume, or log any problem, to start again.`;
    case "empty":
      return "No plan has been recorded yet.";
    case "plan": {
      if (view.isToday) {
        const mix = `${count(reviews, "review")} and ${fresh} new.`;
        return done ? `${mix} All logged. The next plan comes early tomorrow, Pacific time.` : mix;
      }
      const from = `Until then, here is the plan from ${formatDate(view.date)}.`;
      if (daysBetween(view.date, today) > 1) return `No plan since ${formatDate(view.date)}. Today's usually comes by 4 AM Pacific, or else around 6 PM.`;
      return hour < 4
        ? `Today's plan usually comes by 4 AM Pacific. ${from}`
        : `Today's plan is late: GitHub skipped its overnight run, so it may not come until about 6 PM Pacific. ${from}`;
    }
  }
}

function ago(date: string, today: string): string {
  const n = daysBetween(date, today);
  return n <= 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`;
}

interface ItemProps {
  problem: Problem;
  card?: Card;
  isNew: boolean;
  logged?: LogEntry;
  note?: { date: string; note: string };
  sent?: Grade;
  grade?: Grade;
  solutions: string[];
  today: string;
  dispatch: Dispatch<Action>;
}

function Item({ problem: p, card, isNew, logged, note, sent, grade, solutions, today, dispatch }: ItemProps) {
  return (
    <li className="item">
      <div className="no">{p.id}</div>
      <div className="in">
        <div className="ttl">
          <a href={p.url} target="_blank" rel="noopener noreferrer">
            {p.title}
          </a>
        </div>
        <div className="row small soft">
          <span className={isNew ? "tag new" : "tag"}>{isNew ? "NEW" : "REVIEW"}</span>
          <span className="tag">{DIFFICULTY_NAME[p.difficulty]}</span>
          <span>{p.category}</span>
          {card && !logged && <span>last solved {ago(card.last, today)}</span>}
        </div>
        {note && (
          <p className="small note">
            <span className="soft">Your note from {ago(note.date, today)}:</span> {maskSiteName(note.note)}
          </p>
        )}
        <Solution links={solutions}>
          {(logged ? logged.date === today : sent) && !grade && (
            // For a comment never posted, or a grade to change: GoCode keeps
            // the last log of a problem on a day, so only a log from today
            // can be replaced; a new grade for an older one would be a
            // second review. Pressing the pressed grade again puts the
            // problem back as it was.
            <button
              onClick={() =>
                dispatch(sent ? { type: "unsend", id: p.id } : { type: "grade", id: p.id, grade: logged!.grade })
              }
            >
              Grade again
            </button>
          )}
        </Solution>
        {grade ? null : sent && sent !== logged?.grade ? (
          <p className="status">
            Sent as <b className={sent}>{sent}</b>. It shows as logged a few minutes after it reaches GitHub.
          </p>
        ) : logged ? (
          <p className="status">
            Logged <b className={logged.grade}>{logged.grade}</b> {ago(logged.date, today)}.
          </p>
        ) : null}
        {(grade || (!sent && !logged)) && (
          <div className="row" role="group" aria-label={`Grade ${p.title}`}>
            {GRADES.map((g) => (
              <button
                key={g}
                className={`g ${g}`}
                aria-pressed={grade === g}
                onClick={() => dispatch({ type: "grade", id: p.id, grade: g })}
              >
                {g}
              </button>
            ))}
          </div>
        )}
      </div>
    </li>
  );
}

/**
 * Copies text inside the click that asked for it, before the GitHub tab takes
 * focus: the async clipboard API can be refused once the page is in the
 * background, and this older way finishes before the click handler returns.
 */
function copyNow(text: string): boolean {
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  ta.setSelectionRange(0, text.length);
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  ta.remove();
  return ok;
}

/** The plan's "Daily Practice" issue, looked up once per plan; null while unknown or missing. */
function useDailyIssue(planDate: string, token: string): DailyIssue | null {
  const [found, setFound] = useState<{ date: string; issue: DailyIssue | null } | null>(null);
  useEffect(() => {
    let live = true;
    const { url, init } = issueListRequest(token);
    fetch(url, init)
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (list: unknown) => live && setFound({ date: planDate, issue: findDailyIssue(list, planDate) }),
        () => live && setFound({ date: planDate, issue: null }),
      );
    return () => {
      live = false;
    };
  }, [planDate, token]);
  return found?.date === planDate ? found.issue : null;
}

function Slip({ date, planDate, lines, onSend }: { date: string; planDate: string; lines: string[]; onSend: () => void }) {
  const [note, setNote] = useState("");
  const [token, setToken] = useState(loadToken);
  const [busy, setBusy] = useState(false);
  const issue = useDailyIssue(planDate, token);
  const text = lines.join("\n");
  // With a saved token: comment on the plan's issue directly, or, without
  // one found, create a log issue.
  const logNow = async () => {
    if (!text || busy) return;
    setBusy(true);
    const { url, init } = issue ? commentRequest(issue, text, token) : logIssueRequest(date, text, token);
    try {
      const res = await fetch(url, init);
      if (!res.ok) {
        setNote(logIssueError(res.status));
        return;
      }
      const made = (await res.json()) as { number?: number };
      onSend();
      setNote(
        issue
          ? `Commented on #${issue.number}. These show as logged here a few minutes after GitHub runs it.`
          : `Sent as issue #${made.number ?? "?"}. These show as logged here a few minutes after GitHub runs it.`,
      );
    } catch {
      setNote("Couldn't reach GitHub. Use Log on GitHub instead.");
    } finally {
      setBusy(false);
    }
  };
  const keep = (t: string) => {
    saveToken(t);
    setToken(t);
    setNote(t ? "Token saved in this browser. Log now sends straight to GitHub." : "Token forgotten.");
  };
  const pasteNote = (n: number) => `Copied. Paste the lines as a comment on #${n} and press Comment.`;
  return (
    <aside className="slip" aria-label="Log">
      <h2>Log</h2>
      <pre>{text || "Grade a problem and it appears here."}</pre>
      {token && (
        <button className="send" onClick={() => void logNow()} disabled={!text || busy}>
          {busy ? "Sending…" : "Log now"}
        </button>
      )}
      {/* Always the same <a>, so the click that sends it is never on an element React just replaced. */}
      <a
        className={token ? "btn" : "btn send"}
        href={text ? (issue ? issue.url : logIssueUrl(date, text)) : undefined}
        aria-disabled={!text}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => {
          if (!text) return e.preventDefault();
          // onSend clears the grades, and with them this link's href. React
          // re-renders before the click handler returns, and the browser
          // follows the link only after that, by which time there is no href
          // left to follow. Waiting one task lets the GitHub tab open first.
          if (!issue) {
            setTimeout(onSend, 0);
            setNote("Opened on GitHub. Submit the issue there to log these.");
          } else if (copyNow(text)) {
            setTimeout(onSend, 0);
            setNote(pasteNote(issue.number));
          } else {
            // The lines stay on the slip until they are copied.
            navigator.clipboard.writeText(text).then(
              () => {
                onSend();
                setNote(pasteNote(issue.number));
              },
              () => setNote(`Couldn't copy. Copy the lines above and paste them as a comment on #${issue.number}.`),
            );
          }
        }}
      >
        Log on GitHub
      </a>
      <p className="small soft">
        {note ||
          (issue
            ? token
              ? `Log now comments on #${issue.number}, the plan's issue, for you. Log on GitHub copies the lines and opens #${issue.number} for you to paste them.`
              : `Copies these lines and opens #${issue.number}, the plan's issue. Paste them as a comment, and they show as logged here a few minutes later.`
            : token
              ? "Log now creates a log issue for you. Log on GitHub opens it for you to check and submit."
              : "Opens a new GitHub issue with these lines filled in. Submit it, and they show as logged here a few minutes later.")}
      </p>
      <TokenSetup token={token} onSave={keep} />
    </aside>
  );
}

function TokenSetup({ token, onSave }: { token: string; onSave: (token: string) => void }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  if (token) {
    return (
      <div className="row small soft">
        <span>One-tap logging is on in this browser.</span>
        <button onClick={() => onSave("")}>Forget token</button>
      </div>
    );
  }
  if (!open) {
    return (
      <div className="row">
        <button onClick={() => setOpen(true)}>Set up one-tap logging</button>
      </div>
    );
  }
  return (
    <form
      className="token"
      onSubmit={(e) => {
        e.preventDefault();
        const t = draft.trim();
        if (!t) return;
        onSave(t);
        setDraft("");
        setOpen(false);
      }}
    >
      <label htmlFor="token" className="small">
        GitHub token
      </label>
      <input
        id="token"
        type="password"
        autoComplete="off"
        spellCheck={false}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
      />
      <p className="small soft">
        <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener noreferrer">
          Create a fine-grained token
        </a>{" "}
        for the GoCode repository only, with Issues: Read and write. It stays in this browser, and anyone using this
        browser can log with it.
      </p>
      <div className="row">
        <button type="submit" disabled={!draft.trim()}>
          Save token
        </button>
        <button type="button" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function Board({ problems, state, today, planIds }: { problems: Problem[]; state: State; today: string; planIds: string[] }) {
  const [info, setInfo] = useState("Point at a number for details.");
  const served = useMemo(() => servedIds(state), [state]);
  const groups = useMemo(() => byCategory(problems), [problems]);
  const tally = { fresh: 0, fading: 0, faded: 0, shown: 0, unseen: 0 };

  const rows = groups.map(([category, ps]) => (
    <div className="cat" key={category}>
      <span>{category}</span>
      <div className="tiles">
        {ps.map((p) => {
          const { group, ink, detail } = memory(state, served, p.id, today);
          tally[group]++;
          let cls = inkClass("t", ink);
          if (group === "shown") cls += " seen";
          if (planIds.includes(p.id)) cls += " today";
          const label = `#${p.id} ${p.title} (${DIFFICULTY_NAME[p.difficulty]}): ${detail}`;
          const show = () => setInfo(label);
          return (
            <button key={p.id} className={cls} style={inkStyle(ink)} aria-label={label} onMouseEnter={show} onFocus={show} onClick={show}>
              {p.id}
            </button>
          );
        })}
      </div>
    </div>
  ));

  const key: [string, CSSProperties][] = [
    [`Fresh: ${tally.fresh}`, { background: "rgb(var(--ink-rgb))" }],
    [`Fading: ${tally.fading}`, { background: "rgb(var(--ink-rgb) / .45)" }],
    [`Faded: ${tally.faded}`, { background: "rgb(var(--ink-rgb) / .06)" }],
    [`Shown, not logged: ${tally.shown}`, {}],
    [`Not seen: ${tally.unseen}`, { borderColor: "transparent" }],
  ];
  if (planIds.length) key.push(["In the plan", { boxShadow: "0 0 0 2px var(--mark)", borderColor: "transparent" }]);

  return (
    <section className="stack" aria-label="Memory board">
      <h2>Ink board</h2>
      <p className="soft small measure">
        Every problem in the set. A number prints darker the better you should remember it, and fades as its review
        date passes. The fade is an estimate: 90% on the day a review is due.
      </p>
      <div className="key">
        {key.map(([text, style]) => (
          <span key={text}>
            <i style={style} />
            {text}
          </span>
        ))}
      </div>
      <p className="info" aria-live="polite">
        {info}
      </p>
      <div className="board">{rows}</div>
    </section>
  );
}
