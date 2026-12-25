import { z } from "zod";
import type { GitHubActivity, Repository } from "../src/content/types.ts";

type Contributions = NonNullable<GitHubActivity["contributions"]>;

const LEVELS = [
  "NONE",
  "FIRST_QUARTILE",
  "SECOND_QUARTILE",
  "THIRD_QUARTILE",
  "FOURTH_QUARTILE",
] as const;

const calendar = z.object({
  data: z.object({
    user: z.object({
      contributionsCollection: z.object({
        contributionCalendar: z.object({
          totalContributions: z.number(),
          weeks: z.array(
            z.object({
              contributionDays: z.array(
                z.object({
                  date: z.iso.date(),
                  contributionLevel: z.enum(LEVELS),
                }),
              ),
            }),
          ),
        }),
      }),
    }),
  }),
});

const repositories = z.array(
  z.object({
    name: z.string(),
    html_url: z.url(),
    description: z.string().nullable(),
    language: z.string().nullable(),
    stargazers_count: z.number(),
    pushed_at: z.string(),
    fork: z.boolean(),
    archived: z.boolean(),
    private: z.boolean(),
  }),
);

/** The GraphQL answer's calendar. */
export const readCalendar = (answer: unknown): Contributions => {
  const { totalContributions, weeks } =
    calendar.parse(answer).data.user.contributionsCollection
      .contributionCalendar;

  return {
    total: totalContributions,
    days: weeks.flatMap((week) =>
      week.contributionDays.map((day) => ({
        date: day.date,
        level: LEVELS.indexOf(day.contributionLevel),
      })),
    ),
  };
};

/** The profile page's own calendar, for a build without a token. */
export const readContributionPage = (html: string): Contributions => {
  const total = /([\d,]+)\s+contributions?\s+in the last year/.exec(html);
  const days = [...html.matchAll(/<td[^>]*data-date="[^>]*>/g)].map(
    ([tag]) => ({
      date: /data-date="([\d-]+)"/.exec(tag)?.[1] ?? "",
      level: Number(/data-level="(\d)"/.exec(tag)?.[1] ?? "0"),
    }),
  );

  if (total === null || days.length === 0) {
    throw new Error(
      "The contribution page has changed: set GITHUB_TOKEN to use the API instead",
    );
  }

  return {
    total: Number(total[1]!.replaceAll(",", "")),
    days: days.toSorted((left, right) => left.date.localeCompare(right.date)),
  };
};

/** The public repositories that are not forks, the last pushed first. */
export const readRepositories = (answer: unknown): Repository[] =>
  repositories
    .parse(answer)
    .filter(
      ({ fork, archived, private: hidden }) => !fork && !archived && !hidden,
    )
    .map((repository) => ({
      name: repository.name,
      url: repository.html_url,
      description: repository.description,
      language: repository.language,
      stars: repository.stargazers_count,
      pushedAt: repository.pushed_at,
    }));
