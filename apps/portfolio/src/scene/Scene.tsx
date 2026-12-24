import { type FC, Suspense } from "react";
import { StationCamera } from "@/camera";
import {
  AboutConsole,
  ArticlesConsole,
  ContactConsole,
  GitHubConsole,
  Monitor,
  ProjectsConsole,
  useScreenOf,
} from "@/consoles";
import { Desk } from "@/desk";
import { Hangar } from "@/hangar";
import { AircraftConsole, Jet } from "@/jet";
import { ReadyMark } from "./ReadyMark";

/** Everything there is: a hangar, a jet, and a desk with two monitors. */
export const Scene: FC<{ onReady: () => void }> = ({ onReady }) => (
  <>
    <StationCamera screenOf={useScreenOf()} />
    <Suspense fallback={null}>
      <Hangar>
        <Jet />
        <Desk>
          <Monitor side="left">
            <ProjectsConsole />
            <AboutConsole />
          </Monitor>
          <Monitor side="right">
            <AircraftConsole />
            <GitHubConsole />
            <ArticlesConsole />
            <ContactConsole />
          </Monitor>
        </Desk>
        <ReadyMark onReady={onReady} />
      </Hangar>
    </Suspense>
  </>
);
