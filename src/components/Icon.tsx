import type { ReactNode } from "react";

/** Thin line drawings on a 24-unit square, in the colour of the text beside them. */
const ICONS = {
  home: <path d="M3 11 12 3.5l9 7.5M5.5 9.5V20h13V9.5" />,
  target: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="3.5" />
    </>
  ),
  chart: <path d="M5 20v-7M12 20V4M19 20v-11" />,
  settings: (
    <>
      <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
      <circle cx="15" cy="7" r="2" />
      <circle cx="9" cy="17" r="2" />
    </>
  ),
  close: <path d="M6 6l12 12M18 6 6 18" />,
  plus: <path d="M12 5v14M5 12h14" />,
  back: <path d="m15 5-7 7 7 7" />,
  forward: <path d="m9 5 7 7-7 7" />,
  down: <path d="m6 9 6 6 6-6" />,
  undo: <path d="M4 9h10a5 5 0 0 1 0 10H9M8 5 4 9l4 4" />,
  speaker: <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4zM15.5 9.5a3.5 3.5 0 0 1 0 5" />,
  speaking: (
    <>
      <path fill="currentColor" d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
      <path d="M15.5 9.5a3.5 3.5 0 0 1 0 5M18 7a7 7 0 0 1 0 10" />
    </>
  ),
  edit: <path d="M4.5 19.5 5.5 15 16 4.5l3.5 3.5L9 18.5zM13.5 7l3.5 3.5" />,
  play: <path fill="currentColor" d="M8 5.5v13l10-6.5z" />,
  more: (
    <g fill="currentColor">
      <circle cx="5" cy="12" r="1" />
      <circle cx="12" cy="12" r="1" />
      <circle cx="19" cy="12" r="1" />
    </g>
  ),
  export: <path d="M12 15V4M8 8l4-4 4 4M5 15v5h14v-5" />,
  import: <path d="M12 4v11M8 11l4 4 4-4M5 15v5h14v-5" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof ICONS;

/** A small drawn icon. Decorative: its control or text carries the name. */
export function Icon({ name }: { name: IconName }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      {ICONS[name]}
    </svg>
  );
}
