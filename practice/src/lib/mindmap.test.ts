import { describe, expect, it } from "vitest";
import { clickPath, findPlaces, nodesAt, openPath, parseMindMap, places } from "./mindmap";
import { parseRows } from "./practice";

const row = (section: string, name: string, slug: string, path: string) =>
  `| ${section} | ${name} | [L](https://example.com/problems/${slug}/) | [a](go/dsa/${path}.go#L4) | [b](python/dsa/${path}.py#L7) |`;

const rows = parseRows(
  [
    "| Problem Tag | Problem Name | Link | Go Source | Python Source |",
    "|---|---|---|---|---|",
    row("Breadth-First Search", "127. Word Ladder", "word-ladder", "bfs/word_ladder"),
    row("Breadth-First Search", "994. Rotting Oranges", "rotting-oranges", "bfs/oranges"),
    row("Breadth-First Search (Bidirectional)", "127. Word Ladder", "word-ladder", "bfs/bidirectional"),
    row("Dynamic Programming", "198. House Robber", "house-robber", "dp/robber"),
    row("Dynamic Programming", "787. Cheapest Flights Within K Stops", "cheapest-flights", "dp/cheapest"),
    row("Shortest Path (Bellman-Ford)", "787. Cheapest Flights Within K Stops", "cheapest-flights", "shortest_path/bellman_ford"),
    row("Shortest Path (Dijkstra)", "787. Cheapest Flights Within K Stops", "cheapest-flights", "shortest_path/dijkstra"),
  ].join("\n"),
);

const block = (...lines: string[]) =>
  ["```mermaid", "---", "config:", "  mindmap:", "    maxNodeWidth: 340", "---", "mindmap", ...lines, "```"].join("\n");

const md = [
  "# DSA mind map",
  "## Overview",
  block("  root((DSA))", "    Graphs", '      ["`BFS · 2', 'Shortest path · 1`"]'),
  "## Graphs",
  block(
    "  root((Graphs))",
    "    BFS",
    '      ["`**States as nodes**',
    '127 Word Ladder ⇄`"]',
    '      ["`**From both ends**',
    "127 Word Ladder ⇄",
    '994 Rotting Oranges`"]',
    "    Shortest path",
    '      ["`**Dijkstra**',
    '787 Cheapest Flights ⇄`"]',
    '      ["`**Bellman-Ford, k+1 rounds**',
    '787 Cheapest Flights ⇄`"]',
  ),
  "Templates: [BFS](notes/dsa_templates/bfs/) · [Shortest path](notes/dsa_templates/shortest_path/)",
  "## Dynamic programming",
  block(
    '  root(("`Dynamic',
    'programming`"))',
    "    State per step",
    '      ["`**Take or skip**',
    "198 House Robber",
    '9999 Not in the README`"]',
    '      ["`**Rounds over edges**',
    '787 Cheapest Flights ⇄`"]',
    "    Bitmask DP",
    '      ["`**State is a set of cities**',
    'TSP, not on LeetCode`"]',
  ),
  "Templates: [DP](notes/dsa_templates/dp/) · [Bitmask DP](notes/dsa_templates/bitmask/)",
].join("\n\n");

const root = parseMindMap(md, rows);
const at = (...path: number[]) => nodesAt(root, path).at(-1)!;

