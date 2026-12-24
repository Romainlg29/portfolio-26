import {
  type FC,
  type KeyboardEvent as ReactKeyboardEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { profile } from "@/content";
import { onProgress } from "@/loading";
import { navigate, parentPath, type Route, routes, useRoute } from "@/router";
import { showView } from "./view";

/** The cockpit is reached from the jet, which it is part of. */
const linked = routes.filter(({ station }) => station !== "cockpit");

const isUnder = (route: Route, path: string): boolean =>
  route.path === path || (path !== "/" && route.path.startsWith(`${path}/`));

/** Says what is still coming once the hangar is up: the finer jet. */
const Streaming: FC = () => {
  const [percent, setPercent] = useState(100);

  useEffect(
    () => onProgress(({ share }) => setPercent(Math.floor(share * 100))),
    [],
  );

  return percent < 100 ? (
    <p className="streaming" role="status">
      Loading the detailed jet, {percent} %
    </p>
  ) : null;
};

const useTitle = ({ title, path }: Route): void => {
  useEffect(() => {
    document.title = path === "/" ? profile.name : `${title} · ${profile.name}`;
  }, [title, path]);
};

/** Goes up a level from a view with no console of its own to answer Escape. */
const useWayBack = (route: Route): void => {
  useEffect(() => {
    if (route.path === "/" || route.station === "console") return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") navigate(parentPath(route));
    };

    addEventListener("keydown", onKeyDown);

    return () => removeEventListener("keydown", onKeyDown);
  }, [route]);
};

const MENU = "menu";

/** The browser shuts the menu on Escape, which is then not the way back too. */
const keepEscape = (event: ReactKeyboardEvent<HTMLElement>): void => {
  const isOpen = event.currentTarget.querySelector(":popover-open") !== null;

  if (event.key === "Escape" && isOpen) event.stopPropagation();
};

/**
 * Every place of the site, behind one button. The hangar itself leads to all of
 * them, but only for who can see it and point at it: this is for everyone.
 */
const Menu: FC<{ route: Route }> = ({ route }) => {
  const list = useRef<HTMLElement>(null);
  const close = useCallback(() => list.current?.hidePopover(), []);
  const readText = useCallback(() => void showView("text"), []);

  return (
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- it only stops a key pressed inside
    <div className="menu" onKeyDown={keepEscape}>
      <button type="button" popoverTarget={MENU}>
        Menu
      </button>
      <nav ref={list} id={MENU} popover="auto" aria-label="Stations">
        {linked.map(({ path, title }) => (
          <a
            key={path}
            href={path}
            aria-current={isUnder(route, path) ? "page" : undefined}
            onClick={close}
          >
            {title}
          </a>
        ))}
        <button type="button" onClick={readText}>
          Text version
        </button>
      </nav>
    </div>
  );
};

/** What is laid over the hangar: the menu, the way back, what is loading. */
export const Overlay: FC = () => {
  const route = useRoute();

  useTitle(route);
  useWayBack(route);

  return (
    <div className="overlay">
      <Menu route={route} />
      {route.path !== "/" && (
        <a className="back" href={parentPath(route)}>
          Back
        </a>
      )}
      <p className="spoken" role="status">
        {route.title}
      </p>
      <Streaming />
    </div>
  );
};
