// The Mind Map tab: two maps, each a tree that opens one branch at a time.
// The problem map is GoCode's dsa_mind_map.md, from families down to the
// problems each technique solves. The knowledge map is the Learning tab's
// headings, from books down to sections, and its last level links there.

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { Solution } from "./Solution";
import { inkClass, inkStyle } from "./ink";
import type { Loaded } from "./lib/data";
import {
  PROBLEM_DEPTH,
  WHOLE,
  clickPath,
  findPlaces,
  nodesAt,
  openPath,
  places,
  samePath,
  type MapNode,
  type Path,
  type Place,
} from "./lib/mindmap";
import { memory, pacificNow, servedIds, sourceUrl, type Memory } from "./lib/practice";

// The tree's five columns need this much room. Narrower, the map is an
// outline that opens in place.
const TREE_MIN = 820;

/** What a map button needs: where it is, whether it is open, and its number's shade. */
interface Pick {
  open: Path;
  inkOf: (id: string) => number | undefined;
  onPick: (at: Path, from: HTMLElement) => void;
}

/** The switch between the two maps, in the header of both. */
export function MapSwitch({ topics }: { topics: boolean }) {
  return (
    <nav className="seg" aria-label="Map">
      <a href="#map" aria-current={topics ? undefined : "true"}>
        Problems
      </a>
      <a href="#map/topics" aria-current={topics ? "true" : undefined}>
        Knowledge
      </a>
    </nav>
  );
}

/** The problem map. */
export function MindMap({ data, active }: { data: Loaded; active: boolean }) {
  const { map: root, state, problems } = data;
  const { box, detail, isTree, chain, open, go } = useMap(root, [0], active);
  const all = useMemo(() => places(root), [root]);

  const today = pacificNow(new Date()).date;
  const served = useMemo(() => servedIds(state), [state]);
  const inDeck = useMemo(() => new Set(problems.map((p) => p.id)), [problems]);
  const memoryOf = (id: string) => memory(state, served, id, today);

  const pick: Pick = {
    open,
    inkOf: (id) => memoryOf(id).ink,
    onPick: (at, from) => go(clickPath(root, open, at), from),
  };
  const problem = chain[PROBLEM_DEPTH - 1]?.problem;
  const details = problem && (
    <Detail
      key={open.join(".")} // a new problem starts with its code closed
      ref={detail}
      chain={chain}
      also={problem.id ? all.filter((p) => p.node.problem?.id === problem.id && !samePath(p.path, open)) : []}
      memory={!problem.id ? undefined : inDeck.has(problem.id) ? memoryOf(problem.id) : "not in the daily practice set"}
      onGo={go}
    />
  );

  return (
    <>
      <header>
        <p className="crumb">{root.count} problems by technique</p>
        <h1>Mind Map</h1>
        <MapSwitch topics={false} />
        <Find all={all} hint="Find a problem or technique" kinds={KINDS} onGo={go} />
        <p className="small soft">A shaded number is a problem you have logged: the stronger the shade, the better you should remember it.</p>
      </header>
      <div className="mm" ref={box}>
        {isTree ? (
          <>
            <Tree root={root} pick={pick} />
            {details}
          </>
        ) : (
          <Outline node={root} at={[]} pick={pick} details={details} />
        )}
      </div>
    </>
  );
}

/** The knowledge map. */
export function TopicMap({ root, active }: { root: MapNode; active: boolean }) {
  const { box, isTree, open, go } = useMap(root, [0, 0, 0], active);
  const all = useMemo(() => places(root).filter((p) => p.node.name !== WHOLE), [root]);
  const pick: Pick = {
    open,
    inkOf: () => undefined,
    onPick: (at, from) => go(clickPath(root, open, at), from),
  };
  const choose = (to: Path) => {
    const { href } = nodesAt(root, to).at(-1)!;
    if (href) location.hash = href;
    else go(to);
  };
  return (
    <>
      <header>
        <p className="crumb">{root.count} topics by book and chapter</p>
        <h1>Mind Map</h1>
        <MapSwitch topics />
        <Find all={all} hint="Find a topic" kinds={TOPIC_KINDS} onGo={choose} />
      </header>
      <div className="mm" ref={box}>
        {isTree ? <Tree root={root} pick={pick} /> : <Outline node={root} at={[]} pick={pick} details={null} />}
      </div>
    </>
  );
}

