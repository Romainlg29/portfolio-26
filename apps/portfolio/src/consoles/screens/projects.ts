import { findRepository, type Project, projects } from "@/content";
import { navigate, pagePath } from "@/router";
import type { Paint } from "../Console";
import type { Box, Painter } from "../Painter";
import { layout } from "../theme";
import { bodyBox, paintDetailFrame, paintFrame } from "./frame";
import { paintProjectPicture } from "./pictures";
import { openLink, paintStars } from "./row";

const CARD = { columns: 3, height: 304, gap: 14, inset: 16 } as const;
const PICTURE_HEIGHT = 124;
const TOP = layout.bodyY + 16;

const boxAt = (painter: Painter, index: number): Box => {
  const { columns, height, gap } = CARD;
  const whole = painter.width - layout.margin * 2;
  const width = (whole - gap * (columns - 1)) / columns;

  return {
    x: layout.margin + (index % columns) * (width + gap),
    y: TOP + Math.floor(index / columns) * (height + gap),
    width,
    height,
  };
};

/** One project: its picture, its name, what it is and how it stands. */
const paintCard = (painter: Painter, project: Project, box: Box): void => {
  const { slug, name, tagline, status } = project;
  const id = `project:${slug}`;
  const isActive = painter.isActive(id);
  const x = box.x + CARD.inset;
  const width = box.width - CARD.inset * 2;
  const foot = box.y + box.height - 22;
  const stars = findRepository(project)?.stars ?? 0;
  const nameY = box.y + PICTURE_HEIGHT + 34;

  painter.fillBox(box, "faint");
  painter.outline(box, isActive ? "bright" : "line");
  if (isActive) {
    painter.fillBox({ ...box, y: box.y + box.height - 4, height: 4 }, "bright");
  }
  paintProjectPicture(painter, slug, {
    x,
    y: box.y + 14,
    width,
    height: PICTURE_HEIGHT,
  });
  painter.text(name, x, nameY, { size: 26, shade: "bright" });
  painter.paragraph(tagline, { x, y: nameY + 20, width }, { size: 16 });
  painter.text(status.toUpperCase(), x, foot, {
    size: 13,
    shade: "dim",
    tracking: 2,
  });
  if (stars > 0) paintStars(painter, stars, x + width, foot);
  painter.press(id, box, () => navigate(pagePath("projects", slug)));
};

export const paintProjects: Paint = (painter, scroll) => {
  const rows = Math.ceil(projects.length / CARD.columns);

  paintFrame(painter, "projects");
  painter.scrolled(bodyBox(painter), scroll, () => {
    for (const [index, project] of projects.entries()) {
      paintCard(painter, project, boxAt(painter, index));
    }
  });

  return TOP - layout.bodyY + rows * (CARD.height + CARD.gap);
};

const PART_HEIGHT = 40;

const paintParts = (painter: Painter, project: Project, y: number): number => {
  for (const [index, { name, summary }] of project.parts.entries()) {
    const partY = y + index * PART_HEIGHT + PART_HEIGHT / 2;

    painter.text(name, layout.margin, partY, { size: 18, isMono: true });
    painter.text(summary, layout.margin + 190, partY, {
      size: 17,
      shade: "dim",
    });
  }

  return y + project.parts.length * PART_HEIGHT;
};

/** The project's links, side by side, first so they need no scrolling. */
const paintLinks = (painter: Painter, project: Project, y: number): number => {
  let x: number = layout.margin;

  for (const { label, url } of project.links) {
    const id = `link:${url}`;
    const width = painter.measure(label, { size: 18 }) + 48;
    const isActive = painter.isActive(id);

    painter.outline({ x, y, width, height: 46 }, isActive ? "bright" : "line");
    painter.text(label, x + width / 2, y + 23, {
      size: 18,
      shade: isActive ? "bright" : "body",
      align: "center",
    });
    painter.press(id, { x, y, width, height: 46 }, () => openLink(url));
    x += width + 16;
  }

  const right = painter.width - layout.margin;
  const license = project.license ?? "";
  const small = { size: 16, tracking: 2 } as const;
  const stars = findRepository(project)?.stars ?? 0;

  painter.text(license, right, y + 23, {
    ...small,
    shade: "dim",
    align: "right",
  });
  if (stars > 0) {
    const width = license === "" ? 0 : painter.measure(license, small) + 26;

    paintStars(painter, stars, right - width, y + 23);
  }

  return y + 46;
};

const PICTURE = { width: 208, height: 130, gap: 24 } as const;

/** What it is, beside its picture. The text version of the site has the rest. */
const paintIntroduction = (
  painter: Painter,
  { slug, paragraphs }: Project,
  y: number,
): number => {
  const { margin } = layout;
  const { gap, ...size } = PICTURE;
  const x = margin + size.width + gap;
  const end = painter.paragraph(
    paragraphs[0] ?? "",
    { x, y, width: painter.width - margin - x },
    { size: 18 },
  );

  paintProjectPicture(painter, slug, { x: margin, y, ...size });

  return Math.max(end, y + size.height);
};

/** One project: its links, what it is and its parts. */
export const paintProject =
  (project: Project): Paint =>
  (painter, scroll) => {
    let y = layout.bodyY + 20;

    paintDetailFrame(painter, "projects", project.name);
    painter.scrolled(bodyBox(painter), scroll, () => {
      y = paintLinks(painter, project, y) + 24;
      y = paintIntroduction(painter, project, y);
      y = paintParts(painter, project, y + 16) + 20;
    });

    return y - layout.bodyY;
  };
