import type { FC } from "react";
import type { ContributionDay } from "@/content";

const WEEKDAYS = 7;
const SQUARE = 0.8;
const LEVELS = [0, 1, 2, 3, 4] as const;

/** The squares of the days at one level, as one path. */
const squaresOf = (days: readonly ContributionDay[], wanted: number): string =>
  days
    .map(({ level }, index) =>
      level === wanted
        ? `M${Math.floor(index / WEEKDAYS)} ${index % WEEKDAYS}h${SQUARE}v${SQUARE}h-${SQUARE}z`
        : "",
    )
    .join("");

/** A year of contributions, a square a day and a column a week. */
export const ContributionGrid: FC<{
  total: number;
  days: readonly ContributionDay[];
}> = ({ total, days }) => (
  <figure className="grid">
    <svg
      viewBox={`0 0 ${Math.ceil(days.length / WEEKDAYS)} ${WEEKDAYS}`}
      aria-hidden
    >
      {LEVELS.map((level) => (
        <path
          key={level}
          className={`level-${level}`}
          d={squaresOf(days, level)}
        />
      ))}
    </svg>
    <figcaption>
      {total.toLocaleString("en")} contributions in the last year
    </figcaption>
  </figure>
);
