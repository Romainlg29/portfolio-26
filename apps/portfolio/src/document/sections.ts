import type { IconName } from "@/shell/Icon";

type Section = { path: string; title: string; icon: IconName };

/** What the bar over the text leads to. It is known in the browser too, so no content is here. */
export const sections: readonly Section[] = [
  { path: "/projects", title: "Projects", icon: "projects" },
  { path: "/articles", title: "Articles", icon: "articles" },
  { path: "/github", title: "GitHub", icon: "github" },
  { path: "/about", title: "About", icon: "about" },
  { path: "/contact", title: "Contact", icon: "contact" },
];

/** The section that an address is in, if it is in one. */
export const sectionOf = (path: string): string | null =>
  sections.find(
    (section) => path === section.path || path.startsWith(`${section.path}/`),
  )?.path ?? null;
