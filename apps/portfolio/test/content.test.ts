import { describe, expect, it } from "vitest";
import { measureProgress } from "@/loading/progress";
import {
  readCalendar,
  readContributionPage,
  readRepositories,
} from "../scripts/github-responses";
import { parseArticle } from "../vite/markdown";

describe("parseArticle", () => {
  it("reads an article's details and its blocks, without their markup", () => {
    const article = parseArticle(
      "plumes",
      `---
title: Plumes: how they glow
date: 2027-01-15
summary: One line.
---

## A heading

Some **bold** words and a [link](https://example.com).

- one
- two

\`\`\`ts
const flame = true;
\`\`\`
`,
    );

    expect(article).toMatchObject({
      slug: "plumes",
      title: "Plumes: how they glow",
      date: "2027-01-15",
    });
    expect(article.blocks).toEqual([
      { kind: "heading", text: "A heading" },
      { kind: "paragraph", text: "Some bold words and a link." },
      { kind: "list", items: ["one", "two"] },
      { kind: "code", text: "const flame = true;" },
    ]);
  });

  it("refuses an article without its details", () => {
    expect(() => parseArticle("bare", "# Hello")).toThrow(/bare\.md/);
  });
});

describe("GitHub's answers", () => {
  it("reads the calendar the API gives", () => {
    const day = { date: "2027-01-01", contributionLevel: "SECOND_QUARTILE" };
    const contributionCalendar = {
      totalContributions: 12,
      weeks: [{ contributionDays: [day] }],
    };

    expect(
      readCalendar({
        data: {
          user: { contributionsCollection: { contributionCalendar } },
        },
      }),
    ).toEqual({ total: 12, days: [{ date: "2027-01-01", level: 2 }] });
  });

  it("reads the profile's own calendar, in the order of its days", () => {
    const html = `<h2>1,204
      contributions
      in the last year</h2>
      <td data-date="2027-01-02" data-level="3"></td>
      <td data-date="2027-01-01" data-level="0"></td>`;

    expect(readContributionPage(html)).toEqual({
      total: 1204,
      days: [
        { date: "2027-01-01", level: 0 },
        { date: "2027-01-02", level: 3 },
      ],
    });
  });

  it("stops rather than show a calendar it could not read", () => {
    expect(() => readContributionPage("<p>Sign in</p>")).toThrow(/changed/);
  });

  it("keeps the public repositories that are his own", () => {
    const repository = {
      name: "one",
      html_url: "https://github.com/a/one",
      description: null,
      language: "TypeScript",
      stargazers_count: 3,
      pushed_at: "2027-01-01T00:00:00Z",
      fork: false,
      archived: false,
      private: false,
    };

    expect(
      readRepositories([
        repository,
        { ...repository, name: "two", fork: true },
        { ...repository, name: "three", private: true },
      ]).map(({ name }) => name),
    ).toEqual(["one"]);
  });
});

describe("measureProgress", () => {
  it("weighs files by their bytes, and is not done before any is asked for", () => {
    expect(measureProgress([]).isComplete).toBe(false);
    expect(
      measureProgress([
        { bytes: 300, loadedBytes: 300 },
        { bytes: 100, loadedBytes: 0 },
      ]),
    ).toEqual({ share: 0.75, isComplete: false });
  });

  it("does not pass the whole when a server unpacks a file on the way", () => {
    expect(measureProgress([{ bytes: 10, loadedBytes: 25 }])).toEqual({
      share: 1,
      isComplete: true,
    });
  });
});
