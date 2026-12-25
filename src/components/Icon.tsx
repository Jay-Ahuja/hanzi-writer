import type { ReactNode } from "react";

/** Filled shapes take `currentColor` unless they name their own colour token. */
const ICONS = {
  home: (
    <>
      <path fill="var(--red)" d="M12 2 1.5 11.2c-.7.7-.3 1.8.7 1.8H22c1 0 1.3-1.1.6-1.800z" />
      <path fill="var(--gold)" d="M4 12h16v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" />
      <path fill="var(--brown)" d="M9.5 22v-5a2.5 2.5 0 0 1 5 0v5z" />
    </>
  ),
  target: (
    <>
      <circle cx="12" cy="12" r="10.5" fill="var(--red)" />
      <circle cx="12" cy="12" r="7" fill="#fff" />
      <circle cx="12" cy="12" r="3.7" fill="var(--red)" />
    </>
  ),
  chart: (
    <>
      <rect x="2" y="12" width="5.5" height="10" rx="1.8" fill="var(--blue)" />
      <rect x="9.2" y="7" width="5.5" height="15" rx="1.8" fill="var(--green-bright)" />
      <rect x="16.5" y="2" width="5.5" height="20" rx="1.8" fill="var(--orange)" />
    </>
  ),
  gear: (
    <>
      <g fill="var(--purple)">
        {[0, 45, 90, 135].map((a) => (
          <rect key={a} x="9.5" y="1" width="5" height="22" rx="1.8" transform={`rotate(${a} 12 12)`} />
        ))}
        <circle cx="12" cy="12" r="8.3" />
      </g>
      <circle cx="12" cy="12" r="3.6" fill="#fff" />
    </>
  ),
  flame: (
    <>
      <path
        fill="var(--orange)"
        d="M12.5 1c.6 3.5 7.5 6.5 7.5 13.200A8 8 0 0 1 12 22.500a8 8 0 0 1-8-8.300c0-2.7 1.1-4.9 2.3-6.2.6 1.2 1.2 1.9 2.2 2.400C8.5 6.5 10.2 3.2 12.5 1z"
      />
      <path
        fill="var(--gold)"
        d="M12 12c2.2 2 3.6 3.5 3.6 5.700a3.6 3.6 0 0 1-7.2 0C8.4 15.5 9.8 14 12 12z"
      />
    </>
  ),
  bolt: <path fill="var(--gold)" d="M14 1 4 13.500h6L8.5 23 20 9.500h-6.500z" />,
  book: (
    <>
      <path fill="var(--blue)" d="M4 3h13a3 3 0 0 1 3 3v15H7a3 3 0 0 1-3-3z" />
      <path fill="#fff" d="M7 17h11v2.500H7A1.2 1.2 0 0 1 7 17zM8 6.500h8V9H8z" />
    </>
  ),
  star: (
    <path fill="currentColor" d="m12 1.8 3.1 6.4 7 .9-5.1 4.9 1.3 7L12 17.6 5.7 21l1.3-7L1.9 9.100l7-.9z" />
  ),
  check: <path className="icon-line" d="m4.5 12.5 5 5 10-11" />,
  cross: <path className="icon-line" d="m5 5 14 14M19 5 5 19" />,
  back: <path className="icon-line" d="M20 12H5m6.5-7L4.5 12l7 7" />,
  undo: <path className="icon-line" d="M9 4 4 9l5 5M4.5 9H14a5.5 5.5 0 0 1 0 11h-4" />,
  play: (
    <path
      fill="currentColor"
      d="M6 3.800c0-1.2 1.2-1.9 2.2-1.300l12 8.200c.9.6.9 2 0 2.600l-12 8.200c-1 .6-2.2-.1-2.2-1.300z"
    />
  ),
  bulb: (
    <>
      <path
        fill="var(--gold)"
        d="M12 1.500a7.5 7.5 0 0 0-4.3 13.600c.8.6 1.3 1.5 1.3 2.400h6c0-.9.5-1.8 1.3-2.400A7.5 7.5 0 0 0 12 1.500z"
      />
      <path fill="currentColor" d="M9 19h6v1.500a2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2z" />
    </>
  ),
  eye: (
    <>
      <path
        fill="var(--blue)"
        d="M12 4.500C6.5 4.5 2.6 8.7 1.2 12c1.4 3.3 5.3 7.5 10.8 7.500S21.4 15.3 22.8 12C21.4 8.7 17.5 4.5 12 4.500z"
      />
      <circle cx="12" cy="12" r="4.7" fill="#fff" />
      <circle cx="12" cy="12" r="2.5" fill="#3c3c3c" />
    </>
  ),
  trophy: (
    <>
      <path
        fill="currentColor"
        d="M6 2h12v2h4v3a5 5 0 0 1-4.6 5A6 6 0 0 1 13.5 15v3H17a1 1 0 0 1 1 1v3H6v-3a1 1 0 0 1 1-1h3.500v-3a6 6 0 0 1-3.9-3A5 5 0 0 1 2 7V4h4z"
      />
    </>
  ),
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
