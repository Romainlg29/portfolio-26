import { type FC, useCallback } from "react";
import type { ShapeName } from "@/shell/shapes";
import { canRepeat, canSplit } from "../../clips/clipEdit";
import { useClip } from "../../clips/useClip";
import { useFlightReplay } from "../../replay/useFlightReplay";
import { FilmIcon } from "../film/FilmIcon";
import { keepFocus } from "../keepFocus";
import {
  type EditProps,
  pause,
  removeSelected,
  repeatPart,
  splitHere,
} from "./editing";
import { openPanel, type PanelName, select, useEditor } from "./useEditor";

type ToolProps = {
  icon: ShapeName;
  name: string;
  title: string;
  isDisabled?: boolean;
  onPress: () => void;
};

const Tool: FC<ToolProps> = ({ icon, name, title, isDisabled, onPress }) => (
  <button
    type="button"
    className="cut-tool"
    title={title}
    disabled={isDisabled}
    onMouseDown={keepFocus}
    onClick={onPress}
  >
    <FilmIcon name={icon} />
    <span>{name}</span>
  </button>
);

const PanelTool: FC<
  Pick<ToolProps, "icon" | "name" | "title"> & { panel: PanelName }
> = ({ panel, ...tool }) => {
  const open = useCallback(() => {
    // What a part is changed to is best seen on that part alone
    if (panel === "camera" || panel === "speed") {
      pause();
      select({ type: "part" });
    }
    openPanel(panel);
  }, [panel]);

  return <Tool {...tool} onPress={open} />;
};

/** What can be done with the words that are selected. */
const TextTools: FC<Pick<EditProps, "clips">> = ({ clips }) => {
  const remove = useCallback(() => removeSelected(clips), [clips]);
  const letGo = useCallback(() => select(null), []);

  return (
    <>
      <Tool icon="frameBack" name="Back" title="All tools" onPress={letGo} />
      <PanelTool
        icon="letters"
        name="Edit"
        title="What it says, and how"
        panel="words"
      />
      <Tool
        icon="remove"
        name="Delete"
        title="Delete this text (Backspace)"
        onPress={remove}
      />
    </>
  );
};

/** What can be done with the clip, and with the part that is under the playhead. */
const PartTools: FC<EditProps> = ({ film, clips, edit }) => {
  const place = useClip((state) => state.place);
  const seconds = useFlightReplay((state) => state.seconds);
  const split = useCallback(() => splitHere(clips, film), [clips, film]);
  const repeat = useCallback(() => repeatPart(clips), [clips]);
  const remove = useCallback(() => removeSelected(clips), [clips]);

  return (
    <>
      <Tool
        icon="split"
        name="Split"
        title="Cut here (S)"
        isDisabled={!canSplit(edit, { place, seconds })}
        onPress={split}
      />
      <PanelTool
        icon="film"
        name="Camera"
        title="Where this part is filmed from"
        panel="camera"
      />
      <PanelTool
        icon="speed"
        name="Speed"
        title="How fast this part goes by"
        panel="speed"
      />
      <PanelTool icon="text" name="Text" title="Write on it" panel="texts" />
      <Tool
        icon="again"
        name="Replay"
        title="Show this part once more, from another camera"
        isDisabled={!canRepeat(edit, place)}
        onPress={repeat}
      />
      <Tool
        icon="remove"
        name="Delete"
        title="Delete this part (Backspace)"
        isDisabled={edit.parts.length < 2}
        onPress={remove}
      />
      <PanelTool
        icon="length"
        name="Length"
        title="How long it is"
        panel="length"
      />
      <PanelTool
        icon="format"
        name="Format"
        title="Shape, quality and sound"
        panel="format"
      />
    </>
  );
};

/** The tools of the editor, for what is selected. */
export const ClipTools: FC<EditProps> = (props) => {
  const isText = useEditor(({ selected }) => selected?.type === "text");

  return (
    <div className="cut-tools" role="toolbar" aria-label="Tools">
      {isText ? <TextTools clips={props.clips} /> : <PartTools {...props} />}
    </div>
  );
};
