import { type FC, useCallback, useEffect, useRef } from "react";
import { FilmKey } from "../film/FilmKey";
import { CameraPanel } from "./CameraPanel";
import { ClipPicture } from "./ClipPicture";
import { ClipTimeline } from "./ClipTimeline";
import { ClipTools } from "./ClipTools";
import { ClipTransport } from "./ClipTransport";
import type { EditProps } from "./editing";
import { FormatPanel } from "./FormatPanel";
import { LengthPanel } from "./LengthPanel";
import { SpeedPanel } from "./SpeedPanel";
import { TextsPanel } from "./TextsPanel";
import { openPanel, type PanelName, resetEditor, useEditor } from "./useEditor";
import { useEditorKeys } from "./useEditorKeys";
import { WordsPanel } from "./WordsPanel";

const PANELS: Readonly<
  Record<PanelName, { name: string; Panel: FC<EditProps> }>
> = {
  camera: { name: "Camera", Panel: CameraPanel },
  speed: { name: "Speed", Panel: SpeedPanel },
  length: { name: "Length", Panel: LengthPanel },
  texts: { name: "Text", Panel: TextsPanel },
  words: { name: "Edit text", Panel: WordsPanel },
  format: { name: "Format", Panel: FormatPanel },
};

const closePanel = (): void => openPanel(null);

/** What is chosen from, over the timeline: the picture stays as large as it is. */
const OpenPanel: FC<EditProps & { panel: PanelName }> = ({
  panel,
  ...props
}) => {
  const { name, Panel } = PANELS[panel];
  const { preview } = props.clips;
  const isOfPart = panel === "camera" || panel === "speed";

  useEffect(() => {
    preview.isLooping = isOfPart;

    return () => {
      preview.isLooping = false;
    };
  }, [preview, isOfPart]);

  return (
    <section key={panel} className="cut-panel" aria-label={name}>
      <header>
        <h2>{name}</h2>
        <FilmKey icon="chosen" title="Done" onPress={closePanel} />
      </header>
      <Panel {...props} />
    </section>
  );
};

/**
 * Has a clip be edited as phones edit videos: its picture, under it a timeline that
 * moves under the playhead, and the tools for what is selected.
 */
export const ClipEditor: FC<EditProps> = (props) => {
  const { film, clips } = props;
  const panel = useEditor((state) => state.panel);
  const editor = useRef<HTMLElement>(null);
  const close = useCallback(() => clips.close(), [clips]);
  const make = useCallback(() => void clips.film(), [clips]);

  useEditorKeys(film, clips);
  useEffect(() => {
    editor.current?.focus({ preventScroll: true });

    return resetEditor;
  }, []);

  return (
    <main ref={editor} className="cut" aria-label="Edit the clip" tabIndex={-1}>
      <ClipPicture {...props} />
      <header className="cut-top">
        <div className="film-glass">
          <FilmKey icon="close" title="Close the clip" onPress={close} />
        </div>
        <button type="button" className="film-key cut-make" onClick={make}>
          Export
        </button>
      </header>
      <section className="cut-dock" aria-label="Controls">
        <ClipTransport {...props} />
        <div className="cut-desk">
          <ClipTimeline {...props} />
          <ClipTools {...props} />
          {panel && <OpenPanel {...props} panel={panel} />}
        </div>
      </section>
    </main>
  );
};
