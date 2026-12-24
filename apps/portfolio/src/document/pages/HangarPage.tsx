import type { FC } from "react";
import { findProject } from "@/content";
import type { Route } from "@/router/routes";
import { Subject } from "../Marks";
import { Redacted } from "../Redacted";

/** The page of a place in the hangar, which is there to be seen in 3D. */
export const HangarPage: FC<{ route: Route }> = ({ route }) => {
  const [summary] = findProject("portfolio")?.paragraphs ?? [];

  return (
    <div className="prose">
      <header>
        <Subject>{route.title}</Subject>
        <p className="lead">This sheet is a place in the hangar, in 3D.</p>
      </header>
      {summary !== undefined && (
        <p>
          <Redacted>{summary}</Redacted>
        </p>
      )}
      <p>
        <a href={`${route.path}?view=hangar`} data-view="hangar">
          Go there in 3D
        </a>
        , or read <a href="/projects/portfolio">how it is made</a>.
      </p>
    </div>
  );
};
