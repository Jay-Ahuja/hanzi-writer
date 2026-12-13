/** Hanzi Writer's colour options and the CSS tokens (src/index.css) that hold them, per theme. */
const TOKENS = {
  strokeColor: "--writer-stroke",
  drawingColor: "--writer-drawing",
  outlineColor: "--writer-outline",
  highlightColor: "--writer-hint",
} as const;

export type WriterColors = Record<keyof typeof TOKENS, string>;

/**
 * The writer colours for the current theme, as computed `rgb()` strings: Hanzi Writer parses
 * colours itself and accepts only hex or rgb(), never var() (see Gotchas). Read through a probe
 * element inside `el`, so the tokens resolve as they do there. A theme change applies to the
 * next writer made, not to one already drawn.
 */
export function writerColors(el: Element): WriterColors {
  const probe = document.createElement("span");
  el.append(probe);
  try {
    const colours = {} as WriterColors;
    for (const [option, token] of Object.entries(TOKENS) as [keyof WriterColors, string][]) {
      probe.style.color = `var(${token})`;
      colours[option] = getComputedStyle(probe).color;
    }
    return colours;
  } finally {
    probe.remove();
  }
}
