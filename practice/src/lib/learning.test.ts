import { describe, expect, it } from "vitest";
import {
  BOOKS,
  PLAN,
  anchor,
  bookList,
  chapterPaths,
  pagesOf,
  parseLearning,
  parseProse,
  parseQuiz,
  searchBooks,
  topicMap,
  weekOn,
} from "./learning";
import { places } from "./mindmap";

const K8S = "notes/interview_prep/kubernetes/";
const INF = "notes/interview_prep/inference/";

const books = `# Books

The [page](https://example.com/x.md) shows these. Copy [one](interview_prep/kubernetes/README.md).

- [Kubernetes](interview_prep/kubernetes/README.md)
- [Inference](interview_prep/inference/README.md)
`;

const readme = `# Kubernetes from use to build

For engineers.

**The main idea:** a database plus loops. See [chapter 1](01_control_loop.md).

## Part 1: The core model

1. [The control loop](01_control_loop.md): how a record becomes a process
2. [Pods and resources](02_pod_resources.md): requests and limits

## Part 2: Building a platform

3. [Operators](10_operators.md)

## Setup

1. Not a chapter

See [PID 1](02_pod_resources.md#pid-1-and-signals).
`;

const chapter1 = `# 1. The control loop

Loops. Next is [pods](02_pod_resources.md#pid-1-and-signals).

## Who does what

The [other book](../inference/02_prefill.md#two-phases) and [a file](labs/kind.yaml).

\`\`\`bash
## not a heading
\`\`\`

## Quiz

**1. Who *starts* a pod?**

- A. The scheduler
- B. The kubelet, see [pods](02_pod_resources.md)

<details>
<summary>Answer</summary>

**B.** The scheduler only picks the node.

</details>

**2. Which two? Choose two.**

- A. One
- B. Two
- C. Three

<details>
<summary>Answer</summary>

**A, C.** Because.

- A list too.

</details>

**3. No answer fits?**

- A. One

<details>
<summary>Answer</summary>

**D.** There is no D.

</details>

## Hands-on

<details>
<summary>What \`happened\`</summary>

- It came back.

</details>

After.

## Check yourself

Say it.
`;

const chapter2 = `# 2. Pods

Intro.

## PID 1 and signals

SIGTERM. LeetCode is [here](https://leetcode.com/x), and [back](01_control_loop.md).
`;

const inferenceReadme = `# Inference from zero

**The main idea:** memory.

## Part 1: One GPU

1. [The whole picture](01_picture.md)
2. [Prefill and decode](02_prefill.md): two phases
`;

const plan = `# Prep

## Summary

Left out.

## 3-week plan

| Dates | Starts Monday 2027-01-04, ends 2027-01-24 |

### The main project

Build it. Read the [book](inference/README.md).

| Week | Dates | Topic | [K8s](kubernetes/README.md) | [Inference](inference/README.md) | [Rust](rust/README.md) | Mock |
|---|---|---|---|---|---|---|
| 1 | 01/04–01/10 | The core | 1, 2 | 2 | 1 | None |
| 2 | 01/11–01/17 | Basics | | 1, 9 | | Rate limiter 3 |
| 3 | 01/18–01/24 | Operators | 3 | | | Platform |

### Week 1, day by day

[Two phases](inference/02_prefill.md#two-phases) and [K8s chapter 1](kubernetes/01_control_loop.md).

### Each week: output and pass check

**Week 2: Basics**
- Output: a thing.

**Week 3: Operators**
- Output: an operator.

### How to do a mock

Left out too.
`;

const all = new Map([
  [BOOKS, books],
  [`${K8S}README.md`, readme],
  [`${K8S}01_control_loop.md`, chapter1],
  [`${K8S}02_pod_resources.md`, chapter2],
  [`${K8S}10_operators.md`, "# 3. Operators\n\nOne page."],
  [`${INF}README.md`, inferenceReadme],
  [`${INF}01_picture.md`, "# 1. The whole picture\n\nText."],
  [`${INF}02_prefill.md`, "# 2. Prefill\n\nIntro.\n\n## Two phases\n\nText."],
  [PLAN, plan],
]);
const learning = parseLearning(all);
const [k8s, inference] = learning.books;
const [loop, pods] = k8s.parts[0].chapters;
const json = (x: unknown) => JSON.stringify(x);

