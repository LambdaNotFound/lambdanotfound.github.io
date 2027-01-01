// Builds the page for the browser checks and serves it with GoCode's working
// tree as its data. Everything it writes goes in the folder it is given.

import { execFile } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync } from "node:fs";
import { createServer } from "node:http";
import { basename, extname, join, resolve } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

const PRACTICE = resolve(import.meta.dirname, "..");
const WORKSPACE = resolve(PRACTICE, "../..");

function firstThatExists(what, setting, ...folders) {
  const found = folders.find((f) => f && existsSync(f));
  if (!found) throw new Error(`No clone of ${what} at ${folders.filter(Boolean).join(" or ")}. Set ${setting} to its folder.`);
  return found;
}

export const GOCODE = firstThatExists("GoCode", "GOCODE", process.env.GOCODE, join(WORKSPACE, "GoCode"));
const DESIGNS = firstThatExists(
  "system-design",
  "DESIGNS",
  process.env.DESIGNS,
  join(PRACTICE, "designs-src"),
  join(WORKSPACE, "system-design"),
);

/** A design to open: the first one the build finds. */
export const DESIGN = readdirSync(join(DESIGNS, "design_docs"))
  .sort()
  .find((slug) => existsSync(join(DESIGNS, "design_docs", slug, "rfc.md")));

export const readGoCode = (path) => readFileSync(join(GOCODE, path), "utf8");

/**
 * Builds the working tree, or a commit when one is named, into `out`. It
 * builds from a copy, so the repository's own dist/ and designs-src/ stay as
 * they are.
 */
export async function build(out, commit) {
  const src = `${out}-src`;
  mkdirSync(src);
  if (commit) {
    await run("git", ["-C", PRACTICE, "archive", "-o", `${src}.tar`, commit, "."]);
    await run("tar", ["-xf", `${src}.tar`, "-C", src]);
  } else {
    const skip = new Set(["node_modules", "designs-src", "dist", "browser"].map((name) => join(PRACTICE, name)));
    cpSync(PRACTICE, src, { recursive: true, filter: (path) => !skip.has(path) });
  }
  symlinkSync(join(PRACTICE, "node_modules"), join(src, "node_modules"));
  symlinkSync(DESIGNS, join(src, "designs-src"));
  await run(join(src, "node_modules/.bin/vite"), ["build", "--outDir", out], {
    cwd: src,
    env: { ...process.env, VITE_DATA_BASE: "/data/" },
  });
}

const TYPES = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
};

/**
 * Serves one build at /practice/ and its data at /data/. `state` replaces
 * GoCode's state.json, and a path added to `missing` answers 404. `asked`
 * lists what the page requested.
 */
export async function serve(dist, { state } = {}) {
  const asked = [];
  const missing = new Set();
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
    const [, root, name] = path.match(/^\/(practice|data)\/(.*)$/) ?? [];
    const file = name || "index.html";
    asked.push(file);
    try {
      if (!root || missing.has(file)) throw new Error("not served");
      const body =
        state && basename(file) === "state.json"
          ? JSON.stringify(state)
          : readFileSync(join(root === "data" ? GOCODE : dist, file));
      res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "text/plain; charset=utf-8" }).end(body);
    } catch {
      res.writeHead(404).end("404: Not Found");
    }
  });
  await new Promise((ready) => server.listen(0, "127.0.0.1", ready));
  return { url: `http://127.0.0.1:${server.address().port}/practice/`, asked, missing };
}
