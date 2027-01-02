// Renders Markdown blocks and inline text as elements, for the Design and
// Learning tabs.

import { Fragment, createContext, useContext, useEffect, useMemo, useState, type MouseEvent } from "react";
import { renderMermaid } from "./lib/mermaid";
import type { Prose } from "./lib/learning";
import { inline, type Block, type Inline, type Requirement } from "./lib/rfc";

const AWAY = { target: "_blank", rel: "noopener noreferrer" };

// --- requirement chips ---

export interface Chips {
  reqs: Map<string, Requirement>;
  open: (id: string, el: HTMLElement) => void;
  openId: string;
}

export const ChipContext = createContext<Chips>({ reqs: new Map(), open: () => {}, openId: "" });

/** Inline Markdown, with FR, NFR and EC ids as chips that show the requirement. */
export function Text({ text }: { text: string }) {
  const { reqs } = useContext(ChipContext);
  const tokens = useMemo(() => inline(text, (id) => reqs.has(id)), [text, reqs]);
  return <Tokens tokens={tokens} />;
}

function Tokens({ tokens }: { tokens: Inline[] }) {
  return (
    <>
      {tokens.map((t, i) => {
        switch (t.t) {
          case "text":
            return <Fragment key={i}>{t.v}</Fragment>;
          case "b":
            return (
              <b key={i}>
                <Tokens tokens={t.v} />
              </b>
            );
          case "i":
            return (
              <i key={i}>
                <Tokens tokens={t.v} />
              </i>
            );
          case "code":
            return <code key={i}>{t.v}</code>;
          case "link":
            return (
              <a key={i} href={t.href} {...(t.href.startsWith("#") ? {} : AWAY)}>
                {t.v}
              </a>
            );
          case "req":
            return <Chip key={i} id={t.v} />;
        }
      })}
    </>
  );
}

function Chip({ id }: { id: string }) {
  const { open, openId } = useContext(ChipContext);
  return (
    <button
      type="button"
      className="chip"
      aria-expanded={openId === id}
      onClick={(e: MouseEvent<HTMLButtonElement>) => open(id, e.currentTarget)}
    >
      {id}
    </button>
  );
}

// --- blocks ---

export function Blocks({ blocks }: { blocks: Block[] }) {
  return (
    <>
      {blocks.map((b, i) => (
        <BlockView key={i} b={b} />
      ))}
    </>
  );
}

/** Blocks, with the folded ones the notes have. */
export function Body({ prose }: { prose: Prose[] }) {
  return (
    <>
      {prose.map((b, i) =>
        b.kind === "details" ? (
          <details key={i}>
            <summary>
              <Text text={b.summary} />
            </summary>
            <div className="inner">
              <Blocks blocks={b.body} />
            </div>
          </details>
        ) : (
          <BlockView key={i} b={b} />
        ),
      )}
    </>
  );
}

export function BlockView({ b }: { b: Block }) {
  switch (b.kind) {
    case "p":
      return (
        <p className="measure">
          <Text text={b.text} />
        </p>
      );
    case "list": {
      const items = b.items.map((t, i) => (
        <li key={i}>
          <Text text={t} />
        </li>
      ));
      return b.ordered ? <ol className="plain">{items}</ol> : <ul className="plain">{items}</ul>;
    }
    case "table":
      return (
        <div className="tablewrap">
          <table>
            {b.head.length > 0 && (
              <thead>
                <tr>
                  {b.head.map((h, i) => (
                    <th key={i}>
                      <Text text={h} />
                    </th>
                  ))}
                </tr>
              </thead>
            )}
            <tbody>
              {b.rows.map((r, i) => (
                <tr key={i}>
                  {r.map((c, j) => (
                    <td key={j}>
                      <Text text={c} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case "code":
      return <pre className="codeblock">{b.text}</pre>;
    case "mermaid":
      return <Diagram text={b.text} />;
    case "pc":
      return (
        <div className="pc">
          <div className="pro">
            <b>Pros</b>
            <span>
              <Text text={b.pro} />
            </span>
          </div>
          <div className="con">
            <b>Cons</b>
            <span>
              <Text text={b.con} />
            </span>
          </div>
        </div>
      );
  }
}

function Diagram({ text }: { text: string }) {
  const [svg, setSvg] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    renderMermaid(text).then(
      (s) => live && setSvg(s),
      (e: unknown) => live && setError(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      live = false;
    };
  }, [text]);
  if (error) {
    return (
      <figure className="diagram">
        <p className="small err">Could not draw this diagram ({error}). Its source:</p>
        <pre className="codeblock">{text}</pre>
      </figure>
    );
  }
  return (
    <figure className="diagram">
      {svg ? (
        <div className="plate" dangerouslySetInnerHTML={{ __html: svg }} />
      ) : (
        <div className="plate loading small">Drawing the diagram…</div>
      )}
    </figure>
  );
}
