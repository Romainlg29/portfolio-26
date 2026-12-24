import type { FC, ReactNode } from "react";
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

/** The line at the top of every sheet: the file, the sheet, its sections. */
const Strip: FC<{ sheet: Sheet }> = ({ sheet: { path, code } }) => (
  <div className="strip">
    <p>
      <a href="/" aria-current={path === "/" ? "page" : undefined}>
        File {FILE_NUMBER}
      </a>{" "}
      <span>Sheet {code}</span>
    </p>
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

/** The end of a sheet: how many there are, the bars, and the way to the hangar. */
const Foot: FC<{ sheet: Sheet }> = ({ sheet }) => {
  const read = pagePaths().filter((path) => isRead(sheetOf(path)));
  const index = read.indexOf(sheet.path);

  return (
    <footer>
      <p>
        {index === -1
          ? `File ${FILE_NUMBER}`
          : `Sheet ${index + 1} of ${read.length}`}
      </p>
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
};

/** One address as plain HTML: what the consoles show there, to be read. */
export const Document: FC<{ path: string }> = ({ path }) => {
  const sheet = sheetOf(path);

  return (
    <>
      <Strip sheet={sheet} />
      <main id="text" tabIndex={-1}>
        {bodyOf(sheet)}
      </main>
      <Foot sheet={sheet} />
    </>
  );
};
