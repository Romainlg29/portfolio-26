// Writes src/content/github.json: `pnpm content`.
// With a GITHUB_TOKEN in the environment it asks the GraphQL API, without one the public pages.
import { writeFileSync } from "node:fs";
import { profile } from "../src/content/profile.ts";
import type { GitHubActivity } from "../src/content/types.ts";
import {
  readCalendar,
  readContributionPage,
  readRepositories,
} from "./github-responses.ts";

const OUTPUT = new URL("../src/content/github.json", import.meta.url);
const LOGIN = profile.gitHubLogin;
const TIMEOUT_MILLISECONDS = 20_000;

const CALENDAR = `query ($login: String!) {
  user(login: $login) {
    contributionsCollection {
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date contributionLevel } }
      }
    }
  }
}`;

const request = async (
  url: string,
  options: RequestInit = {},
): Promise<Response> => {
  const response = await fetch(url, {
    ...options,
    signal: AbortSignal.timeout(TIMEOUT_MILLISECONDS),
  });

  if (!response.ok) throw new Error(`${url} answered ${response.status}`);

  return response;
};

const authorization = (): Record<string, string> => {
  const token = process.env.GITHUB_TOKEN;

  return token === undefined ? {} : { authorization: `Bearer ${token}` };
};

const fetchContributions = async () => {
  if (process.env.GITHUB_TOKEN === undefined) {
    const page = await request(
      `https://github.com/users/${LOGIN}/contributions`,
    );

    return readContributionPage(await page.text());
  }

  const response = await request("https://api.github.com/graphql", {
    method: "POST",
    headers: authorization(),
    body: JSON.stringify({ query: CALENDAR, variables: { login: LOGIN } }),
  });

  return readCalendar(await response.json());
};

const fetchRepositories = async () => {
  const response = await request(
    `https://api.github.com/users/${LOGIN}/repos?per_page=100&sort=pushed`,
    { headers: authorization() },
  );

  return readRepositories(await response.json());
};

const [contributions, repositories] = await Promise.allSettled([
  fetchContributions(),
  fetchRepositories(),
]);

for (const result of [contributions, repositories]) {
  if (result.status === "rejected") {
    console.error(`Not fetched: ${String(result.reason)}`);
    process.exitCode = 1;
  }
}

// A refusal keeps the file as it was: an old answer is better than none, and is dated
if (
  contributions.status === "fulfilled" ||
  repositories.status === "fulfilled"
) {
  const activity: GitHubActivity = {
    fetchedAt: new Date().toISOString(),
    contributions:
      contributions.status === "fulfilled" ? contributions.value : null,
    repositories:
      repositories.status === "fulfilled" ? repositories.value : null,
  };

  writeFileSync(OUTPUT, `${JSON.stringify(activity, null, 2)}\n`);
  console.log(`Wrote ${OUTPUT.pathname}`);
}
