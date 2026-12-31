import { type FC, useCallback, useEffect, useRef } from "react";
import { useClip } from "../../clips/useClip";
import { CameraTray } from "./CameraTray";
import { ClipKey } from "./ClipKey";
import { ClipPicture } from "./ClipPicture";
import { ClipTimeline } from "./ClipTimeline";
import type { EditProps } from "./editing";
import { FormatTray } from "./FormatTray";
import { ModeBar, nameMode } from "./ModeBar";
import { SpeedTray } from "./SpeedTray";
import { TextsTray } from "./TextsTray";
import { type EditorMode, resetEditor, useEditor } from "./useEditor";
import { useEditorKeys } from "./useEditorKeys";
import { useVisibleRoom } from "./useVisibleRoom";
import { VideoTray } from "./VideoTray";
import { WordsTray } from "./WordsTray";

/** What is written on it: the words that are held, or else what can be added. */
const TextTray: FC<EditProps> = (props) => {
  const textId = useEditor((state) => state.textId);
  const text = props.edit.texts.find(({ id }) => id === textId);

  return text ? (
    <WordsTray clips={props.clips} text={text} />
  ) : (
    <TextsTray {...props} />
  );
};

const TRAYS: Readonly<Record<EditorMode, FC<EditProps>>> = {
  video: VideoTray,
  camera: CameraTray,
  speed: SpeedTray,
  text: TextTray,
  format: FormatTray,
};

/** The way out, what can be taken back, and the way on. */
const TopBar: FC<Pick<EditProps, "clips">> = ({ clips }) => {
  const mode = useEditor((state) => state.mode);
  const canUndo = useClip((state) => state.past.length > 0);
  const canRedo = useClip((state) => state.future.length > 0);
  const close = useCallback(() => clips.close(), [clips]);
  const undo = useCallback(() => clips.undo(), [clips]);
  const redo = useCallback(() => clips.redo(), [clips]);
  const make = useCallback(() => void clips.film(), [clips]);

  return (
    <header className="cut-top">
      <div>
        <div className="cut-glass">
          <ClipKey
            kind="bare"
            icon="close"
            title="Close the clip"
            onPress={close}
          />
        </div>
        <div className="cut-glass">
          <ClipKey
            kind="bare"
            icon="undo"
            title="Undo"
            isDisabled={!canUndo}
            onPress={undo}
          />
          <ClipKey
            kind="bare"
            icon="redo"
            title="Redo"
            isDisabled={!canRedo}
            onPress={redo}
          />
        </div>
      </div>
      <h1>{nameMode(mode)}</h1>
      <ClipKey kind="main" onPress={make}>
        Export
      </ClipKey>
    </header>
  );
};

/**
 * Has a clip be edited as a phone's own apps edit videos: its picture on black, under it
 * a timeline that moves under the playhead, and the controls of one thing at a time.
 */
export const ClipEditor: FC<EditProps> = (props) => {
  const { film, clips } = props;
  const mode = useEditor((state) => state.mode);
  const isWriting = useEditor((state) => state.isWriting);
  const editor = useRef<HTMLElement>(null);
  const Tray = TRAYS[mode];

  useEditorKeys(film, clips);
  useVisibleRoom(editor, isWriting);
  useEffect(() => {
    editor.current?.focus({ preventScroll: true });

    return resetEditor;
  }, []);

  return (
    <main
      ref={editor}
      className="cut"
      data-writing={isWriting || undefined}
      aria-label="Edit the clip"
      tabIndex={-1}
    >
      <ClipPicture {...props} />
      <TopBar clips={clips} />
      <section className="cut-dock" aria-label="Controls">
        <ClipTimeline {...props} />
        <div key={mode} className="cut-tray" data-mode={mode}>
          <Tray {...props} />
        </div>
      </section>
      <ModeBar />
    </main>
  );
};
