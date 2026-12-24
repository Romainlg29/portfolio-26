import type { FC } from "react";
import { contacts, dayOf, gitHub, profile } from "@/content";
import { ContributionGrid } from "../ContributionGrid";
import { LinkList } from "../Marks";
import { Redacted } from "../Redacted";
import {
  ArticleRegister,
  ProjectRegister,
  RepositoryRegister,
} from "../Registers";

const PROFILE_URL = `https://github.com/${profile.gitHubLogin}`;

/** Every project. */
export const ProjectsPage: FC = () => (
  <>
    <header>
      <h1>Projects</h1>
    </header>
    <ProjectRegister heading="h2" />
  </>
);

/** Every article, and how to follow them. */
export const ArticlesPage: FC = () => (
  <>
    <header>
      <h1>Articles</h1>
    </header>
    <ArticleRegister heading="h2" />
    <p>
      <a href="/feed.xml">RSS feed</a>
    </p>
  </>
);

/** The year on GitHub and the repositories, or where to look instead. */
export const GitHubPage: FC = () => {
  const { contributions, repositories, fetchedAt } = gitHub;

  return (
    <>
      <header>
        <h1>GitHub</h1>
      </header>
      {contributions !== null && <ContributionGrid {...contributions} />}
      {repositories !== null && <RepositoryRegister heading="h2" />}
      <p>
        {fetchedAt === null
          ? "The activity was not fetched for this build. It is on "
          : `As of ${dayOf(fetchedAt)}. The rest is on `}
        <a href={PROFILE_URL} rel="noreferrer" target="_blank">
          my profile
        </a>
        .
      </p>
    </>
  );
};

export const AboutPage: FC = () => (
  <div className="prose">
    <header>
      <h1>About</h1>
      <p className="lead">{profile.headline}</p>
    </header>
    <p>
      <Redacted>{profile.interests}</Redacted>
    </p>
    <p>
      I work with {profile.tools.join(", ")}. See{" "}
      <a href="/projects">the projects</a>.
    </p>
  </div>
);

export const ContactPage: FC = () => (
  <>
    <header>
      <h1>Contact</h1>
    </header>
    <LinkList links={contacts} />
  </>
);
