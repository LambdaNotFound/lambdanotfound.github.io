// The list of a page's sections beside its text, or the strip above it on a
// narrow screen. It follows the scroll, and a click jumps to a section.

import { useEffect, useRef, useState } from "react";

export interface Step {
  id: string; // the section element's id
  title: string;
  time?: string;
}

/** The id of the section being read. It follows the scroll while its tab is open. */
export function useReading(ids: string, active: boolean) {
  const [current, setCurrent] = useState(ids.split(" ", 1)[0]);
  useEffect(() => {
    if (!active || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setCurrent(e.target.id);
      },
      { rootMargin: "-25% 0px -65% 0px" },
    );
    for (const id of ids.split(" ")) {
      const el = document.getElementById(id);
      if (el) io.observe(el);
    }
    return () => io.disconnect();
  }, [active, ids]);
  return [current, setCurrent] as const;
}

export function Steps({ label, items, active, numbered = true }: { label: string; items: Step[]; active: boolean; numbered?: boolean }) {
  const [current, setCurrent] = useReading(items.map((s) => s.id).join(" "), active);
  const list = useRef<HTMLOListElement>(null);

  // As a strip, keep the current section in view.
  useEffect(() => {
    const strip = list.current;
    const cur = strip?.querySelector<HTMLElement>('[aria-current="step"]');
    if (strip && cur && strip.scrollWidth > strip.clientWidth) {
      strip.scrollTo({ left: (cur.parentElement?.offsetLeft ?? 0) - 16, behavior: "smooth" });
    }
  }, [current]);

  return (
    <ol className="steps" aria-label={label} ref={list}>
      {items.map((s, i) => (
        <li key={s.id}>
          <button
            type="button"
            className={numbered ? undefined : "bare"}
            aria-current={current === s.id ? "step" : undefined}
            onClick={() => {
              setCurrent(s.id);
              document.getElementById(s.id)?.scrollIntoView({ block: "start" });
            }}
          >
            {numbered && <span className="n">{i + 1}</span>}
            {s.title}
            {s.time && <span className="t">{s.time}</span>}
          </button>
        </li>
      ))}
    </ol>
  );
}
