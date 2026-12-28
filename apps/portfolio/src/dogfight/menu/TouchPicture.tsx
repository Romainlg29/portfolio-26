import type { FC, ReactNode } from "react";

const JET =
  "M0-10 .9-5.8 2.5-1.2 7 3.6V4.8L3.6 5 5.2 8.6 5 9.5 2.4 8.6 2 9.8H-2L-2.4 8.6-5 9.5-5.2 8.6-3.6 5-7 4.8V3.6L-2.5-1.2-.9-5.8Z";
const SHORT_MISSILE =
  "M16 4 18 8.5v5l3.6 3.6v1.6L18 17.9V23l3.8 3.4V29H10.2v-2.6L14 23v-5.1l-3.6.8v-1.6L14 13.5v-5Z";
const LONG_MISSILE =
  "M16-1 17.8 4v9l3.2 5v1.6L17.8 18.8V26l3.4 3.2V32H10.8v-2.8L14.2 26v-7.2L11 19.6V18l3.2-5V4Z";

const jet = (scale: number, x = 16, y = 16): ReactNode => (
  <path transform={`translate(${x} ${y}) scale(${scale})`} d={JET} />
);

/** One round, and the case behind it. */
const round = (x: number, y: number): ReactNode => (
  <path
    d={`M${x - 3} ${y + 7}V${y - 1}q0-6 3-9 3 3 3 9v8ZM${x - 3} ${y + 9}h6v3h-6Z`}
  />
);

/**
 * What the keys show in place of a word: the shapes of the cockpit's own
 * pictures (`pages/pictures`), drawn for a key. Lines have the class `line`.
 */
const PICTURES = {
  gun: (
    <>
      {round(6, 18)}
      {round(16, 13)}
      {round(26, 18)}
    </>
  ),
  shortMissile: <path transform="rotate(45 16 16)" d={SHORT_MISSILE} />,
  longMissile: <path transform="rotate(45 16 16)" d={LONG_MISSILE} />,
  lock: (
    <>
      <path className="line" d="M3 10V3h7M22 3h7v7M29 22v7h-7M10 29H3v-7" />
      {jet(1)}
    </>
  ),
  /** From one jet to another */
  nextJet: (
    <>
      {jet(0.75, 8, 21)}
      {jet(0.75, 24, 21)}
      <path className="line" d="M7 9Q16 1 25 8M25.5 2v6.5H19" />
    </>
  ),
  look: (
    <>
      <path className="line" d="M1.5 16Q8 6 16 6t14.5 10Q24 26 16 26T1.5 16Z" />
      {jet(0.8)}
    </>
  ),
  flares: (
    <>
      <path className="line" d="M12.5 8.5 7 16M19.5 8.5 25 16M16 11v9" />
      <circle cx="16" cy="5" r="3" />
      <circle cx="5.5" cy="20" r="3.6" />
      <circle cx="26.5" cy="20" r="3.6" />
      <circle cx="16" cy="25.5" r="3.6" />
    </>
  ),
  chaff: (
    <path
      className="line"
      d="M4 9l6-4M15.5 3l1.5 6.5M23 5l5 4M3 17.5l7 1.5M14 18l6-3.5M24.5 15.5 28 21M6 28l3.5-5M16 23.5l1 6M22 28l6-1.5"
    />
  ),
  flame: (
    <>
      <path
        className="line"
        d="M16 3c1.5 6.5 8.5 9 8.5 17a8.5 8.5 0 0 1-17 0c0-4 2-6 3.5-8.5 1 2 2 3 3 3.5C13.5 10.5 14 6.5 16 3Z"
      />
      <path d="M16 18.5c1 2.5 3.5 3.2 3.5 6a3.5 3.5 0 0 1-7 0c0-2.8 2.5-3.5 3.5-6Z" />
    </>
  ),
  watch: (
    <>
      <path
        className="line"
        d="M2.5 10V4h6M23.5 4h6v6M29.5 22v6h-6M8.5 28h-6v-6"
      />
      <path
        transform="translate(6 6) scale(.62) rotate(45 16 16)"
        d={SHORT_MISSILE}
      />
    </>
  ),
  seat: (
    <path className="line" d="M12 5 4 12.5l8 7.5M4 12.5h15a8 8 0 0 1 0 15h-7" />
  ),
  more: (
    <>
      <circle cx="6" cy="16" r="3" />
      <circle cx="16" cy="16" r="3" />
      <circle cx="26" cy="16" r="3" />
    </>
  ),
  close: <path className="line" d="m7 7 18 18M25 7 7 25" />,
} as const;

export type TouchPictureName = keyof typeof PICTURES;

export const TouchPicture: FC<{ name: TouchPictureName }> = ({ name }) => (
  <svg viewBox="0 0 32 32" aria-hidden>
    {PICTURES[name]}
  </svg>
);
