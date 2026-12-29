import type { FC, ReactNode } from "react";
import type { Link } from "@/content";

/** How many stars a repository has, and nothing when it has none. */
export const Stars: FC<{ count: number }> = ({ count }) =>
  count > 0 && (
    <span className="stars">
      <span aria-hidden>★ </span>
      {count.toLocaleString("en")}
      <span className="spoken-only">{count === 1 ? " star" : " stars"}</span>
    </span>
  );

/** Links to other sites. */
export const LinkList: FC<{ links: readonly Link[] }> = ({ links }) => (
  <ul className="links">
    {links.map(({ label, url }) => (
      <li key={url}>
        <a
          className="glass glass-key"
          href={url}
          rel="noreferrer"
          target="_blank"
        >
          {label}
        </a>
      </li>
    ))}
  </ul>
);

/** One of a page's particulars. */
export const Fact: FC<{ name: string; children: ReactNode }> = ({
  name,
  children,
}) => (
  <div>
    <dt>{name}</dt>
    <dd>{children}</dd>
  </div>
);

/** A part of a page. */
export const Section: FC<{
  id: string;
  title: string;
  children: ReactNode;
}> = ({ id, title, children }) => (
  <section id={id} aria-labelledby={`${id}-title`}>
    <h2 id={`${id}-title`}>{title}</h2>
    {children}
  </section>
);
