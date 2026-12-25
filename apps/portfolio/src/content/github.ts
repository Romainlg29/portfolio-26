import activity from "./github.json";
import type { GitHubActivity, Project, Repository } from "./types";

/** GitHub as it was when `pnpm content` last ran. */
export const gitHub: GitHubActivity = activity;

/** A project's repository as GitHub has it, or null when it is not fetched. */
export const findRepository = ({ links }: Project): Repository | null =>
  gitHub.repositories?.find(({ url }) =>
    links.some((link) => link.url === url),
  ) ?? null;