describe("the books", () => {
  it("finds the books and their files from the list", () => {
    expect(bookList(books)).toEqual([
      { id: "kubernetes", papers: false, short: "Kubernetes", path: `${K8S}README.md` },
      { id: "inference", papers: false, short: "Inference", path: `${INF}README.md` },
    ]);
    expect(chapterPaths(`${K8S}README.md`, readme)).toEqual(["01_control_loop.md", "02_pod_resources.md", "10_operators.md"].map((f) => K8S + f));
  });

  it("needs only files and a line for a new book", () => {
    const more = new Map(all);
    more.set(BOOKS, `${books}- [Rust](rust/README.md)\n`);
    more.set("notes/rust/README.md", "# Rust\n\n**The main idea:** owners.\n\n## Part 1: Start\n\n1. [Owners](01_owners.md): who frees it\n");
    more.set("notes/rust/01_owners.md", "# 1. Owners\n\nText.\n\n## Moves\n\nA move.");
    const l = parseLearning(more);
    expect(l.books.map((b) => b.id)).toEqual(["kubernetes", "inference", "rust"]);
    expect(pagesOf(l.books[2]).map((c) => c.page)).toEqual(["rust", "rust/owners"]);
    expect(places(topicMap(l)).some((p) => p.node.href === "#learning/rust/owners/moves")).toBe(true);
    expect(l.books[2].parts[0].chapters[0].week).toBeUndefined();
  });

  it("keeps guides to papers apart, and maps each as one topic", () => {
    const more = new Map(all);
    more.set(BOOKS, `${books}\n## Papers\n\nTo add one, write its file.\n\n- [Papers](interview_prep/papers/README.md)\n`);
    const dir = "notes/interview_prep/papers/";
    more.set(`${dir}README.md`, "# Papers\n\n## Part 1: The model\n\n1. [GPT](01_gpt.md): one token\n2. [Orca](02_orca.md)\n");
    more.set(`${dir}01_gpt.md`, "# 1. GPT\n\nSee [pods](../kubernetes/02_pod_resources.md).\n\n## The one idea\n\nA loop.");
    more.set(`${dir}02_orca.md`, "# 2. Orca\n\n## The one idea\n\nEvery step.");
    more.set(PLAN, all.get(PLAN)!.replace("| Mock |", "| [Paper](papers/README.md) |").replace("| Rate limiter 3 |", "| 2 |"));
    const l = parseLearning(more);
    expect(l.books.map((b) => b.papers)).toEqual([false, false, true]);
    const [gpt, orca] = l.books[2].parts[0].chapters;
    expect(json(gpt.intro)).toContain("(#learning/kubernetes/pod_resources)");
    expect(orca.week).toBe(l.plan!.weeks.find((w) => w.chapters.some((c) => c.book === "Paper"))!.no);
    expect(places(topicMap(l)).slice(-4).map((p) => p.node.href ?? p.node.name)).toEqual(["Papers", "The model", "#learning/papers/gpt", "#learning/papers/orca"]);
    expect(searchBooks(l, "loop", l.books[2])[0].href).toBe("#learning/papers/gpt/the-one-idea");
  });

  it("opens a book with its main idea and the README's other sections", () => {
    expect([k8s.home.page, k8s.home.sections.map((s) => s.id)]).toEqual(["kubernetes", ["setup"]]);
    expect(json(k8s.home.intro)).toContain("a database plus loops");
    expect(json(k8s.home.sections)).toContain("(#learning/kubernetes/pod_resources/pid-1-and-signals)");
    expect(json(inference.home.intro)).toContain("memory");
  });

  it("reads the parts, chapters and notes the README lists", () => {
    expect(k8s.title).toBe("Kubernetes from use to build");
    expect(k8s.parts.map((p) => [p.title, p.chapters.map((c) => `${c.no} ${c.title}`)])).toEqual([
      ["The core model", ["1 The control loop", "2 Pods and resources"]],
      ["Building a platform", ["3 Operators"]],
    ]);
    expect([loop.page, loop.note]).toEqual(["kubernetes/control_loop", "How a record becomes a process"]);
  });

  it("cuts a chapter at its headings, and not inside code", () => {
    expect(loop.sections.map((s) => s.id)).toEqual(["who-does-what", "quiz", "hands-on", "check-yourself"]);
    expect(json(loop.sections[0].body)).toContain("## not a heading");
  });

  it("leaves out what is missing", () => {
    const some = new Map(all);
    for (const path of [`${K8S}02_pod_resources.md`, `${INF}README.md`, PLAN]) some.delete(path);
    const { books, plan } = parseLearning(some);
    expect(books.map((b) => b.id)).toEqual(["kubernetes"]);
    expect(books[0].parts[0].chapters).toHaveLength(1);
    expect(plan).toBeUndefined();
    expect(parseLearning(new Map()).books).toEqual([]);
  });
});

