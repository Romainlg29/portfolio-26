import type { FC, ReactNode } from "react";
import { articles, contacts, profile, projects } from "@/content";
import { ArticleSection } from "./ArticleSection";
import { GitHubSection } from "./GitHubSection";
import { LinkList } from "./LinkList";
import { ProjectSection } from "./ProjectSection";

const Section: FC<{ id: string; title: string; children: ReactNode }> = ({
  id,
  title,
  children,
}) => (
  <section id={id} aria-labelledby={`${id}-title`}>
    <h2 id={`${id}-title`}>{title}</h2>
    {children}
  </section>
);

/** Everything the consoles show, as one page of plain HTML. */
export const Document: FC = () => (
  <>
    <header>
      <h1>{profile.name}</h1>
      <p>{profile.headline}</p>
      <nav aria-label="Sections">
        <a href="#projects">Projects</a>
        <a href="#github">GitHub</a>
        <a href="#articles">Articles</a>
        <a href="#about">About</a>
        <a href="#contact">Contact</a>
        <a href="/?view=hangar">Enter the hangar (3D)</a>
      </nav>
    </header>
    <main>
      <Section id="projects" title="Projects">
        {projects.map((project) => (
          <ProjectSection key={project.slug} project={project} />
        ))}
      </Section>
      <Section id="github" title="GitHub">
        <GitHubSection />
      </Section>
      <Section id="articles" title="Articles">
        {articles.length === 0 && <p>No article yet.</p>}
        {articles.map((article) => (
          <ArticleSection key={article.slug} article={article} />
        ))}
      </Section>
      <Section id="about" title="About">
        <p>{profile.interests}</p>
        <p>I work with {profile.tools.join(", ")}.</p>
      </Section>
      <Section id="contact" title="Contact">
        <LinkList links={contacts} />
      </Section>
    </main>
  </>
);
