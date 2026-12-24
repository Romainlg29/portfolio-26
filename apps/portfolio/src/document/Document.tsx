import type { FC, ReactNode } from "react";
import { profile } from "@/content";
import type { PageName } from "@/router/routes";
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
import { FILE_NUMBER, isRead, pagePaths, type Sheet, sheetOf } from "./sheets";

const pages: ReadonlyMap<PageName | null, FC> = new Map([
  ["projects", ProjectsPage],
  ["github", GitHubPage],
  ["articles", ArticlesPage],
  ["about", AboutPage],
  ["contact", ContactPage],
]);

const sections = ["/projects", "/articles", "/github", "/about", "/contact"];

const bodyOf = (sheet: Sheet): ReactNode => {
  const { route, project, article } = sheet;

  if (project !== null) return <ProjectPage project={project} />;
  if (article !== null) return <ArticlePage article={article} />;
  if (route.path === "/") return <Cover />;
  if (!isRead(sheet)) return <HangarPage route={route} />;

  const Page = pages.get(route.page);

  return Page && <Page />;
};

/** Over the paper: his name, back to the cover, and the file's sections. */
const Strip: FC<{ sheet: Sheet }> = ({ sheet: { path } }) => (
  <div className="strip">
    <a href="/" aria-current={path === "/" ? "page" : undefined}>
      {profile.name}
    </a>
    <nav aria-label="Sections">
      {sections.map((section) => (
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
          {sheetOf(section).title}
        </a>
      ))}
    </nav>
  </div>
);

/**
 * The line at the head and the foot of a page, where its classification stands,
 * struck out: the file is open.
 */
const Banner: FC<{ start: string; end: string }> = ({ start, end }) => (
  <div className="banner">
    <span>{start}</span>
    <s aria-hidden>Secret</s>
    <span>{end}</span>
  </div>
);

/** Its place among the sheets there are to read, if it is one of them. */
const pageNumberOf = (sheet: Sheet): string => {
  const read = pagePaths().filter((path) => isRead(sheetOf(path)));
  const index = read.indexOf(sheet.path);

  return index === -1 ? "" : `Page ${index + 1} of ${read.length}`;
};

/** Under the paper: the bars, and the way to the hangar. */
const Foot: FC<{ sheet: Sheet }> = ({ sheet }) => (
  <footer>
    <p>
      <label>
        <input type="checkbox" id="lift" /> Lift every bar
      </label>
    </p>
    <p>
      <a href={`${sheet.path}?view=hangar`} data-view="hangar">
        Enter the hangar in 3D
      </a>
    </p>
  </footer>
);

/** One address as plain HTML: what the consoles show there, to be read. */
export const Document: FC<{ path: string }> = ({ path }) => {
  const sheet = sheetOf(path);

  return (
    <>
      <Strip sheet={sheet} />
      <main id="text" tabIndex={-1}>
        <Banner start={`File ${FILE_NUMBER}`} end={`Sheet ${sheet.code}`} />
        {bodyOf(sheet)}
        <Banner start={`File ${FILE_NUMBER}`} end={pageNumberOf(sheet)} />
      </main>
      <Foot sheet={sheet} />
    </>
  );
};
