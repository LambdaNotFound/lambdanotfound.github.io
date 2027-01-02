// Turns GoCode's dsa_mind_map.md into the tree the Mind Map tab opens: root,
// families, tags, techniques, problems. Pure, like practice.ts, so Vitest
// covers it.
//
// Each family is a "## " section with one Mermaid mindmap: tags are indented
// four spaces, and each box six spaces in is a technique, its name in bold on
// the first line and one problem per line after it ("56 Merge Intervals ⇄").
// The first map is the overview and is skipped. GoCode's
// scripts/check_mind_map.py reads the same shape, and its CI runs that.

import type { Row } from "./practice";
import { maskSiteName } from "./snippet";

export interface MapNode {
  name: string;
  /** Distinct numbered problems at or below this node. */
  count: number;
  kids: MapNode[];
  /** Set on tags that have a template folder. */
  template?: { name: string; path: string };
  /** Set on the last level only. */
  problem?: MapProblem;
  /** In the knowledge map, set on the last level: the place in the Learning tab. */
  href?: string;
}

export interface MapProblem {
  id: string; // "" for a line without a number (TSP)
  title: string; // the README's full title, or the map's short one
  url: string;
  links: string[]; // the solution that uses this technique, as the README links it
  twice: boolean; // marked ⇄: in more than one box, one per way it is solved
}

/** The knowledge map's link to a chapter as a whole, beside the links to its sections. */
export const WHOLE = "Whole chapter";

const BOX = '      ["`';
const END = '`"]';

type Box = { name: string; lines: string[] };

