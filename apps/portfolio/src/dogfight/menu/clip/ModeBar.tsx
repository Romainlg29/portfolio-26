import { type CSSProperties, type FC, useCallback, useMemo } from "react";
import { keepFocus } from "../keepFocus";
import { ClipIcon } from "./ClipKey";
import type { ClipShapeName } from "./clipShapes";
import { type EditorMode, setMode, useEditor } from "./useEditor";

type Mode = {
  mode: EditorMode;
  name: string;
  icon: ClipShapeName;
  /** The same, solid */
  lit: ClipShapeName;
};

const MODES: readonly Mode[] = [
  { mode: "video", name: "Video", icon: "video", lit: "videoOn" },
  { mode: "camera", name: "Camera", icon: "camera", lit: "cameraOn" },
  { mode: "speed", name: "Speed", icon: "speed", lit: "speedOn" },
  { mode: "text", name: "Text", icon: "text", lit: "textOn" },
  { mode: "format", name: "Format", icon: "format", lit: "formatOn" },
];

export const nameMode = (wanted: EditorMode): string =>
  MODES.find(({ mode }) => mode === wanted)!.name;

const Tab: FC<Mode & { isChosen: boolean }> = ({
  mode,
  name,
  icon,
  lit,
  isChosen,
}) => {
  const choose = useCallback(() => setMode(mode), [mode]);

  return (
    <button
      type="button"
      role="tab"
      aria-selected={isChosen}
      onMouseDown={keepFocus}
      onClick={choose}
    >
      <ClipIcon name={isChosen ? lit : icon} />
      {name}
    </button>
  );
};

/** All that can be worked on, on one piece of glass. */
export const ModeBar: FC = () => {
  const chosen = useEditor((state) => state.mode);
  const at = MODES.findIndex(({ mode }) => mode === chosen);
  const style = useMemo(() => ({ "--at": at }) as CSSProperties, [at]);

  return (
    <div className="cut-modes" role="tablist" aria-label="Edit" style={style}>
      {MODES.map((one) => (
        <Tab key={one.mode} {...one} isChosen={one.mode === chosen} />
      ))}
    </div>
  );
};