describe("text", () => {
  it("turns <details> into a block between its neighbors", () => {
    const body = loop.sections[2].body;
    expect(body.map((b) => b.kind)).toEqual(["details", "p"]);
    expect(body[0]).toMatchObject({ summary: "What `happened`", body: [{ kind: "list", items: ["It came back."] }] });
    expect(parseProse("a\n\nb")).toHaveLength(2);
  });

  it("keeps links between pages on the page, and sends the rest to GitHub", () => {
    expect(json(loop.intro)).toContain("(#learning/kubernetes/pod_resources/pid-1-and-signals)");
    expect(json(loop.sections[0].body)).toContain("(#learning/inference/prefill/two-phases)");
    expect(json(loop.sections[0].body)).toMatch(/\(https:\/\/github\.com\/[^)]*\/blob\/main\/notes\/interview_prep\/kubernetes\/labs\/kind\.yaml\)/);
    expect(json(k8s.home.intro)).toContain("(#learning/kubernetes/control_loop)");
  });

  it("hides the site's name but keeps the address of a link", () => {
    expect(json(pods.sections)).toContain("LC is [here](https://leetcode.com/x)");
  });

  it("makes GitHub's anchors", () => {
    expect(anchor("PV, PVC and `StorageClass`")).toBe("pv-pvc-and-storageclass");
    expect(anchor("How NVIDIA's plugin works?")).toBe("how-nvidias-plugin-works");
  });
});

describe("the quiz", () => {
  it("reads the questions, and leaves out one without a right answer", () => {
    const { quiz, text, body } = loop.sections[1];
    expect(quiz).toHaveLength(2);
    expect(quiz![0]).toMatchObject({ ask: "Who *starts* a pod?", right: [1], why: [{ kind: "p", text: "The scheduler only picks the node." }] });
    expect(quiz![0].options[1]).toBe("The kubelet, see [pods](#learning/kubernetes/pod_resources)");
    expect(quiz![1].right).toEqual([0, 2]);
    expect(quiz![1].why.map((b) => b.kind)).toEqual(["p", "list"]);
    expect([text, body]).toEqual([undefined, []]); // so the search doesn't give the answers away
  });

  it("finds none in plain text", () => {
    expect(parseQuiz("Just text.\n\n- A. a list")).toEqual([]);
  });
});

