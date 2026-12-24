import {
  type FC,
  type RefObject,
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

/** On a phone the links do not all fit: brings the current one into sight. */
const useCurrentInSight = (route: Route): RefObject<HTMLElement | null> => {
  const nav = useRef<HTMLElement>(null);

  useEffect(() => {
    nav.current
      ?.querySelector("[aria-current]")
      ?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [route]);

  return nav;
};

/** The site's links over the hangar, plain anchors to its stations. */
export const Overlay: FC = () => {
  const route = useRoute();
  const nav = useCurrentInSight(route);
  const readText = useCallback(() => void showView("text"), []);

  useTitle(route);
  useWayBack(route);

  return (
    <div className="overlay">
      <nav ref={nav} aria-label="Stations">
        {linked.map(({ path, title }) => (
          <a
            key={path}
            href={path}
            aria-current={isUnder(route, path) ? "page" : undefined}
          >
            {title}
          </a>
        ))}
        <button type="button" onClick={readText}>
          Text version
        </button>
      </nav>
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
