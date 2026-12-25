import { articles, projects } from "@/content";
import { pagePath, routes } from "@/router";

export type Command = { name: string; path: string };

const commands: readonly Command[] = [
  // The doors are kept for later: nothing leads there yet
  ...routes
    .filter(({ station }) => station !== "doors")
    .map(({ title, path }) => ({ name: title.toLowerCase(), path })),
  ...projects.map(({ name, slug }) => ({
    name: name.toLowerCase(),
    path: pagePath("projects", slug),
  })),
  ...articles.map(({ title, slug }) => ({
    name: title.toLowerCase(),
    path: pagePath("articles", slug),
  })),
];

/**
 * The place a visitor is typing the name of: one that starts with it, or else
 * one that holds it.
 */
export const findCommand = (query: string): Command | null => {
  const typed = query.trim().toLowerCase();

  if (typed === "") return null;

  return (
    commands.find(({ name }) => name.startsWith(typed)) ??
    commands.find(({ name }) => name.includes(typed)) ??
    null
  );
};

const LONGEST_QUERY = 32;

/** What the prompt holds after a key, `key` being the event's. */
export const typeInto = (query: string, key: string): string => {
  if (key === "Backspace") return query.slice(0, -1);
  if (key.length !== 1 || query.length >= LONGEST_QUERY) return query;

  return query === "" && key === " " ? query : query + key;
};