/** Which branch of a map is open, and the moves between branches. */
function useMap(root: MapNode, first: Path, active: boolean) {
  const [wanted, setWanted] = useState<Path>(first);
  const chain = nodesAt(root, wanted);
  const open = wanted.slice(0, chain.length); // shorter if the map changed under it
  const box = useRef<HTMLDivElement>(null);
  const detail = useRef<HTMLElement>(null);
  const isTree = useIsTree(box, active);

  // After a move, keep what was clicked where it was on screen: opening one
  // branch closes another, which may have been above it. Then bring the
  // details, or the place a search found, into view.
  const moved = useRef<{ from?: HTMLElement; top?: number } | null>(null);
  const go = (to: Path, from?: HTMLElement) => {
    moved.current = { from, top: from?.getBoundingClientRect().top };
    setWanted(openPath(root, to));
  };
  useLayoutEffect(() => {
    const move = moved.current;
    if (!move) return;
    moved.current = null;
    const node = box.current?.querySelector<HTMLElement>(`[data-path="${open.join(".")}"]`);
    if (move.from) {
      window.scrollBy({ top: move.from.getBoundingClientRect().top - move.top!, behavior: "instant" });
    } else {
      node?.focus({ preventScroll: true });
    }
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    (detail.current ?? (move.from ? null : node))?.scrollIntoView({
      block: move.from || isTree ? "nearest" : "center",
      behavior: still ? "instant" : "smooth",
    });
  });

  return { box, detail, isTree, chain, open, go };
}

/** Whether the map has room for the tree. A view that isn't showing has a width of its own, which doesn't count. */
function useIsTree(box: RefObject<HTMLDivElement | null>, active: boolean): boolean {
  const [isTree, setIsTree] = useState(true);
  useLayoutEffect(() => {
    if (!active) return;
    const measure = () => setIsTree(box.current!.clientWidth >= TREE_MIN);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [box, active]);
  return isTree;
}

function NodeButton({ node, at, pick }: { node: MapNode; at: Path; pick: Pick }) {
  const on = samePath(pick.open.slice(0, at.length), at);
  const { problem } = node;
  const props = {
    "data-path": at.join("."),
    onClick: (e: { currentTarget: HTMLElement }) => pick.onPick(at, e.currentTarget),
  };
  if (node.href) {
    return (
      <a className={node.name === WHOLE ? "node leaf whole" : "node leaf"} href={node.href}>
        <span>{node.name}</span>
        <span className="c">→</span>
      </a>
    );
  }
  if (!problem) {
    return (
      <button className="node" aria-expanded={on} {...props}>
        <span>{node.name}</span>
        {node.count > 0 && <span className="c">{node.count}</span>}
      </button>
    );
  }
  const ink = pick.inkOf(problem.id);
  return (
    <button className="node leaf" aria-pressed={on} {...props}>
      {problem.id && (
        <b className={inkClass("n", ink)} style={inkStyle(ink)}>
          {problem.id}
        </b>
      )}
      <span>{node.name}</span>
      {problem.twice && (
        <span className="c" title="Solved with more than one technique">
          ⇄
        </span>
      )}
    </button>
  );
}

/** One column per level, joined by curves; the open path is marked. */
function Tree({ root, pick }: { root: MapNode; pick: Pick }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const tree = box.current!;
    const wire = () => drawTree(tree);
    wire();
    // A column's height changes when its text wraps: at another width, or
    // once the web fonts arrive.
    const ro = new ResizeObserver(wire);
    for (const col of tree.querySelectorAll(".col")) ro.observe(col);
    return () => ro.disconnect();
  });
  const columns = [root, ...nodesAt(root, pick.open)].filter((n) => n.kids.length > 0);
  return (
    <div className="tree" ref={box}>
      <svg aria-hidden="true" />
      <div className="col">
        <div className="root">
          {root.name}
          <small>{root.count}</small>
        </div>
      </div>
      {columns.map((parent, depth) => {
        const above = pick.open.slice(0, depth);
        return (
          <div className="col" key={above.join(".")}>
            {parent.kids.map((node, i) => (
              <NodeButton key={i} node={node} at={[...above, i]} pick={pick} />
            ))}
          </div>
        );
      })}
    </div>
  );
}

/**
 * Centers each column on the node that opened it, within the height of the
 * first one, so nothing to the left moves when a branch opens. Then draws the
 * curves between them.
 */
function drawTree(tree: HTMLElement) {
  const cols = [...tree.querySelectorAll<HTMLElement>(".col")];
  const height = Math.max(...cols.slice(0, 2).map((c) => c.offsetHeight));
  tree.style.minHeight = `${Math.max(height, ...cols.map((c) => c.offsetHeight))}px`;
  let from = { x: 0, y: height / 2 };
  let quiet = "";
  let open = "";
  cols.forEach((col, depth) => {
    const top = Math.max(0, Math.min(height - col.offsetHeight, from.y - col.offsetHeight / 2));
    col.style.top = `${top}px`;
    let next = from;
    for (const el of [...col.children] as HTMLElement[]) {
      const y = top + el.offsetTop + el.offsetHeight / 2;
      const on = el.matches('[aria-expanded="true"], [aria-pressed="true"]');
      if (depth > 0) {
        const x = col.offsetLeft;
        const mid = (from.x + x) / 2;
        const path = `<path${on ? ' class="on"' : ""} d="M${from.x} ${from.y}C${mid} ${from.y} ${mid} ${y} ${x} ${y}"/>`;
        if (on) open += path;
        else quiet += path;
      }
      if (on || depth === 0) next = { x: col.offsetLeft + col.offsetWidth, y };
    }
    from = next;
  });
  tree.querySelector("svg")!.innerHTML = quiet + open; // the open path on top
}