/** The tags of one Mermaid block, each with its boxes. */
function parseBlock(block: string): { name: string; boxes: Box[] }[] {
  const lines = block.split("\n");
  const tags: { name: string; boxes: Box[] }[] = [];
  let box: string[] | null = null;
  // Everything above the "mindmap" line is Mermaid config.
  for (const line of lines.slice(lines.indexOf("mindmap") + 1)) {
    if (box) box.push(line);
    else if (line.startsWith(BOX)) box = [line.slice(BOX.length)];
    else {
      const tag = line.match(/^ {4}([^ [(].*)$/);
      if (tag) tags.push({ name: tag[1].trim(), boxes: [] });
      continue;
    }
    const last: string = box[box.length - 1];
    if (!last.endsWith(END)) continue;
    box[box.length - 1] = last.slice(0, -END.length);
    const [name, ...rest] = box.map((s) => s.replace(/\*\*/g, "").trim());
    tags.at(-1)?.boxes.push({ name, lines: rest.filter(Boolean) });
    box = null;
  }
  return tags;
}

/** The tag folder a README row's solution is in: "bfs" for go/dsa/bfs/x.go#L4. */
const folderOf = (row: Row) => row.paths.map((p) => p.match(/^\w+\/dsa\/(\w+)\//)?.[1]).find(Boolean) ?? "";

function commonest(names: string[]): string {
  const n = new Map<string, number>();
  for (const s of names) if (s) n.set(s, (n.get(s) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
}

/**
 * The README row for one line of the map. A problem solved several ways has a
 * row per solution, normally in different tag folders. When one folder holds
 * two, as for 787 (Dijkstra and Bellman-Ford), the row whose section names the
 * technique wins; failing that, the map and the README list them in the same
 * order, as for 127.
 */
function pickRow(rows: Row[], folder: string, technique: string, nth: number): Row | undefined {
  const here = rows.filter((r) => folderOf(r) === folder);
  const from = here.length ? here : rows;
  const named = from.find((r) => {
    const variant = r.section.match(/\((.+)\)/)?.[1].toLowerCase();
    return variant && technique.toLowerCase().includes(variant);
  });
  return named ?? from[Math.min(nth, from.length - 1)];
}

const branch = (name: string, kids: MapNode[]): MapNode => ({
  name: maskSiteName(name),
  count: new Set(leaves(kids).flatMap((p) => p.id || [])).size,
  kids,
});

const leaves = (nodes: MapNode[]): MapProblem[] => nodes.flatMap((n) => (n.problem ? [n.problem] : leaves(n.kids)));

/** The whole map as one tree. A file it can't read gives a root with no kids. */
export function parseMindMap(md: string, rows: Row[]): MapNode {
  const byId = new Map<string, Row[]>();
  for (const r of rows) byId.set(r.id, [...(byId.get(r.id) ?? []), r]);
  const seen = new Map<string, number>(); // "bfs 127" -> lines so far

  const sections = md
    .replace(/\r\n?/g, "\n")
    .split(/^## /m)
    .flatMap((text) => {
      const block = text.match(/^```mermaid\n([\s\S]*?)^```/m)?.[1];
      return block ? [{ name: text.split("\n", 1)[0].trim(), text, block }] : [];
    })
    .slice(1);

  const families = sections.map(({ name, text, block }) => {
    const templates = [...text.matchAll(/\[([^\]]+)\]\((notes\/dsa_templates\/(\w+)\/)\)/g)].map((m) => ({
      name: m[1],
      path: m[2],
      folder: m[3],
    }));
    const tags = parseBlock(block).map((tag) => {
      const numbers = tag.boxes.flatMap((b) => b.lines.flatMap((l) => l.match(/^\d+(?= )/)?.[0] ?? []));
      // A tag split over several branches ("One dimension", "Knapsack") has no
      // template under its own name: its problems say which folder it is.
      const folder =
        templates.find((t) => t.name === tag.name)?.folder ??
        commonest(numbers.flatMap((n) => (byId.get(n) ?? []).map(folderOf)));
      const template = templates.find((t) => t.folder === folder);
      const techniques = tag.boxes.map((box) =>
        branch(
          box.name,
          box.lines.map((line): MapNode => {
            const twice = line.includes("⇄");
            const text = line.replace("⇄", "").trim();
            const [, id, short] = text.match(/^(\d+) (.+)$/) ?? ["", "", text];
            const key = `${folder} ${id}`;
            const nth = seen.get(key) ?? 0;
            seen.set(key, nth + 1);
            const row = id ? pickRow(byId.get(id) ?? [], folder, box.name, nth) : undefined;
            const label = maskSiteName(short);
            return {
              name: label,
              count: id ? 1 : 0,
              kids: [],
              problem: { id, title: row?.title || label, url: row?.url ?? "", links: row?.paths ?? [], twice },
            };
          }),
        ),
      );
      return { ...branch(tag.name, techniques), template: template && { name: template.name, path: template.path } };
    });
    return branch(name, tags);
  });
  return branch("DSA", families);
}

// --- moving around in it ---

/** Which kid to open at each level: [family, tag, technique, problem]. */
export type Path = number[];

export const PROBLEM_DEPTH = 4;

export const samePath = (a: Path, b: Path) => a.length === b.length && a.every((v, i) => v === b[i]);

/** The nodes along a path, stopping where the map has none (it may have been edited since). */
export function nodesAt(root: MapNode, path: Path): MapNode[] {
  const out: MapNode[] = [];
  let node: MapNode | undefined = root;
  for (const i of path) {
    node = node.kids[i];
    if (!node) break;
    out.push(node);
  }
  return out;
}

/** Opening a technique that holds a single problem opens the problem too. */
export function openPath(root: MapNode, path: Path): Path {
  const node = nodesAt(root, path).at(-1);
  return path.length === PROBLEM_DEPTH - 1 && node?.kids.length === 1 && node.kids[0].problem ? [...path, 0] : path;
}

/** Where a click on a node leads: into it, or back out when it was open. */
export function clickPath(root: MapNode, open: Path, at: Path): Path {
  if (!samePath(open.slice(0, at.length), at)) return openPath(root, at);
  const up = at.slice(0, -1);
  // Closing a technique's only problem closes the technique, or it would show
  // as open with nothing chosen in it.
  return at.length === PROBLEM_DEPTH && samePath(openPath(root, up), at) ? up.slice(0, -1) : up;
}

export interface Place {
  path: Path;
  node: MapNode;
  /** The nodes above it, outermost first, without the root. */
  above: MapNode[];
}

/** Every node of the map, top to bottom. */
export function places(root: MapNode, path: Path = [], above: MapNode[] = []): Place[] {
  return root.kids.flatMap((node, i) => {
    const at = [...path, i];
    return [{ path: at, node, above }, ...places(node, at, [...above, node])];
  });
}

/**
 * Search: a number finds problems whose number starts with it, and text finds
 * tags, techniques and problems, by the map's short name or the full title.
 * Names that start with the text come first.
 */
export function findPlaces(all: Place[], query: string): Place[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  if (/^\d+$/.test(q)) {
    return all
      .filter((p) => p.node.problem?.id.startsWith(q))
      .sort((a, b) => Number(a.node.problem!.id) - Number(b.node.problem!.id));
  }
  const rank = ({ node }: Place) => {
    const names = [node.name, node.problem?.title ?? ""].map((s) => s.toLowerCase());
    if (names.some((s) => s.startsWith(q))) return 0;
    return names.some((s) => s.includes(q)) ? 1 : 2;
  };
  return all
    .filter((p) => rank(p) < 2)
    .sort((a, b) => rank(a) - rank(b) || a.path.length - b.path.length);
}
