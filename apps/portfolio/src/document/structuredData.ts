import { contacts, findRepository, profile } from "@/content";
import type { Sheet } from "./sheets";

const CONTEXT = "https://schema.org";

const urlOf = (path: string): string => `${profile.siteUrl}${path}`;

const person = {
  "@type": "Person",
  name: profile.name,
  url: profile.siteUrl,
  jobTitle: "Software engineer",
  sameAs: contacts.map(({ url }) => url),
};

const describeProject = ({ project, path, description }: Sheet) => {
  if (project === null) return null;

  const repository = findRepository(project);

  return {
    "@type": "SoftwareSourceCode",
    name: project.name,
    description,
    url: urlOf(path),
    author: person,
    codeRepository: project.links.find(({ label }) => label === "Source")?.url,
    programmingLanguage: repository?.language ?? undefined,
    license:
      project.license === null
        ? undefined
        : `https://spdx.org/licenses/${project.license}`,
  };
};

const describeArticle = ({ article, path }: Sheet) =>
  article && {
    "@type": "BlogPosting",
    headline: article.title,
    description: article.summary,
    datePublished: article.date,
    mainEntityOfPage: urlOf(path),
    author: person,
  };

const describePage = ({ path, title, description }: Sheet) =>
  path === "/"
    ? {
        "@type": "ProfilePage",
        url: urlOf(path),
        name: title,
        mainEntity: person,
      }
    : {
        "@type": "WebPage",
        url: urlOf(path),
        name: title,
        description,
        author: person,
      };

/** The way down to a project or an article, for a search engine to show. */
const describeTrail = ({ route, path, title }: Sheet) =>
  route.slug === null
    ? []
    : [
        {
          "@type": "BreadcrumbList",
          itemListElement: [
            { name: profile.name, item: urlOf("/") },
            {
              name: route.title,
              item: urlOf(path.slice(0, path.lastIndexOf("/"))),
            },
            { name: title, item: urlOf(path) },
          ].map((step, index) => ({
            "@type": "ListItem",
            position: index + 1,
            ...step,
          })),
        },
      ];

/** What a sheet is about, as schema.org says it. */
export const structuredData = (sheet: Sheet): string =>
  JSON.stringify({
    "@context": CONTEXT,
    "@graph": [
      describeProject(sheet) ?? describeArticle(sheet) ?? describePage(sheet),
      ...describeTrail(sheet),
    ],
    // A "</script>" in a title would otherwise end the data there
  }).replaceAll("<", String.raw`\u003c`);
