// A problem's "Show code" and "My solution" buttons, and the code panel they
// open. The Coding tab and the Mind Map tab both use it.

import { useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { loadSource } from "./lib/data";
import { sourceUrl } from "./lib/practice";
import {
  LANG_NAME,
  extractSnippet,
  maskSiteName,
  parseSourceRef,
  type Snippet,
  type SourceRef,
} from "./lib/snippet";

/** `links` as the README links them; `children` are more buttons for the same row. */
export function Solution({ links, children }: { links: string[]; children?: ReactNode }) {
  const refs = useMemo(() => links.flatMap((link) => parseSourceRef(link) ?? []), [links]);
  const [showCode, setShowCode] = useState(false);
  const panel = useId();
  return (
    <>
      <div className="row">
        {refs.length > 0 && (
          <button aria-expanded={showCode} aria-controls={panel} onClick={() => setShowCode((v) => !v)}>
            {showCode ? "Hide code" : "Show code"}
          </button>
        )}
        {links[0] && (
          <a className="btn" href={sourceUrl(links[0])} target="_blank" rel="noopener noreferrer">
            My solution
          </a>
        )}
        {children}
      </div>
      {showCode && <Code id={panel} refs={refs} />}
    </>
  );
}

type CodeView = { html: string; snippet: Snippet } | { error: string };

/** Fetches the file, cuts this problem's solution out of it, and highlights it. */
async function renderSnippet(ref: SourceRef): Promise<CodeView> {
  try {
    // shiki loads while the file downloads.
    const [source, { highlight }] = await Promise.all([loadSource(ref.path), import("./lib/highlight")]);
    const snippet = extractSnippet(source, ref.line, ref.lang);
    return { snippet, html: await highlight(maskSiteName(snippet.code), ref.lang) };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

const refKey = (r: SourceRef) => `${r.path}#L${r.line}`;

/** The solution's code, one language at a time, as the README links it. */
function Code({ id, refs }: { id: string; refs: SourceRef[] }) {
  const [pick, setPick] = useState(0);
  const [views, setViews] = useState<Record<string, CodeView>>({});
  const ref = refs[Math.min(pick, refs.length - 1)];
  const key = refKey(ref);
  const view = views[key];

  useEffect(() => {
    if (views[key]) return;
    let live = true;
    void renderSnippet(ref).then((v) => {
      if (live) setViews((all) => ({ ...all, [key]: v }));
    });
    return () => {
      live = false;
    };
  }, [key, ref, views]);

  const range = view && "snippet" in view ? `#L${view.snippet.first}-L${view.snippet.last}` : "";
  return (
    <div className="code" id={id}>
      <div className="row small soft">
        {refs.length > 1 && (
          <span className="row" role="group" aria-label="Language">
            {refs.map((r, i) => (
              <button key={refKey(r)} className="lang" aria-pressed={r === ref} onClick={() => setPick(i)}>
                {LANG_NAME[r.lang]}
              </button>
            ))}
          </span>
        )}
        <a href={sourceUrl(ref.path + range)} target="_blank" rel="noopener noreferrer" className="path">
          {ref.path}
        </a>
      </div>
      {!view ? (
        <p className="small soft">Loading code…</p>
      ) : "error" in view ? (
        <p className="small err">Could not load the code: {view.error}</p>
      ) : (
        <div className="src" dangerouslySetInnerHTML={{ __html: view.html }} />
      )}
    </div>
  );
}
