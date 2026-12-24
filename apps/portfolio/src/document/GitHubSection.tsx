import type { FC } from "react";
import { gitHub, profile } from "@/content";

/** What was fetched from GitHub at the build, or where to look instead. */
export const GitHubSection: FC = () => {
  const { contributions, repositories, fetchedAt } = gitHub;

  return (
    <>
      {contributions !== null && (
        <p>{contributions.total} contributions in the last year.</p>
      )}
      {repositories !== null && (
        <ul>
          {repositories.map(({ name, url, description }) => (
            <li key={name}>
              <a href={url} rel="noreferrer" target="_blank">
                {name}
              </a>
              {description !== null && `: ${description}`}
            </li>
          ))}
        </ul>
      )}
      {fetchedAt === null ? (
        <p>
          The activity was not fetched for this build. It is on{" "}
          <a href={`https://github.com/${profile.gitHubLogin}`}>my profile</a>.
        </p>
      ) : (
        <p>As of {fetchedAt.slice(0, 10)}.</p>
      )}
    </>
  );
};
