import { type FC, useMemo } from "react";
import { findArticle, findProject } from "@/content";
import { useRoute } from "@/router";
import { useConsolePage } from "./monitorContext";
import { paintAbout, paintContact } from "./screens/about";
import { paintArticle, paintArticles } from "./screens/articles";
import { paintGitHub } from "./screens/github";
import { paintProject, paintProjects } from "./screens/projects";

/** The projects, or the one the address names. */
export const ProjectsConsole: FC = () => {
  const { page, slug } = useRoute();
  const project = page === "projects" ? findProject(slug) : null;

  useConsolePage(
    "projects",
    useMemo(
      () => (project === null ? paintProjects : paintProject(project)),
      [project],
    ),
  );

  return null;
};

/** The articles, or the one the address names. */
export const ArticlesConsole: FC = () => {
  const { page, slug } = useRoute();
  const article = page === "articles" ? findArticle(slug) : null;

  useConsolePage(
    "articles",
    useMemo(
      () => (article === null ? paintArticles : paintArticle(article)),
      [article],
    ),
  );

  return null;
};

/** The year's contributions and the repositories. */
export const GitHubConsole: FC = () => {
  useConsolePage("github", paintGitHub);

  return null;
};

export const AboutConsole: FC = () => {
  useConsolePage("about", paintAbout);

  return null;
};

export const ContactConsole: FC = () => {
  useConsolePage("contact", paintContact);

  return null;
};
