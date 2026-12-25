/** Where the camera can stand. The hangar's `stations.json` uses these names. */
export type StationName = "desk" | "console" | "jet" | "doors" | "cockpit";

/** What a monitor can show. */
export type PageName =
  | "projects"
  | "about"
  | "aircraft"
  | "github"
  | "articles"
  | "contact";

export type Route = {
  path: string;
  title: string;
  station: StationName;
  page: PageName | null;
  /** The project or the article, under its page */
  slug: string | null;
};

const station = (
  path: string,
  title: string,
  name: StationName,
  page: PageName | null = null,
): Route => ({ path, title, station: name, page, slug: null });

export const routes: readonly Route[] = [
  station("/", "Hangar", "desk"),
  station("/projects", "Projects", "console", "projects"),
  station("/github", "GitHub", "console", "github"),
  station("/articles", "Articles", "console", "articles"),
  station("/about", "About", "console", "about"),
  station("/contact", "Contact", "console", "contact"),
  station("/bench", "Test bench", "console", "aircraft"),
  station("/jet", "Jet", "jet"),
  station("/doors", "Doors", "doors"),
  station("/cockpit", "Cockpit", "cockpit"),
];

const HOME = routes[0]!;
const byPath = new Map(routes.map((route) => [route.path, route]));
const WITH_DETAIL: ReadonlySet<PageName> = new Set(["projects", "articles"]);

/**
 * The route of an address. An unknown one is home, as the server answers any
 * path with the site.
 */
export const matchRoute = (pathname: string): Route => {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  const exact = byPath.get(path);

  if (exact) return exact;

  const cut = path.lastIndexOf("/");
  const parent = byPath.get(path.slice(0, cut));

  if (!parent?.page || !WITH_DETAIL.has(parent.page)) return HOME;

  return { ...parent, path, slug: decodeURIComponent(path.slice(cut + 1)) };
};

/** The address of a page, or of one project or article under it. */
export const pagePath = (page: PageName, slug?: string): string => {
  const route = routes.find((candidate) => candidate.page === page)!;

  return slug === undefined
    ? route.path
    : `${route.path}/${encodeURIComponent(slug)}`;
};

/** One level up: a project's list, the jet from its seat, then the desk. */
export const parentPath = ({ station: name, page, slug }: Route): string => {
  if (name === "cockpit") return "/jet";

  return page !== null && slug !== null ? pagePath(page) : "/";
};
