import type { FC } from "react";
import type { Project } from "@/content";
import { LinkList } from "./LinkList";

/** One project, whole. */
export const ProjectSection: FC<{ project: Project }> = ({ project }) => (
  <article id={project.slug}>
    <h3>
      {project.name} <small>{project.status}</small>
    </h3>
    {project.paragraphs.map((paragraph) => (
      <p key={paragraph}>{paragraph}</p>
    ))}
    {project.parts.length > 0 && (
      <dl>
        {project.parts.map(({ name, summary }) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{summary}</dd>
          </div>
        ))}
      </dl>
    )}
    <LinkList links={project.links} />
  </article>
);
