import { describe, expect, it } from "vitest";
import { GUIDE, K8S, PLAN, anchor, chapterFiles, parseLearning, parseProse, topicMap, weekOn } from "./learning";
import { places } from "./mindmap";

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
`;

const chapter1 = `# 1. The control loop

Loops. Next is [pods](02_pod_resources.md#pid-1-and-signals).

## Who does what

The [guide](../inference_infrastructure_guide.md#2-one-request-prefill-and-decode) and [a file](labs/kind.yaml).

\`\`\`bash
## not a heading
\`\`\`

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

const guide = `# Inference from zero

**The main idea:** memory.

- **One GPU:** Parts 1 to 2.
- **Practice:** Parts 3 to 3, which are labs.

## 1. The whole picture

Text.

## 2. One request: prefill and decode

Text.

## 3. Labs

### Lab 1. By hand (no GPU)

Do it.

## Code: the router

Go.
`;

const plan = `# Prep

## Summary

Left out.

## 3-week plan

| Dates | Starts Monday 2027-01-04, ends 2027-01-24 |

### The main project

Build it. Read the [guide](inference_infrastructure_guide.md).

| Week | Dates | Topic | K8s | Mock |
|---|---|---|---|---|
| 1 | 01/04–01/10 | The core | 1, 2 | None |
| 2 | 01/11–01/17 | Basics | | Rate limiter |
| 3 | 01/18–01/24 | Operators | 3 | Platform |

### Week 1, day by day

[Lab 1](inference_infrastructure_guide.md#lab-1-by-hand-no-gpu) and [K8s chapter 1](kubernetes/01_control_loop.md).

### Each week: output and pass check

**Week 2: Basics**
- Output: a thing.

**Week 3: Operators**
- Output: an operator.

### How to do a mock

Left out too.
`;

const all = new Map([
  [`${K8S}README.md`, readme],
  [`${K8S}01_control_loop.md`, chapter1],
  [`${K8S}02_pod_resources.md`, chapter2],
  [`${K8S}10_operators.md`, "# 3. Operators\n\nOne page."],
  [GUIDE, guide],
  [PLAN, plan],
]);
const learning = parseLearning(all);
const [k8s, inference] = learning.books;
const [loop, pods] = k8s.parts[0].chapters;
const json = (x: unknown) => JSON.stringify(x);

describe("the books", () => {
  it("reads the parts, chapters and notes the README lists", () => {
    expect(chapterFiles(readme)).toEqual(["01_control_loop.md", "02_pod_resources.md", "10_operators.md"]);
    expect(k8s.title).toBe("Kubernetes from use to build");
    expect(k8s.parts.map((p) => [p.title, p.chapters.map((c) => `${c.no} ${c.title}`)])).toEqual([
      ["The core model", ["1 The control loop", "2 Pods and resources"]],
      ["Building a platform", ["3 Operators"]],
    ]);
    expect([loop.page, loop.note]).toEqual(["kubernetes/control_loop", "How a record becomes a process"]);
  });

  it("cuts a chapter at its headings, and not inside code", () => {
    expect(loop.sections.map((s) => s.id)).toEqual(["who-does-what", "hands-on", "check-yourself"]);
    expect(json(loop.sections[0].body)).toContain("## not a heading");
  });

  it("cuts the one-file book into the parts its list names", () => {
    expect(inference.parts.map((p) => [p.title, p.chapters.map((c) => c.page)])).toEqual([
      ["One GPU", ["inference/the-whole-picture", "inference/one-request"]],
      ["Practice", ["inference/labs", "inference/code"]],
    ]);
    const [, two] = inference.parts[0].chapters;
    expect([two.title, two.note]).toEqual(["One request", "Prefill and decode"]);
    expect(two.source).toMatch(/inference_infrastructure_guide\.md#2-one-request-prefill-and-decode$/);
  });

  it("leaves out what is missing", () => {
    const some = new Map(all);
    for (const path of [`${K8S}02_pod_resources.md`, GUIDE, PLAN]) some.delete(path);
    const { books, plan } = parseLearning(some);
    expect(books.map((b) => b.id)).toEqual(["kubernetes"]);
    expect(books[0].parts[0].chapters).toHaveLength(1);
    expect(plan).toBeUndefined();
    expect(parseLearning(new Map()).books).toEqual([]);
  });
});

describe("text", () => {
  it("turns <details> into a block between its neighbors", () => {
    const body = loop.sections[1].body;
    expect(body.map((b) => b.kind)).toEqual(["details", "p"]);
    expect(body[0]).toMatchObject({ summary: "What `happened`", body: [{ kind: "list", items: ["It came back."] }] });
    expect(parseProse("a\n\nb")).toHaveLength(2);
  });

  it("keeps links between pages on the page, and sends the rest to GitHub", () => {
    expect(json(loop.intro)).toContain("(#learning/kubernetes/pod_resources/pid-1-and-signals)");
    expect(json(loop.sections[0].body)).toContain("(#learning/inference/one-request)");
    expect(json(loop.sections[0].body)).toMatch(/\(https:\/\/github\.com\/[^)]*\/blob\/main\/notes\/interview_prep\/kubernetes\/labs\/kind\.yaml\)/);
    expect(json(k8s.lead)).toContain("(#learning/kubernetes/control_loop)");
  });

  it("hides the site's name but keeps the address of a link", () => {
    expect(json(pods.sections)).toContain("LC is [here](https://leetcode.com/x)");
  });

  it("makes GitHub's anchors", () => {
    expect(anchor("PV, PVC and `StorageClass`")).toBe("pv-pvc-and-storageclass");
    expect(anchor("How NVIDIA's plugin works?")).toBe("how-nvidias-plugin-works");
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
    expect(table).toContain("Rate limiter");
    expect(p.sections[0].body[0]).toMatchObject({ head: ["Week", "Dates", "Topic", "K8s", "Mock"] });
    expect(json(p.sections[1].body)).toContain("(#learning/inference/labs/lab-1-by-hand-no-gpu)");
    expect([loop.week, pods.week, k8s.parts[1].chapters[0].week]).toEqual([1, 1, 3]);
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
      "3 2. One request",
    ]);
    expect(map.count).toBe(5);
  });

  it("links every last node to its place", () => {
    const links = places(map).flatMap((p) => p.node.href ?? []);
    expect(links).toContain("#learning/kubernetes/pod_resources/pid-1-and-signals");
    expect(links).toContain("#learning/inference/one-request");
    expect(places(map).every((p) => !!p.node.href === (p.node.kids.length === 0))).toBe(true);
  });
});
