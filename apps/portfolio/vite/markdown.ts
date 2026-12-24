import { lexer, type Token, type Tokens } from "marked";
import { z } from "zod";
import type { Article, ArticleBlock } from "../src/content/types.ts";

const FRONT_MATTER = /^---\n([\s\S]*?)\n---\n/;

const details = z.object({
  title: z.string().min(1),
  date: z.iso.date(),
  summary: z.string().min(1),
});

/** A token's words, without its markup. */
const plainText = (
  tokens: readonly Token[] | undefined,
  raw: string,
): string =>
  tokens === undefined
    ? raw
    : tokens
        .map((token) =>
          plainText(
            (token as Tokens.Generic).tokens,
            (token as Tokens.Text).text ?? token.raw,
          ),
        )
        .join("");

const toBlock = (token: Token): ArticleBlock | null => {
  if (token.type === "heading" || token.type === "paragraph") {
    return { kind: token.type, text: plainText(token.tokens, token.raw) };
  }

  if (token.type === "code") {
    return { kind: "code", text: (token as Tokens.Code).text };
  }

  if (token.type === "list") {
    return {
      kind: "list",
      items: (token as Tokens.List).items.map((item) =>
        plainText(item.tokens, item.text),
      ),
    };
  }

  return null;
};

/**
 * Reads one article: `title`, `date` and `summary` between `---` lines, then
 * headings, paragraphs, lists and code.
 */
export const parseArticle = (slug: string, source: string): Article => {
  const match = FRONT_MATTER.exec(source);

  if (match === null) {
    throw new Error(
      `${slug}.md has no front matter: start it with title, date and summary between --- lines`,
    );
  }

  const fields = new Map(
    match[1]!.split("\n").map((line) => {
      const colon = line.indexOf(":");

      return [line.slice(0, colon).trim(), line.slice(colon + 1).trim()];
    }),
  );

  return {
    slug,
    ...details.parse(Object.fromEntries(fields)),
    blocks: lexer(source.slice(match[0].length))
      .map((token) => toBlock(token))
      .filter((block) => block !== null),
  };
};
