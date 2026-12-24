import type { FC } from "react";
import { contacts, dayOf, gitHub, profile } from "@/content";
import { DeclassifiedStamp, Fact, LinkList, Section, Subject } from "../Marks";
import { Redacted } from "../Redacted";
import { ArticleRegister, ProjectRegister } from "../Registers";
import { countSheets } from "../sheets";

/** The whole file at a glance: who, what, and where the rest is. */
export const Cover: FC = () => {
  const { contributions, repositories, fetchedAt } = gitHub;

  return (
    <>
      <header className="cover">
        <DeclassifiedStamp />
        <Subject>{profile.name}</Subject>
        <dl className="facts">
          <Fact name="Sheets">{countSheets()}</Fact>
          <Fact name="Occupation">Software engineer</Fact>
          <Fact name="Base">Brest, France</Fact>
          {fetchedAt !== null && (
            <Fact name="Records as of">
              <time dateTime={fetchedAt}>{dayOf(fetchedAt)}</time>
            </Fact>
          )}
        </dl>
        <p className="lead">{profile.headline}</p>
      </header>
      <Section id="projects" code="1." title="Projects">
        <ProjectRegister heading="h3" />
      </Section>
      <Section id="articles" code="2." title="Articles">
        <ArticleRegister heading="h3" />
      </Section>
      <Section id="github" code="3." title="GitHub">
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
      <Section id="about" code="4." title="About">
        <p>
          <Redacted>{profile.interests}</Redacted>
        </p>
        <p>I work with {profile.tools.join(", ")}.</p>
      </Section>
      <Section id="contact" code="5." title="Contact">
        <LinkList links={contacts} />
      </Section>
    </>
  );
};
