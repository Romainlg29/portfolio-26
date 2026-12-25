import type { FC } from "react";
import {
  dayOf,
  findRepository,
  type Project,
  type ProjectPart,
  projects,
} from "@/content";
import { pagePath } from "@/router/routes";
import {
  DeclassifiedStamp,
  Fact,
  LinkList,
  Section,
  Stars,
  Subject,
} from "../Marks";
import { Neighbours } from "../Neighbours";
import { Redacted } from "../Redacted";

const Parts: FC<{ parts: readonly ProjectPart[] }> = ({ parts }) => (
  <dl className="parts">
    {parts.map(({ name, summary }) => (
      <div key={name}>
        <dt>{name}</dt>
        <dd>
          <Redacted>{summary}</Redacted>
        </dd>
      </div>
    ))}
  </dl>
);

/** What GitHub says of the project, when it was asked. */
const RepositoryFacts: FC<{ project: Project }> = ({ project }) => {
  const repository = findRepository(project);

  if (repository === null) return null;

  const { language, stars, pushedAt } = repository;

  return (
    <>
      {language !== null && <Fact name="Language">{language}</Fact>}
      {stars > 0 && (
        <Fact name="Stars">
          <Stars count={stars} />
        </Fact>
      )}
      <Fact name="Last pushed">
        <time dateTime={pushedAt}>{dayOf(pushedAt)}</time>
      </Fact>
    </>
  );
};

const inOrder = projects.map(({ slug, name }) => ({
  path: pagePath("projects", slug),
  title: name,
}));

/** One project, whole. */
export const ProjectPage: FC<{ project: Project }> = ({ project }) => (
  <article>
    <header>
      <DeclassifiedStamp />
      <Subject>{project.name}</Subject>
      <dl className="facts">
        <Fact name="Status">{project.status}</Fact>
        {project.license !== null && (
          <Fact name="Licence">{project.license}</Fact>
        )}
        <RepositoryFacts project={project} />
      </dl>
      <p className="lead">{project.tagline}</p>
      <LinkList links={project.links} />
    </header>
    <Section id="summary" code="1." title="Summary">
      {project.paragraphs.map((paragraph) => (
        <p key={paragraph}>
          <Redacted>{paragraph}</Redacted>
        </p>
      ))}
    </Section>
    {project.parts.length > 0 && (
      <Section id="parts" code="2." title="Parts">
        <Parts parts={project.parts} />
      </Section>
    )}
    <Neighbours
      label="Projects"
      items={inOrder}
      path={pagePath("projects", project.slug)}
    />
  </article>
);
