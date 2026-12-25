export type Link = { label: string; url: string };

/** A project's part that can be used by itself. */
export type ProjectPart = { name: string; summary: string };

export type Project = {
  slug: string;
  name: string;
  status: "Active" | "Beta" | "In progress";
  /** One line, for a list */
  tagline: string;
  paragraphs: readonly string[];
  parts: readonly ProjectPart[];
  links: readonly Link[];
  license: string | null;
};

export type ArticleBlock =
  | { kind: "heading" | "paragraph" | "code"; text: string }
  | { kind: "list"; items: readonly string[] };

export type Article = {
  slug: string;
  title: string;
  /** As `2027-01-15` */
  date: string;
  summary: string;
  blocks: readonly ArticleBlock[];
};

/** One day of the contribution grid, `level` from 0, none, to 4. */
export type ContributionDay = { date: string; level: number };

export type Repository = {
  name: string;
  url: string;
  description: string | null;
  language: string | null;
  stars: number;
  pushedAt: string;
};

/** What `pnpm content` fetched. A part it could not get is null, never a guess. */
export type GitHubActivity = {
  fetchedAt: string | null;
  contributions: { total: number; days: readonly ContributionDay[] } | null;
  repositories: readonly Repository[] | null;
};
