import type { FC, ReactNode } from "react";
import { profile } from "@/content";
import type { PageName } from "@/router/routes";
import { Icon, type IconName } from "@/shell/Icon";
import { ArticlePage } from "./pages/ArticlePage";
import { Cover } from "./pages/Cover";
import { HangarPage } from "./pages/HangarPage";
import {
  AboutPage,
  ArticlesPage,
  ContactPage,
  GitHubPage,
  ProjectsPage,
} from "./pages/listPages";
import { ProjectPage } from "./pages/ProjectPage";
import { isRead, type Sheet, sheetOf } from "./sheets";

const pages: ReadonlyMap<PageName | null, FC> = new Map([
  ["projects", ProjectsPage],
  ["github", GitHubPage],
  ["articles", ArticlesPage],
  ["about", AboutPage],
  ["contact", ContactPage],
]);

const sections: readonly { section: string; icon: IconName }[] = [
  { section: "/projects", icon: "projects" },
  { section: "/articles", icon: "articles" },
  { section: "/github", icon: "github" },
  { section: "/about", icon: "about" },
  { section: "/contact", icon: "contact" },
];

const bodyOf = (sheet: Sheet): ReactNode => {
  const { route, project, article } = sheet;

  if (project !== null) return <ProjectPage project={project} />;
  if (article !== null) return <ArticlePage article={article} />;
  if (route.path === "/") return <Cover />;
  if (!isRead(sheet)) return <HangarPage route={route} />;

  const Page = pages.get(route.page);

  return Page && <Page />;
};

/** Over the text: his name, the sections, and the way to the hangar. */
const Bar: FC<{ sheet: Sheet }> = ({ sheet: { path } }) => (
  <div className="bar">
    <a
      className="glass glass-key"
      href="/"
      aria-current={path === "/" ? "page" : undefined}
    >
      {profile.name}
    </a>
    <nav className="glass glass-tabs" aria-label="Sections">
      {sections.map(({ section, icon }) => (
        <a
          key={section}
          href={section}
          aria-current={
            path === section
              ? "page"
              : path.startsWith(`${section}/`)
                ? "true"
                : undefined
          }
        >
          <Icon name={icon} />
          {sheetOf(section).title}
        </a>
      ))}
    </nav>
    <a
      className="glass glass-key"
      href={`${path}?view=hangar`}
      data-view="hangar"
    >
      <Icon name="hangar" />
      3D hangar
    </a>
  </div>
);

/** One address as plain HTML: what the consoles show there, to be read. */
export const Document: FC<{ path: string }> = ({ path }) => {
  const sheet = sheetOf(path);

  return (
    <>
      <Bar sheet={sheet} />
      <main id="text" tabIndex={-1}>
        {bodyOf(sheet)}
      </main>
    </>
  );
};
