import { type Article, articles } from "@/content";
import { navigate, pagePath } from "@/router";
import type { Paint } from "../Console";
import type { Painter } from "../Painter";
import { layout } from "../theme";
import { bodyBox, paintDetailFrame, paintFrame } from "./frame";
import { paintRows } from "./row";

const rows = articles.map((article) => ({
  id: `article:${article.slug}`,
  title: article.title,
  note: article.summary,
  aside: article.date,
  activate: () => navigate(pagePath("articles", article.slug)),
}));

export const paintArticles: Paint = (painter, scroll) => {
  let height = 0;

  paintFrame(painter, "articles");

  if (rows.length === 0) {
    painter.text("No article yet.", layout.margin, layout.bodyY + 60, {
      size: 27,
    });
    painter.text(
      "They will be listed here as they are written.",
      layout.margin,
      layout.bodyY + 102,
      { shade: "dim" },
    );

    return 0;
  }

  painter.scrolled(bodyBox(painter), scroll, () => {
    height = paintRows(painter, rows, layout.bodyY);
  });

  return height;
};

const paintBlock = (
  painter: Painter,
  block: Article["blocks"][number],
  y: number,
): number => {
  const x = layout.margin;
  const width = painter.width - x * 2;

  if (block.kind === "list") {
    let next = y;

    for (const item of block.items) {
      painter.fillBox({ x, y: next + 15, width: 10, height: 2 }, "dim");
      next = painter.paragraph(
        item,
        { x: x + 26, y: next, width: width - 26 },
        { size: 20 },
      );
    }

    return next;
  }

  if (block.kind === "code") {
    let next = y;

    for (const line of block.text.split("\n")) {
      painter.text(line, x + 16, next + 14, { size: 16, isMono: true });
      next += 28;
    }

    return next;
  }

  return painter.paragraph(
    block.text,
    { x, y, width },
    block.kind === "heading" ? { size: 26, shade: "bright" } : { size: 20 },
  );
};

/** One article, to scroll through. */
export const paintArticle =
  (article: Article): Paint =>
  (painter, scroll) => {
    let y = layout.bodyY + 20;

    paintDetailFrame(painter, "articles", article.date);
    painter.scrolled(bodyBox(painter), scroll, () => {
      y = paintBlock(painter, { kind: "heading", text: article.title }, y) + 16;
      for (const block of article.blocks) {
        y = paintBlock(painter, block, y) + 16;
      }
    });

    return y - layout.bodyY;
  };
