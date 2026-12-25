import {
  type Article,
  articles,
  findArticle,
  findProject,
  profile,
  type Project,
  projects,
} from "@/content";
import { matchRoute, pagePath, type Route, routes } from "@/router/routes";

/** One address as a page of the file. */
export type Sheet = {
  path: string;
  route: Route;
  /** Its mark in the file, such as `P-02` for the second project */
  code: string;
  title: string;
  description: string;
  project: Project | null;
  article: Article | null;
};

/** The file's own mark: his initials, and his number on GitHub. */
export const FILE_NUMBER = "RLG-29";

const LETTERS = new Map([
  ["/", "00"],
  ["/projects", "P"],
  ["/github", "G"],
  ["/articles", "A"],
  ["/about", "B"],
  ["/contact", "C"],
  ["/jet", "H-1"],
  ["/doors", "H-2"],
  ["/cockpit", "H-3"],
  ["/bench", "H-4"],
]);

const DESCRIPTIONS = new Map([
  [
    "/projects",
    `The projects of ${profile.name}: ${projects.map(({ name }) => name).join(", ")}.`,
  ],
  ["/github", `The public repositories of ${profile.name}, and their stars.`],
  ["/articles", `What ${profile.name} has written.`],
  ["/about", profile.interests],
  ["/contact", `Where to find ${profile.name}.`],
]);

/** An item's mark under its section's letter. */
export const itemCode = (letter: string, index: number): string =>
  `${letter}-${String(index + 1).padStart(2, "0")}`;

/** What an address says about itself. An unknown one is the cover. */
export const sheetOf = (path: string): Sheet => {
  const route = matchRoute(path);
  const project = route.page === "projects" ? findProject(route.slug) : null;
  const article = route.page === "articles" ? findArticle(route.slug) : null;
  const sheet = { path: route.path, route, project, article };

  if (project !== null) {
    return {
      ...sheet,
      code: itemCode("P", projects.indexOf(project)),
      title: project.name,
      description: `${project.tagline}.`,
    };
  }

  if (article !== null) {
    return {
      ...sheet,
      // The first written keeps its number as others are added
      code: itemCode("A", articles.length - 1 - articles.indexOf(article)),
      title: article.title,
      description: article.summary,
    };
  }

  return {
    ...sheet,
    code: LETTERS.get(route.path) ?? "00",
    title: route.path === "/" ? profile.name : route.title,
    description: DESCRIPTIONS.get(route.path) ?? profile.description,
  };
};

/** Every address the site answers. */
export const pagePaths = (): string[] => [
  ...routes.map(({ path }) => path),
  ...projects.map(({ slug }) => pagePath("projects", slug)),
  ...articles.map(({ slug }) => pagePath("articles", slug)),
];

/** How many sheets there are to read. */
export const countSheets = (): number =>
  pagePaths().filter((path) => isRead(sheetOf(path))).length;

/** Whether an address has words of its own, rather than a place in the hangar. */
export const isRead = ({ route }: Sheet): boolean =>
  route.path === "/" ||
  (route.station === "console" && route.page !== "aircraft");
