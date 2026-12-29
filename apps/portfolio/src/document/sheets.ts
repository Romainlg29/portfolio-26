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

/** One address as a page of the text version. */
export type Sheet = {
  path: string;
  route: Route;
  title: string;
  description: string;
  project: Project | null;
  article: Article | null;
};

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

/** What an address says about itself. An unknown one is the cover. */
export const sheetOf = (path: string): Sheet => {
  const route = matchRoute(path);
  const project = route.page === "projects" ? findProject(route.slug) : null;
  const article = route.page === "articles" ? findArticle(route.slug) : null;
  const sheet = { path: route.path, route, project, article };

  if (project !== null) {
    return {
      ...sheet,
      title: project.name,
      description: `${project.tagline}.`,
    };
  }

  if (article !== null) {
    return {
      ...sheet,
      title: article.title,
      description: article.summary,
    };
  }

  return {
    ...sheet,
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

/** Whether an address has words of its own, rather than a place in the hangar. */
export const isRead = ({ route }: Sheet): boolean =>
  route.path === "/" ||
  (route.station === "console" && route.page !== "aircraft");
