import type { FC } from "react";
import { articles, dayOf, findRepository, gitHub, projects } from "@/content";
import { pagePath } from "@/router/routes";
import { Stars } from "./Marks";
import { itemCode } from "./sheets";

/** Under a sheet's title, or under a section's. */
type Level = { heading: "h2" | "h3" };

/** The projects, each with its number, its state and a link to its sheet. */
export const ProjectRegister: FC<Level> = ({ heading: Heading }) => (
  <ol className="register">
    {projects.map((project, index) => (
      <li key={project.slug}>
        <span className="code">{itemCode("P", index)}</span>
        <div>
          <Heading>
            <a href={pagePath("projects", project.slug)}>{project.name}</a>
          </Heading>
          <p>{project.tagline}</p>
        </div>
        <p className="aside">
          <span>{project.status}</span>
          <Stars count={findRepository(project)?.stars ?? 0} />
        </p>
      </li>
    ))}
  </ol>
);

/** The articles, the last first. */
export const ArticleRegister: FC<Level> = ({ heading: Heading }) =>
  articles.length === 0 ? (
    <p>No article yet. They will be listed here as they are written.</p>
  ) : (
    <ol className="register">
      {articles.map(({ slug, title, summary, date }, index) => (
        <li key={slug}>
          <span className="code">
            {itemCode("A", articles.length - 1 - index)}
          </span>
          <div>
            <Heading>
              <a href={pagePath("articles", slug)}>{title}</a>
            </Heading>
            <p>{summary}</p>
          </div>
          <p className="aside">
            <time dateTime={date}>{date}</time>
          </p>
        </li>
      ))}
    </ol>
  );

/** The repositories, the last pushed first. */
export const RepositoryRegister: FC<Level> = ({ heading: Heading }) => (
  <ol className="register">
    {gitHub.repositories?.map(
      ({ name, url, description, language, stars, pushedAt }, index) => (
        <li key={name}>
          <span className="code">{itemCode("G", index)}</span>
          <div>
            <Heading>
              <a href={url} rel="noreferrer" target="_blank">
                {name}
              </a>
            </Heading>
            {description !== null && <p>{description}</p>}
          </div>
          <p className="aside">
            {language !== null && <span>{language}</span>}
            <Stars count={stars} />
            <time dateTime={pushedAt}>{dayOf(pushedAt)}</time>
          </p>
        </li>
      ),
    )}
  </ol>
);
