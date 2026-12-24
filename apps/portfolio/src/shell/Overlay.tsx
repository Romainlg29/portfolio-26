import { type FC, useCallback, useEffect, useState } from "react";
import { profile } from "@/content";
import { onProgress } from "@/loading";
import { parentPath, type Route, routes, useRoute } from "@/router";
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

/** The site's links over the hangar, plain anchors to its stations. */
export const Overlay: FC = () => {
  const route = useRoute();
  const readText = useCallback(() => void showView("text"), []);

  useTitle(route);

  return (
    <div className="overlay">
      <nav aria-label="Stations">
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
      <Streaming />
    </div>
  );
};
