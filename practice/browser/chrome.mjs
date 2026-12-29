// Drives a headless Chrome over its DevTools protocol, so the browser checks
// need no packages. Set CHROME to use another browser binary.

import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

// GitHub never resolves in here, so no check can post a log or read live data.
const BLOCKED = ["github.com", "*.github.com", "*.githubusercontent.com", "leetcode.com"];

const KEYS = { Enter: 13, Escape: 27 };

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** Starts Chrome with its profile in `profile`; screenshots go to `shots`. */
export async function launch({ profile, shots }) {
  mkdirSync(shots, { recursive: true });
  const chrome = spawn(
    CHROME,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-first-run",
      "--remote-debugging-port=0",
      `--user-data-dir=${profile}`,
      `--host-resolver-rules=${BLOCKED.map((host) => `MAP ${host} ~NOTFOUND`).join(", ")}`,
      "about:blank",
    ],
    { stdio: ["ignore", "ignore", "pipe"] },
  );
  const url = await new Promise((found, fail) => {
    let said = "";
    chrome.on("error", fail);
    chrome.on("exit", () => fail(new Error(`Chrome stopped before it was ready: ${said}`)));
    chrome.stderr.on("data", (chunk) => {
      said += chunk;
      const match = said.match(/ws:\/\/\S+/);
      if (match) found(match[0]);
    });
  });

  const ws = new WebSocket(url);
  await new Promise((open) => (ws.onopen = open));
  const waiting = new Map();
  const listeners = [];
  let lastId = 0;
  ws.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (!message.id) return listeners.forEach((listen) => listen(message));
    const { done, fail } = waiting.get(message.id);
    waiting.delete(message.id);
    if (message.error) fail(new Error(message.error.message));
    else done(message.result);
  };
  const send = (method, params = {}, sessionId) =>
    new Promise((done, fail) => {
      waiting.set(++lastId, { done, fail });
      ws.send(JSON.stringify({ id: lastId, method, params, sessionId }));
    });

  /** A page with its own storage. `errors` collects what it throws or logs as an error. */
  async function newPage(width, height, { dark = false, phone = false } = {}) {
    const { browserContextId } = await send("Target.createBrowserContext");
    const { targetId } = await send("Target.createTarget", { url: "about:blank", browserContextId });
    const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
    const call = (method, params) => send(method, params, sessionId);

    const errors = [];
    listeners.push((message) => {
      if (message.sessionId !== sessionId) return;
      const { exceptionDetails, type, args } = message.params;
      if (message.method === "Runtime.exceptionThrown") {
        errors.push(exceptionDetails.exception?.description ?? exceptionDetails.text);
      }
      if (message.method === "Runtime.consoleAPICalled" && type === "error") {
        errors.push(args.map((a) => a.value ?? a.description).join(" "));
      }
    });
    await call("Page.enable");
    await call("Runtime.enable");

    const resize = (w, h) =>
      call("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: phone });
    await resize(width, height);
    await call("Emulation.setEmulatedMedia", {
      features: [
        { name: "prefers-color-scheme", value: dark ? "dark" : "light" },
        { name: "prefers-reduced-motion", value: "reduce" },
      ],
    });

    /** Runs a function in the page. It sees only its arguments, not this file. */
    const run = async (fn, ...args) => {
      const { result, exceptionDetails } = await call("Runtime.evaluate", {
        expression: `(${fn})(...${JSON.stringify(args)})`,
        awaitPromise: true,
        returnByValue: true,
      });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      return result.value;
    };
    const until = async (fn, ...args) => {
      for (let i = 0; i < 100; i++) {
        if (await run(fn, ...args)) return;
        await sleep(50);
      }
      throw new Error(`never became true: ${fn} ${JSON.stringify(args)}`);
    };

    return {
      errors,
      resize,
      run,
      until,
      open: async (address) => {
        await call("Page.navigate", { url: address });
        await sleep(150);
      },
      click: async (selector) => {
        const [x, y] = await run((s) => {
          const r = document.querySelector(s).getBoundingClientRect();
          return [r.left + Math.min(r.width / 2, 60), r.top + r.height / 2];
        }, selector);
        for (const type of ["mousePressed", "mouseReleased"]) {
          await call("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
        }
      },
      press: async (key) => {
        const code = { key, code: key, windowsVirtualKeyCode: KEYS[key] };
        // Only a key with text clicks the focused button, as a real Enter does.
        await call("Input.dispatchKeyEvent", { type: "keyDown", ...code, ...(key === "Enter" && { text: "\r" }) });
        await call("Input.dispatchKeyEvent", { type: "keyUp", ...code });
      },
      type: (text) => call("Input.insertText", { text }),
      shoot: async (name) => {
        const { data } = await call("Page.captureScreenshot", { format: "png" });
        writeFileSync(join(shots, `${name}.png`), Buffer.from(data, "base64"));
      },
    };
  }

  const gone = new Promise((done) => chrome.once("exit", done));
  return {
    newPage,
    /** Stops Chrome at once, for a run that is ending early. */
    kill: () => chrome.kill("SIGKILL"),
    close: async () => {
      chrome.kill();
      await gone;
    },
  };
}
