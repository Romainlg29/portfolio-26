import { type FC, useCallback, useEffect, useRef, useState } from "react";
import { lengthOf } from "../../clips/clipEdit";
import { filmClip } from "../../clips/filmClip";
import { useClipStyle } from "../../clips/useClipStyle";
import { FilmKey } from "../film/FilmKey";
import { keepFocus } from "../keepFocus";
import { ClipPicture } from "./ClipPicture";
import { ClipStrip } from "./ClipStrip";
import type { EditProps } from "./editing";
import { FormatPanel } from "./FormatPanel";
import { LengthPanel } from "./LengthPanel";
import { TextPanel } from "./TextPanel";
import { ViewPanel } from "./ViewPanel";
import { useEditorKeys } from "./useEditorKeys";

const PANELS = [
  { name: "Length", Panel: LengthPanel },
  { name: "View", Panel: ViewPanel },
  { name: "Text", Panel: TextPanel },
  { name: "Format", Panel: FormatPanel },
] as const;

type PanelName = (typeof PANELS)[number]["name"];

const Tab: FC<{
  name: PanelName;
  isOn: boolean;
  onOpen: (name: PanelName) => void;
}> = ({ name, isOn, onOpen }) => {
  const open = useCallback(() => onOpen(name), [name, onOpen]);

  return (
    <button
      type="button"
      role="tab"
      className="film-key"
      aria-selected={isOn}
      onMouseDown={keepFocus}
      onClick={open}
    >
      {name}
    </button>
  );
};

/**
 * Has a clip be edited, over the very picture that it will have: how long it is, from
 * where it is seen, what is written on it, and its shape.
 */
export const ClipEditor: FC<EditProps> = ({ film, clips, edit }) => {
  const [panel, setPanel] = useState<PanelName>("Length");
  const motion = useClipStyle((state) => state.motion);
  const editor = useRef<HTMLElement>(null);
  const close = useCallback(() => clips.close(), [clips]);
  const make = useCallback(() => void filmClip(clips), [clips]);
  const { Panel } = PANELS.find(({ name }) => name === panel)!;

  useEditorKeys(film, clips);
  useEffect(() => editor.current?.focus({ preventScroll: true }), []);

  return (
    <main ref={editor} className="cut" aria-label="Edit the clip" tabIndex={-1}>
      <ClipPicture film={film} clips={clips} edit={edit} />
      <header className="cut-top">
        <div className="film-glass">
          <FilmKey icon="close" title="Close the clip" onPress={close} />
        </div>
        <output aria-label="Length of the video">
          {lengthOf(edit, motion).toFixed(1)} s
        </output>
        <button type="button" className="film-key cut-make" onClick={make}>
          Make video
        </button>
      </header>
      <section className="cut-dock" aria-label="Controls">
        <ClipStrip film={film} clips={clips} edit={edit} />
        <div className="cut-panel" role="tabpanel" aria-label={panel}>
          <Panel film={film} clips={clips} edit={edit} />
        </div>
        <div className="cut-tabs film-glass" role="tablist">
          {PANELS.map(({ name }) => (
            <Tab
              key={name}
              name={name}
              isOn={name === panel}
              onOpen={setPanel}
            />
          ))}
        </div>
      </section>
    </main>
  );
};
