import { rereadLook, useLook } from "@/deck/useLook";
import { rereadSetup, useScreenSetup } from "@/jet/cockpit/screenSetup";
import { rereadLoadout, useLoadout } from "@/jet/hardpoints/useLoadout";
import { rereadControls, useControls } from "../input/useControls";
import type { Part } from "../net/settingsServer";
import { rereadAids, useAids } from "../school/useAids";

/** A part of the settings as this browser has it. */
export type KeptPart = {
  part: Part;
  /** Where the browser keeps it, as JSON */
  storageKey: string;
  /** Takes over what is kept, once somebody else has written it */
  reread: () => void;
  /** Returns what stops it */
  subscribe: (listen: () => void) => () => void;
};

export const KEPT_PARTS: readonly KeptPart[] = [
  {
    part: "controls",
    storageKey: "dogfight-controls",
    reread: rereadControls,
    subscribe: useControls.subscribe,
  },
  {
    part: "loadout",
    storageKey: "jet-loadout",
    reread: rereadLoadout,
    subscribe: useLoadout.subscribe,
  },
  {
    part: "screens",
    storageKey: "jet-screens",
    reread: rereadSetup,
    subscribe: useScreenSetup.subscribe,
  },
  {
    part: "aids",
    storageKey: "dogfight-aids",
    reread: rereadAids,
    subscribe: useAids.subscribe,
  },
  {
    part: "look",
    storageKey: "dogfight-look",
    reread: rereadLook,
    subscribe: useLook.subscribe,
  },
];
