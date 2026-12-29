import type { FC } from "react";
import { contacts, gitHub, profile } from "@/content";
import { LinkList, Section } from "../Marks";
import { ArticleRegister, ProjectRegister } from "../Registers";

/** All of it at a glance: who, what, and where the rest is. */
export const Cover: FC = () => {
  const { contributions, repositories } = gitHub;

  return (
    <>
      <header>
        <h1>{profile.name}</h1>
        <p className="lead">{profile.headline}</p>
      </header>
      <Section id="projects" title="Projects">
        <ProjectRegister heading="h3" />
      </Section>
      <Section id="articles" title="Articles">
        <ArticleRegister heading="h3" />
      </Section>
      <Section id="github" title="GitHub">
        <p>
          {contributions !== null &&
            `${contributions.total.toLocaleString("en")} contributions in the last year. `}
          <a href="/github">
            {repositories === null
              ? "The repositories"
              : `All ${repositories.length} public repositories`}
          </a>
        </p>
      </Section>
      <Section id="about" title="About">
        <p>{profile.interests}</p>
        <p>I work with {profile.tools.join(", ")}.</p>
      </Section>
      <Section id="contact" title="Contact">
        <LinkList links={contacts} />
      </Section>
    </>
  );
};
