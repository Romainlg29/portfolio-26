import { articles } from "virtual:articles";
import type { Article } from "./types";

/** An article by its address, or null when there is none. */
export const findArticle = (slug: string | null): Article | null =>
  articles.find((article) => article.slug === slug) ?? null;

export { articles } from "virtual:articles";
