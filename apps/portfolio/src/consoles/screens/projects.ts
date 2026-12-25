import { findRepository, type Project, projects } from "@/content";
import { navigate, pagePath } from "@/router";
import type { Paint } from "../Console";
import type { Painter } from "../Painter";
import { layout } from "../theme";
import { bodyBox, paintDetailFrame, paintFrame } from "./frame";
import { openLink, paintRows, paintStars } from "./row";

const rows = projects.map((project) => ({
  id: `project:${project.slug}`,
  title: project.name.toUpperCase(),
  note: project.tagline,
  aside: project.status,
  stars: findRepository(project)?.stars,
  activate: () => navigate(pagePath("projects", project.slug)),
}));

export const paintProjects: Paint = (painter, scroll) => {
  let height = 0;

  paintFrame(painter, "projects");
  painter.scrolled(bodyBox(painter), scroll, () => {
    height = paintRows(painter, rows, layout.bodyY);
  });

  return height;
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

/** One project: what it is, its links and its parts. */
export const paintProject =
  (project: Project): Paint =>
  (painter, scroll) => {
    const start = layout.bodyY + 20;
    const width = painter.width - layout.margin * 2;
    let y = start;

    paintDetailFrame(painter, "projects", project.name);
    painter.scrolled(bodyBox(painter), scroll, () => {
      y = paintLinks(painter, project, y) + 26;
      for (const paragraph of project.paragraphs) {
        y =
          painter.paragraph(
            paragraph,
            { x: layout.margin, y, width },
            { size: 20 },
          ) + 14;
      }
      y = paintParts(painter, project, y + 10) + 20;
    });

    return y - layout.bodyY;
  };
