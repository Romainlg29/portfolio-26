import { renderToStaticMarkup } from "react-dom/server";
import {
  articles,
  findArticle,
  findProject,
  profile,
  projects,
} from "@/content";
import { matchRoute, pagePath, routes } from "@/router/routes";
import { Document } from "./Document";

/** The whole content, as HTML. */
export const renderDocument = (): string => renderToStaticMarkup(<Document />);

/** Every address the site answers. */
export const pagePaths = (): string[] => [
  ...routes.map((route) => route.path),
  ...projects.map((project) => pagePath("projects", project.slug)),
  ...articles.map((article) => pagePath("articles", article.slug)),
];

const describe = (path: string): { title: string; description: string } => {
  const route = matchRoute(path);

  if (route.path === "/") {
    return { title: profile.name, description: profile.description };
  }

  const project = route.page === "projects" ? findProject(route.slug) : null;
  const article = route.page === "articles" ? findArticle(route.slug) : null;

  return {
    title: `${project?.name ?? article?.title ?? route.title} · ${profile.name}`,
    description: project?.tagline ?? article?.summary ?? profile.description,
  };
};

/** A page's title and description, for search engines and shared links. */
export const pageHead = (path: string): string => {
  const { title, description } = describe(path);
  const url = `${profile.siteUrl}${path}`;

  return renderToStaticMarkup(
    <>
      <title>{title}</title>
      <meta name="description" content={description} />
      <link rel="canonical" href={url} />
      <meta property="og:title" content={title} />
      <meta property="og:description" content={description} />
      <meta property="og:url" content={url} />
    </>,
  );
};
