import type { FC } from "react";

type Neighbour = { path: string; title: string };

/** The sheets before and after one, in the order of their list. */
export const Neighbours: FC<{
  /** What they are, for who cannot see where these links stand */
  label: string;
  items: readonly Neighbour[];
  path: string;
}> = ({ label, items, path }) => {
  const index = items.findIndex((item) => item.path === path);
  const previous = items[index - 1];
  const next = items[index + 1];

  if (!previous && !next) return null;

  return (
    <nav className="neighbours" aria-label={label}>
      {previous && (
        <a href={previous.path} rel="prev">
          <span>Previous</span> {previous.title}
        </a>
      )}
      {next && (
        <a href={next.path} rel="next">
          <span>Next</span> {next.title}
        </a>
      )}
    </nav>
  );
};
