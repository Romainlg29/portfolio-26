import type { FC, ReactNode } from "react";
import { dayOf, gitHub, type Link } from "@/content";

/**
 * The stamp of a declassified paper, in the corner of its first page: who
 * opened it, and the day its records are from.
 */
export const DeclassifiedStamp: FC = () => (
  <div className="stamp">
    <p>Declassified</p>
    <dl>
      <dt>By</dt>
      <dd>R. Le Gall</dd>
      {gitHub.fetchedAt !== null && (
        <>
          <dt>Date</dt>
          <dd>
            <time dateTime={gitHub.fetchedAt}>{dayOf(gitHub.fetchedAt)}</time>
          </dd>
        </>
      )}
    </dl>
  </div>
);

/** What a sheet is about, as the first line of a memorandum. */
export const Subject: FC<{ children: string }> = ({ children }) => (
  <div className="subject">
    <p aria-hidden>Subject</p>
    <h1>{children}</h1>
  </div>
);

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
        <a href={url} rel="noreferrer" target="_blank">
          {label}
        </a>
      </li>
    ))}
  </ul>
);

/** One line of a sheet's particulars. */
export const Fact: FC<{ name: string; children: ReactNode }> = ({
  name,
  children,
}) => (
  <div>
    <dt>{name}</dt>
    <dd>{children}</dd>
  </div>
);

/** A part of a sheet, its mark in the margin. */
export const Section: FC<{
  id: string;
  code: string;
  title: string;
  children: ReactNode;
}> = ({ id, code, title, children }) => (
  <section id={id} aria-labelledby={`${id}-title`}>
    <p className="code" aria-hidden>
      {code}
    </p>
    <div>
      <h2 id={`${id}-title`}>{title}</h2>
      {children}
    </div>
  </section>
);
