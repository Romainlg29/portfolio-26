import { type FC, Suspense } from "react";
import { BeaconTracker, OutlineTracker } from "@/access";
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
import { DeckLights } from "@/deck/DeckLights";
import { DeckRests } from "@/deck/DeckRests";
import { Desk } from "@/desk";
import { Hangar } from "@/hangar";
import { Headset } from "@/headset/Headset";
import { AircraftConsole, EngineCamera, Jet } from "@/jet";
import { Ears } from "@/sound/Ears";
import { FirstPicture, type OnReady } from "./FirstPicture";
import { KeepsSharp } from "./KeepsSharp";
import { MirrorFeed } from "./MirrorFeed";
import { VisitStats } from "./VisitStats";
import { WarmUp } from "./WarmUp";

/** Everything there is: a hangar, a jet, and a desk with two monitors. */
export const Scene: FC<{ onReady: OnReady }> = ({ onReady }) => (
  <>
    <StationCamera screenOf={useScreenOf()} />
    <DeckRests />
    <DeckLights />
    <MirrorFeed />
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
          <EngineCamera />
        </Desk>
        <OutlineTracker />
        <BeaconTracker />
        <Ears />
        <FirstPicture onReady={onReady} />
        <VisitStats />
        <KeepsSharp />
        <WarmUp />
        <Headset />
      </Hangar>
    </Suspense>
  </>
);
