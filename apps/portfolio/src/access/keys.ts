import type { JetSide } from "@/camera/jetSide";
import { parentPath, type Route, routes } from "@/router/routes";
import type { OutlineName } from "./outlined";

/** What a hidden button does, and what of the scene it stands for. */
export type AccessKey = {
  label: string;
  /** What is outlined while it has the focus; without it, it shows itself */
  outline?: OutlineName;
} & (
  | { does: "go"; path: string }
  | { does: "turn"; side: JetSide }
  | { does: "press-button" }
  | { does: "read" }
);

const routeOf = (path: string): Route =>
  routes.find((route) => route.path === path)!;

/** A page of the monitors, in the place its tab has on them. */
const page = (path: string): AccessKey => {
  const { title, page: name } = routeOf(path);

  return { label: title, does: "go", path, outline: name! };
};

const pages: readonly AccessKey[] = [
  page("/projects"),
  page("/about"),
  page("/bench"),
  page("/github"),
  page("/articles"),
  page("/contact"),
];

const toJet: AccessKey = {
  label: "Jet",
  does: "go",
  path: "/jet",
  outline: "jet",
};
const toDesk: AccessKey = { label: "Desk", does: "go", path: "/" };
const toText: AccessKey = { label: "Text version", does: "read" };

/** The two ends of the red button's work are told apart where it is drawn. */
const redButton: AccessKey = {
  label: "Red button",
  does: "press-button",
  outline: "button",
};

const sides: readonly AccessKey[] = [
  { label: "Front", does: "turn", side: "front" },
  { label: "Weapon bay", does: "turn", side: "bay" },
  { label: "Rear", does: "turn", side: "rear" },
  { label: "Exhausts from the side", does: "turn", side: "flames" },
  { label: "Nozzles", does: "turn", side: "nozzles" },
];

const climbIn: AccessKey = {
  label: "Sit in the cockpit",
  does: "go",
  path: "/cockpit",
  outline: "canopy",
};

/**
 * The hidden buttons of a place: all that a press in the picture does there.
 * A console and the cockpit have keys of their own for what they hold, so
 * these are only the ways out of them. The way back is a button of its own.
 */
export const keysAt = (route: Route): readonly AccessKey[] => {
  switch (route.station) {
    case "desk":
      // The way to the text is a button that is seen there
      return [...pages, redButton, toJet];
    case "console":
      // The bench has a key of its own that walks to the jet
      return [...pages, ...(route.page === "aircraft" ? [] : [toJet]), toText];
    case "jet":
      return [...sides, climbIn, toText];
    case "cockpit":
      return [toDesk, toText];
    case "doors":
      return [toText];
  }
};

/** Whether an address is a page, or is under it. */
export const isUnder = (route: Route, path: string): boolean =>
  route.path === path || (path !== "/" && route.path.startsWith(`${path}/`));

/** Places that are things: the others go by their title. */
const PLACES: ReadonlyMap<string, string> = new Map([
  ["/", "the desk"],
  ["/jet", "the jet"],
]);

/** What the way back says it goes to: null at the desk, which has none. */
export const wayBack = (
  route: Route,
): { path: string; name: string } | null => {
  if (route.path === "/") return null;

  const path = parentPath(route);

  return { path, name: PLACES.get(path) ?? routeOf(path).title };
};
