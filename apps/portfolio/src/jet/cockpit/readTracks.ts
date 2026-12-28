import {
  exercise,
  isOnWheels,
  recording,
  type Track,
  tracksAt,
} from "../sensors";
import { usePower } from "../power";
import { isWorking } from "./heldSwitches";
import { flyingSeat } from "./seat";

type Reading = {
  seconds: number;
  isRadarOn: boolean;
  tracks: readonly Track[];
};

let last: Reading = { seconds: Number.NaN, isRadarOn: false, tracks: [] };

/**
 * Whether the radar sweeps: let to, with more than the battery's power. In
 * flight it is as the fight has it.
 */
export const isRadarOn = (): boolean => {
  const mode = flyingSeat()?.readRadar();

  if (mode) return mode === "search" || mode === "track";

  return isWorking("radar") && usePower.getState().isMainPowered;
};

const NOTHING: readonly Track[] = [];

/**
 * What the jet's sensors see now, worked out once for a moment. In its hangar
 * there is no one round it to see, and none is made up.
 */
export const readTracks = (): readonly Track[] => {
  const seat = flyingSeat();

  if (seat) return seat.readTracks();
  if (isOnWheels()) return NOTHING;

  const { seconds } = recording;
  const isSweeping = isRadarOn();

  if (last.seconds !== seconds || last.isRadarOn !== isSweeping) {
    last = {
      seconds,
      isRadarOn: isSweeping,
      tracks: tracksAt(exercise, seconds, isSweeping),
    };
  }

  return last.tracks;
};