describe("parseMindMap", () => {
  it("reads families, tags, techniques and problems, without the overview or the config", () => {
    expect(root.kids.map((f) => [f.name, f.count])).toEqual([
      ["Graphs", 3],
      ["Dynamic programming", 3],
    ]);
    expect(at(0).kids.map((t) => t.name)).toEqual(["BFS", "Shortest path"]);
    expect(at(0, 0).kids.map((t) => [t.name, t.count])).toEqual([
      ["States as nodes", 1],
      ["From both ends", 2],
    ]);
  });

  it("counts a problem in several boxes once", () => {
    expect(at(0, 0).count).toBe(2);
    expect(root.count).toBe(5);
  });

  it("takes the full title and link from the README, and the short name when it has no row", () => {
    expect(at(0, 1, 0, 0)).toMatchObject({
      name: "Cheapest Flights",
      problem: {
        id: "787",
        title: "Cheapest Flights Within K Stops",
        url: "https://example.com/problems/cheapest-flights/",
        twice: true,
      },
    });
    expect(at(1, 0, 0, 1).problem).toEqual({ id: "9999", title: "Not in the README", url: "", links: [], twice: false });
  });

  it("links the solution that uses the technique", () => {
    const go = (...path: number[]) => at(...path).problem!.links[0];
    expect(go(0, 1, 0, 0)).toBe("go/dsa/shortest_path/dijkstra.go#L4"); // the section names the technique
    expect(go(0, 1, 1, 0)).toBe("go/dsa/shortest_path/bellman_ford.go#L4");
    expect(go(1, 0, 1, 0)).toBe("go/dsa/dp/cheapest.go#L4"); // the tag's folder
    expect(go(0, 0, 0, 0)).toBe("go/dsa/bfs/word_ladder.go#L4"); // the same order
    expect(go(0, 0, 1, 0)).toBe("go/dsa/bfs/bidirectional.go#L4");
  });

  it("finds each tag's template, by its name or by where its problems are", () => {
    expect(at(0, 0).template).toEqual({ name: "BFS", path: "notes/dsa_templates/bfs/" });
    expect(at(1, 0).template).toEqual({ name: "DP", path: "notes/dsa_templates/dp/" });
    expect(at(1, 1).template).toEqual({ name: "Bitmask DP", path: "notes/dsa_templates/bitmask/" });
  });

  it("keeps a line without a number, and never the site's name", () => {
    expect(at(1, 1, 0, 0)).toMatchObject({ name: "TSP, not on LC", count: 0, problem: { id: "", links: [] } });
    expect(JSON.stringify(root)).not.toMatch(/leetcode/i);
  });

  it("works without the README, and gives an empty map for a file it can't read", () => {
    expect(parseMindMap(md, []).count).toBe(5);
    expect(parseMindMap(md.replaceAll("\n", "\r\n"), rows)).toEqual(root);
    for (const text of ["", "404: Not Found", "## Overview\n\ntext"]) expect(parseMindMap(text, rows).kids).toEqual([]);
  });
});

describe("opening and closing", () => {
  it("opens a technique's only problem with it, and closes both together", () => {
    expect(openPath(root, [0, 0, 0])).toEqual([0, 0, 0, 0]);
    expect(openPath(root, [0, 0, 1])).toEqual([0, 0, 1]);
    expect(clickPath(root, [0, 0, 0, 0], [0, 0, 0])).toEqual([0, 0]);
    expect(clickPath(root, [0, 0, 0, 0], [0, 0, 0, 0])).toEqual([0, 0]);
  });

  it("opens another branch, or closes the one clicked", () => {
    expect(clickPath(root, [0, 0, 1, 1], [1])).toEqual([1]);
    expect(clickPath(root, [0, 0, 1, 1], [0, 0, 1, 0])).toEqual([0, 0, 1, 0]);
    expect(clickPath(root, [0, 0, 1, 1], [0, 0, 1, 1])).toEqual([0, 0, 1]);
    expect(clickPath(root, [0, 0, 1, 1], [0])).toEqual([]);
  });

  it("stops where the map no longer has a node", () => {
    expect(nodesAt(root, [0, 9, 0]).map((n) => n.name)).toEqual(["Graphs"]);
  });
});

describe("findPlaces", () => {
  const names = (q: string) => findPlaces(places(root), q).map((p) => p.node.problem?.id || p.node.name);

  it("finds problems by the start of their number, in every box they are in", () => {
    expect(names("7")).toEqual(["787", "787", "787"]);
    expect(names("1")).toEqual(["127", "127", "198"]);
  });

  it("finds tags, techniques and problems by name, those starting with the text first", () => {
    expect(names("bfs")).toEqual(["BFS"]);
    expect(names("st").slice(0, 4)).toEqual([
      "State per step",
      "States as nodes",
      "State is a set of cities",
      "Shortest path",
    ]);
    expect(names("within k")).toEqual(["787", "787", "787"]);
    expect(names("both")).toEqual(["From both ends"]);
  });

  it("finds nothing for no text or no match", () => {
    expect(names("  ")).toEqual([]);
    expect(names("zzz")).toEqual([]);
  });
});
