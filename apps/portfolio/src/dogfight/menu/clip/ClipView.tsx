import type { FC } from "react";
import type { ClipStudio } from "../../clips/ClipStudio";
import { useClip } from "../../clips/useClip";
import type { FlightReplay } from "../../replay/FlightReplay";
import { ClipEditor } from "./ClipEditor";
import { ClipSheet } from "./ClipSheet";

type ViewProps = { film: FlightReplay; clips: ClipStudio };

/** A clip of a replay: first it is edited, then it is made. */
export const ClipView: FC<ViewProps> = ({ film, clips }) => {
  const stage = useClip((state) => state.stage);
  const edit = useClip((state) => state.edit);

  if (stage === "editing" && edit) {
    return <ClipEditor film={film} clips={clips} edit={edit} />;
  }

  return <ClipSheet clips={clips} />;
};
