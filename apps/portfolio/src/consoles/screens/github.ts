import {
  type ContributionDay,
  gitHub,
  profile,
  projects,
  type Repository,
} from "@/content";
import type { Paint } from "../Console";
import type { Painter } from "../Painter";
import { layout, levels } from "../theme";
import { bodyBox, paintFrame } from "./frame";
import { openLink, paintRows, type Row } from "./row";

const PROFILE_URL = `https://github.com/${profile.gitHubLogin}`;
const WEEKDAYS = 7;

const toRow = ({
  name,
  description,
  language,
  stars,
  url,
}: Repository): Row => ({
  id: `repository:${name}`,
  title: name,
  note: description ?? undefined,
  aside: language ?? undefined,
  stars,
  activate: () => openLink(url),
});

/** Without a fetched list, the projects' own repositories, which are known. */
const knownRepositories: readonly Row[] = projects.flatMap((project) =>
  project.links
    .filter(({ label }) => label === "Source")
    .map(({ url }) => ({
      id: `repository:${project.slug}`,
      title: project.name,
      note: project.tagline,
      activate: () => openLink(url),
    })),
);

/** One square a day, a column a week, under the total. Returns its height. */
const paintGrid = (
  painter: Painter,
  total: number,
  days: readonly ContributionDay[],
  top: number,
): number => {
  const y = top + 40;
  const weeks = Math.ceil(days.length / WEEKDAYS);
  const pitch = (painter.width - layout.margin * 2) / weeks;

  for (const [index, { level }] of days.entries()) {
    painter.fillBox(
      {
        x: layout.margin + Math.floor(index / WEEKDAYS) * pitch,
        y: y + (index % WEEKDAYS) * pitch,
        width: pitch - 3,
        height: pitch - 3,
      },
      levels[level] ?? "faint",
    );
  }

  painter.text(
    `${total} contributions in the last year`,
    layout.margin,
    top + 12,
    { size: 18, shade: "dim" },
  );

  return WEEKDAYS * pitch + 40;
};

const paintNotFetched = (painter: Painter, y: number): number => {
  painter.text(
    "The contributions were not fetched for this build.",
    layout.margin,
    y + 24,
    {
      size: 20,
    },
  );
  painter.text(PROFILE_URL.replace("https://", ""), layout.margin, y + 56, {
    size: 16,
    shade: painter.isActive("profile") ? "bright" : "dim",
    isMono: true,
  });
  painter.press(
    "profile",
    { x: layout.margin, y, width: 500, height: 76 },
    () => openLink(PROFILE_URL),
  );

  return 92;
};

export const paintGitHub: Paint = (painter, scroll) => {
  const { contributions, repositories } = gitHub;
  const rows =
    repositories?.map((repository) => toRow(repository)) ?? knownRepositories;
  let y = layout.bodyY + 20;

  paintFrame(painter, "github");
  painter.scrolled(bodyBox(painter), scroll, () => {
    y +=
      contributions === null
        ? paintNotFetched(painter, y)
        : paintGrid(painter, contributions.total, contributions.days, y) + 20;
    painter.stroke(
      [layout.margin, y, painter.width - layout.margin, y],
      "line",
    );
    y += paintRows(painter, rows, y);
  });

  return y - layout.bodyY;
};