/** The same map on a narrow screen: a list that opens in place. */
function Outline({ node, at, pick, details }: { node: MapNode; at: Path; pick: Pick; details: ReactNode }) {
  return (
    <ul className="outline">
      {node.kids.map((kid, i) => {
        const here = [...at, i];
        const on = samePath(pick.open.slice(0, here.length), here);
        return (
          <li key={i}>
            <NodeButton node={kid} at={here} pick={pick} />
            {on && (kid.problem ? details : <Outline node={kid} at={here} pick={pick} details={details} />)}
          </li>
        );
      })}
    </ul>
  );
}

interface DetailProps {
  ref: RefObject<HTMLElement | null>;
  chain: MapNode[]; // family, tag, technique, problem
  also: Place[]; // the other boxes this problem is in
  memory?: Memory | string;
  onGo: (to: Path) => void;
}

function Detail({ ref, chain, also, memory: m, onGo }: DetailProps) {
  const [, tag, technique, { problem }] = chain;
  const { id, title, url, links } = problem!;
  const line = typeof m === "string" ? m : m?.detail;
  return (
    <section className="found" ref={ref} aria-label="Problem">
      <h2>
        {url ? (
          <a href={url} target="_blank" rel="noopener noreferrer">
            {id}. {title}
          </a>
        ) : (
          [id, title].filter(Boolean).join(". ")
        )}
      </h2>
      <p className="small">
        <span className="soft">{tag.name} ›</span> {technique.name}
      </p>
      {also.length > 0 && (
        <p className="small">
          <span className="soft">Also solved with</span>{" "}
          {also.map((p, i) => (
            <span key={p.path.join(".")}>
              {i > 0 && ", "}
              <button className="jump" onClick={() => onGo(p.path)}>
                {p.above[2].name} ({p.above[1].name})
              </button>
            </span>
          ))}
        </p>
      )}
      {line && <p className="small soft">{line[0].toUpperCase() + line.slice(1)}.</p>}
      <Solution links={links}>
        {tag.template && (
          <a className="btn" href={sourceUrl(tag.template.path)} target="_blank" rel="noopener noreferrer">
            {tag.template.name} template
          </a>
        )}
      </Solution>
    </section>
  );
}

const KINDS = ["", "Family", "Tag", "Technique"];
const TOPIC_KINDS = ["", "Book", "Part", "Chapter", "Section"];
const MOST = 7;

interface FindProps {
  all: Place[];
  hint: string;
  kinds: string[]; // what each level of the map is called
  onGo: (to: Path) => void;
}

/** Jumps to a problem by number or name, or to any other node by name. */
function Find({ all, hint, kinds, onGo }: FindProps) {
  const [text, setText] = useState("");
  const [shown, setShown] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const hits = useMemo(() => findPlaces(all, text), [all, text]);
  const choose = (p: Place) => {
    setText("");
    setShown(false);
    onGo(p.path);
  };

  useEffect(() => {
    if (!shown) return;
    const away = (e: Event) => {
      if (!box.current?.contains(e.target as Node)) setShown(false);
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("focusin", away);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("focusin", away);
    };
  }, [shown]);

  return (
    <div
      className="find"
      ref={box}
      onKeyDown={(e) => {
        if (e.key === "Escape") setShown(false);
      }}
    >
      <input
        type="search"
        autoComplete="off"
        spellCheck={false}
        placeholder={hint}
        aria-label={hint}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setShown(true);
        }}
        onFocus={() => setShown(true)}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || !hits[0]) return;
          // Choosing moves the focus to a button, which this same key press
          // would go on to click.
          e.preventDefault();
          choose(hits[0]);
        }}
      />
      {shown && text.trim() && (
        <div className="hits">
          {hits.slice(0, MOST).map((p) => {
            const { problem } = p.node;
            return (
              <button key={p.path.join(".")} onClick={() => choose(p)}>
                <b className="n">{problem?.id}</b>
                <span>{problem?.title ?? p.node.name}</span>
                <span className="soft">
                  {problem
                    ? p.above.slice(1).map((n) => n.name).join(" › ")
                    : [kinds[p.path.length], ...p.above.slice(-1).map((n) => n.name)].join(" in ")}
                </span>
              </button>
            );
          })}
          <p className="small soft" role="status">
            {hits.length === 0 ? "Nothing matches." : hits.length > MOST ? `${hits.length - MOST} more. Keep typing.` : ""}
          </p>
        </div>
      )}
    </div>
  );
}