describe("the search", () => {
  const find = (q: string, open = k8s) => searchBooks(learning, q, open).map((h) => h.href);
  it("finds the sections that hold every word", () => {
    expect(find("sigterm")).toEqual(["#learning/kubernetes/pod_resources/pid-1-and-signals"]);
    expect(find("SIGTERM loops")).toEqual([]);
    expect(find("  ")).toEqual([]);
    expect(find("s.gterm")).toEqual([]); // a pattern's mark is only a letter here
  });

  it("puts the open book first, then the best match", () => {
    expect(find("text", inference)[0]).toMatch(/^#learning\/inference/);
    expect(find("memory")).toEqual(["#learning/inference"]);
    expect(find("pods")[0]).toBe("#learning/kubernetes/pod_resources");
  });

  it("shows the words around a match, without the marks", () => {
    const [hit] = searchBooks(learning, "database", k8s);
    expect(hit.around).toEqual(["The main idea: a ", "database", " plus loops. See chapter 1."]);
  });

  it("keeps quiz answers out", () => {
    expect(find("only picks")).toEqual([]);
  });
});

describe("the plan", () => {
  const p = learning.plan!;
  it("shows the schedule and each week's work only", () => {
    expect(p.title).toBe("3-week plan");
    expect(p.sections.map((s) => s.title)).toEqual(["All 3 weeks", "Week 1: The core", "Week 2: Basics", "Week 3: Operators"]);
    expect(json(p)).not.toContain("Left out");
    expect(json(p.intro)).toContain("Build it.");
  });

  it("links weeks, chapters and labs", () => {
    const table = json(p.sections[0].body);
    expect(table).toContain("[2](#learning/plan/week-2)");
    expect(table).toContain("[1](#learning/kubernetes/control_loop), [2](#learning/kubernetes/pod_resources)");
    expect(table).toContain("[1](#learning/inference/picture), 9"); // there is no chapter 9
    expect(table).toContain("Rate limiter 3"); // not a book's column
    expect(p.sections[0].body[0]).toMatchObject({ head: ["Week", "Dates", "Topic", "[K8s](#learning/kubernetes)", "[Inference](#learning/inference)", expect.stringContaining("Rust"), "Mock"] });
    expect(json(p.sections[1].body)).toContain("(#learning/inference/prefill/two-phases)");
    expect(p.weeks.map((w) => w.chapters.map((c) => `${c.book} ${c.page}`))).toEqual([
      ["K8s kubernetes/control_loop", "K8s kubernetes/pod_resources", "Inference inference/prefill"],
      ["Inference inference/picture"],
      ["K8s kubernetes/operators"],
    ]);
    expect([loop, pods, k8s.parts[1].chapters[0], ...inference.parts[0].chapters].map((c) => c.week)).toEqual([1, 1, 3, 2, 1]);
  });

  it("picks the week for a day", () => {
    const on = (day: string) => {
      const { week, when } = weekOn(p, day)!;
      return [week.no, when];
    };
    expect(on("2027-01-02")).toEqual([1, "next"]);
    expect(on("2027-01-04")).toEqual([1, "now"]);
    expect(on("2027-01-10")).toEqual([1, "now"]);
    expect(on("2027-01-11")).toEqual([2, "now"]);
    expect(on("2027-01-24")).toEqual([3, "now"]);
    expect(on("2027-01-25")).toEqual([3, "over"]);
    expect(weekOn({ ...p, start: "" }, "2027-01-04")).toBeUndefined();
  });
});

describe("the knowledge map", () => {
  const map = topicMap(learning);
  it("has the headings, without the exercises", () => {
    expect(places(map).map((p) => `${p.path.length} ${p.node.name}`)).toEqual([
      "1 Kubernetes",
      "2 The core model",
      "3 1. The control loop",
      "4 Whole chapter",
      "4 Who does what",
      "3 2. Pods and resources",
      "4 Whole chapter",
      "4 PID 1 and signals",
      "2 Building a platform",
      "3 3. Operators",
      "1 Inference",
      "2 One GPU",
      "3 1. The whole picture",
      "3 2. Prefill and decode",
      "4 Whole chapter",
      "4 Two phases",
    ]);
    expect(map.count).toBe(5);
  });

  it("links every last node to its place", () => {
    const links = places(map).flatMap((p) => p.node.href ?? []);
    expect(links).toContain("#learning/kubernetes/pod_resources/pid-1-and-signals");
    expect(links).toContain("#learning/inference/prefill/two-phases");
    expect(places(map).every((p) => !!p.node.href === (p.node.kids.length === 0))).toBe(true);
  });
});
