import type { FC } from "react";
import type { Link } from "@/content";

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
