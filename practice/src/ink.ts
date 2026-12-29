// How a problem's number prints the better you should remember it, on the ink
// board and on the mind map.

import type { CSSProperties } from "react";

/** `ink` is Memory.ink: undefined for a problem never logged, which prints plain. */
export const inkClass = (base: string, ink: number | undefined) =>
  ink === undefined ? base : `${base} ink${ink > 0.55 ? " dark" : ""}`;

export const inkStyle = (ink: number | undefined) =>
  ink === undefined ? undefined : ({ "--a": ink.toFixed(2) } as CSSProperties);
