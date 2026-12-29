import type { FC } from "react";

/** Each drawn in lines on a square of 24. */
const PICTURES = {
  back: "M14.5 5.5 8 12l6.5 6.5",
  text: "M6 3.5h8l4 4v13H6zM14 3.5v4h4M9 12h6M9 15.5h6",
  hangar: "M12 3 20 7.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9",
  dogfight:
    "M12 6.5a5.5 5.5 0 1 1 0 11 5.5 5.5 0 0 1 0-11M12 3v5M12 16v5M3 12h5M16 12h5",
  sound:
    "M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9.2a4 4 0 0 1 0 5.6M18 6.5a7.8 7.8 0 0 1 0 11",
  silence: "M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9.8l4.4 4.4M20.4 9.8 16 14.2",
  larger: "M4.5 9.5v-5h5M14.5 4.5h5v5M19.5 14.5v5h-5M9.5 19.5h-5v-5",
  smaller: "M9.5 4.5v5h-5M19.5 9.5h-5v-5M14.5 19.5v-5h5M4.5 14.5h5v5",
  projects:
    "M4.5 4.5H10V10H4.5zM14 4.5h5.5V10H14zM4.5 14H10v5.5H4.5zM14 14h5.5v5.5H14z",
  articles: "M5 5.5h14M5 10h14M5 14.5h14M5 19h8",
  github: "M8.5 7.5 4 12l4.5 4.5M15.5 7.5 20 12l-4.5 4.5M13.5 5l-3 14",
  about:
    "M12 4a4 4 0 1 1 0 8 4 4 0 0 1 0-8M4.5 20c.6-3.6 3.6-5.5 7.5-5.5s6.9 1.9 7.5 5.5",
  // The jet: head on, its bay open with a missile, its tail, a flame, a nozzle
  front:
    "M12 6.5a3 3 0 0 1 3 3v2.2l7 2.3-7 .6a3 3 0 0 1-6 0L2 14l7-2.3V9.5a3 3 0 0 1 3-3M9.6 10.2h4.8",
  bay: "M3 6.5h18M3 6.5 5.5 12M21 6.5 18.5 12M7.5 15.5h8l2.5 1.5-2.5 1.5h-8zM7.5 15.5 6 14M7.5 18.5 6 20",
  rear: "M3 14.5h4.5M16.5 14.5H21M7.5 14.5 5.5 6.5M16.5 14.5l2-8M9.75 12.2a2.3 2.3 0 1 1 0 4.6 2.3 2.3 0 0 1 0-4.6M14.25 12.2a2.3 2.3 0 1 1 0 4.6 2.3 2.3 0 0 1 0-4.6",
  flames:
    "M12 3.5c.6 3.3 5.5 5.3 5.5 10.2a5.5 5.5 0 0 1-11 0c0-2 .9-3.3 2.1-4.6.3 1.4.9 2 1.7 2.3C10 8.5 10.5 5.5 12 3.5",
  nozzles:
    "M12 3.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17M12 8.2a3.8 3.8 0 1 1 0 7.6 3.8 3.8 0 0 1 0-7.6M12 3.5v4.7M12 15.8v4.7M3.5 12h4.7M15.8 12h4.7",
  contact: "M3.5 6h17v12.5h-17zM4 6.5l8 6.5 8-6.5",
} as const;

export type IconName = keyof typeof PICTURES;

/** Beside a word, or in place of one that is only read aloud. */
export const Icon: FC<{ name: IconName }> = ({ name }) => (
  <svg className="icon" viewBox="0 0 24 24" aria-hidden>
    <path d={PICTURES[name]} />
  </svg>
);
