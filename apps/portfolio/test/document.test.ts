import { describe, expect, it } from "vitest";
import { profile, projects } from "@/content";
import { redact, redactions } from "@/document/redactions";
import {
  pagePaths,
  renderFeed,
  renderPage,
  renderRobots,
  renderSitemap,
} from "@/document/render";

const pages = pagePaths().map((path) => ({ path, ...renderPage(path) }));

const countOf = (text: string, wanted: string): number =>
  text.split(wanted).length - 1;

describe("the pages", () => {
  it("each have one title of their own, over headings that skip no level", () => {
    const titles = pages.map(
      ({ head }) => /<title>(.*?)<\/title>/.exec(head)?.[1],
    );

    expect(new Set(titles).size).toBe(pages.length);

    for (const { path, text } of pages) {
      const levels = [...text.matchAll(/<h(\d)/g)].map(([, level]) =>
        Number(level),
      );

      expect(levels[0], path).toBe(1);
      expect(countOf(text, "<h1"), path).toBe(1);
      for (const [index, level] of levels.entries()) {
        expect(level - (levels[index - 1] ?? 0), path).toBeLessThanOrEqual(1);
      }
    }
  });

  it("only link to pages there are, and are all linked to", () => {
    const paths = new Set(pagePaths());
    const linked = new Set<string>();

    for (const { path, text } of pages) {
      for (const [, href] of text.matchAll(/href="(\/[^"]*)"/g)) {
        const target = href!.replace(/\?.*$/, "");

        if (target === "/feed.xml") continue;

        expect(paths, `${path} links to ${href}`).toContain(target);
        if (!href!.includes("view=hangar")) linked.add(target);
      }
    }

    for (const path of paths) {
      if (/^\/(?:jet|bench|doors|cockpit)$/.test(path)) continue;
      expect(linked).toContain(path);
    }
  });

  it("lead to the doors from nowhere, for as long as nothing is there", () => {
    const leading = pages
      .filter(({ path }) => path !== "/doors")
      .filter(({ text }) => text.includes('href="/doors'));

    expect(leading).toEqual([]);
  });

  it("say what they are in data a search engine can read", () => {
    for (const { path, head } of pages) {
      const data = /<script type="application\/ld\+json">(.*?)<\/script>/.exec(
        head,
      )?.[1];

      expect(JSON.parse(data!), path).toHaveProperty("@graph.0.@type");
    }
  });

  it("have a whole project on its own page: name, links and parts", () => {
    for (const { slug, name, links, parts } of projects) {
      const text = renderPage(`/projects/${slug}`).text.replaceAll(
        "&#x27;",
        "'",
      );

      expect(text).toContain(`<h1>${name}</h1>`);
      for (const { url } of links) expect(text).toContain(`href="${url}"`);
      for (const part of parts) expect(text).toContain(part.summary);
    }
  });
});

describe("the bars", () => {
  it("cover words the pages really have", () => {
    const text = pages.map((page) => page.text).join("");

    for (const words of redactions) {
      expect(text).toContain(`<span class="bar" tabindex="0">${words}</span>`);
    }
  });

  it("never cover a name or a link", () => {
    const names = [profile.name, ...projects.map(({ name }) => name)];

    for (const words of redactions) {
      for (const name of names) expect(words).not.toContain(name);
    }
  });

  it("leave every word of a text in its place", () => {
    const text = `One, ${redactions[0]}, two, ${redactions[1]}.`;
    const pieces = redact(text);

    expect(pieces.map((piece) => piece.text).join("")).toBe(text);
    expect(pieces.filter(({ isRedacted }) => isRedacted)).toHaveLength(2);
  });
});

describe("the files for machines", () => {
  it("list what is to be read, and not the places in the hangar", () => {
    const sitemap = renderSitemap();

    expect(sitemap).toContain(
      `<loc>${profile.siteUrl}/projects/earthkit</loc>`,
    );
    for (const place of ["/cockpit", "/bench", "/doors"]) {
      expect(sitemap).not.toContain(place);
    }
    expect(renderRobots()).toContain(`Sitemap: ${profile.siteUrl}/sitemap.xml`);
    expect(renderFeed()).toMatch(/^<\?xml[\s\S]*<rss[\s\S]*<\/rss>\n$/);
  });
});
