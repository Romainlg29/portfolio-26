import { exercise, recording, type Track, tracksAt } from "../sensors";
import { usePower } from "../power";
import { isOn } from "./useCockpit";

type Reading = {
  seconds: number;
  isRadarOn: boolean;
  tracks: readonly Track[];
};

let last: Reading = { seconds: Number.NaN, isRadarOn: false, tracks: [] };

/** Whether the radar sweeps: switched on, with more than the battery's power. */
export const isRadarOn = (): boolean =>
  isOn("radar") && usePower.getState().isMainPowered;

/** What the jet's sensors see now, worked out once for a moment. */
export const readTracks = (): readonly Track[] => {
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
