import { articles, profile } from "@/content";
import { pagePath } from "@/router/routes";
import { isRead, pagePaths, sheetOf } from "./sheets";

const ESCAPES = new Map([
  ["&", "&amp;"],
  ["<", "&lt;"],
  [">", "&gt;"],
  ['"', "&quot;"],
]);

const escapeXml = (text: string): string =>
  text.replaceAll(/[&<>"]/g, (character) => ESCAPES.get(character)!);

const tag = (name: string, text: string): string =>
  `<${name}>${escapeXml(text)}</${name}>`;

const urlOf = (path: string): string => `${profile.siteUrl}${path}`;

const HEADER = '<?xml version="1.0" encoding="UTF-8"?>';

/** Every address with words of its own, for search engines. */
export const renderSitemap = (): string => {
  const urls = pagePaths()
    .map((path) => sheetOf(path))
    .filter((sheet) => isRead(sheet))
    .map(({ path, article }) => {
      const changed = article === null ? "" : tag("lastmod", article.date);

      return `<url>${tag("loc", urlOf(path))}${changed}</url>`;
    });

  return [
    HEADER,
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls,
    "</urlset>",
    "",
  ].join("\n");
};

/** The articles, for a feed reader. */
export const renderFeed = (): string => {
  const items = articles.map(({ slug, title, summary, date }) => {
    const url = urlOf(pagePath("articles", slug));

    return [
      "<item>",
      tag("title", title),
      tag("link", url),
      tag("guid", url),
      tag("description", summary),
      tag("pubDate", new Date(date).toUTCString()),
      "</item>",
    ].join("");
  });

  return [
    HEADER,
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    "<channel>",
    tag("title", profile.name),
    tag("link", urlOf("/articles")),
    tag("description", `The articles of ${profile.name}.`),
    tag("language", "en"),
    `<atom:link href="${urlOf("/feed.xml")}" rel="self" type="application/rss+xml"/>`,
    ...items,
    "</channel>",
    "</rss>",
    "",
  ].join("\n");
};

/** The folders of `public/`: files for the hangar and the dogfight, not to be found. */
const UNLISTED_FOLDERS = ["models", "textures", "tiles", "voices"];

/** `/assets/` stays open: a search engine needs its code and styles to see a page. */
export const renderRobots = (): string =>
  [
    "User-agent: *",
    ...UNLISTED_FOLDERS.map((folder) => `Disallow: /${folder}/`),
    "",
    `Sitemap: ${urlOf("/sitemap.xml")}`,
    "",
  ].join("\n");
