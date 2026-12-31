import { Button } from "glisse";
import { type FC, useCallback, useEffect, useRef, useState } from "react";
import type { ClipStudio } from "../../clips/ClipStudio";
import { useClip } from "../../clips/useClip";
import { FilmIcon } from "../film/FilmIcon";

type SheetProps = { clips: ClipStudio };

const canShare = (file: File): boolean =>
  navigator.canShare?.({ files: [file] }) ?? false;

/** An address for a file, for as long as it is shown. */
const useAddress = (file: File): string | null => {
  const [address, setAddress] = useState<string | null>(null);

  useEffect(() => {
    const made = URL.createObjectURL(file);

    setAddress(made);

    return () => URL.revokeObjectURL(made);
  }, [file]);

  return address;
};

const Made: FC<SheetProps & { file: File }> = ({ clips, file }) => {
  const address = useAddress(file);
  const isShared = canShare(file);
  const share = useCallback(() => {
    navigator.share({ files: [file] }).catch(() => {
      // The visitor thought better of it
    });
  }, [file]);
  const close = useCallback(() => clips.close(), [clips]);
  const edit = useCallback(() => clips.reopen(), [clips]);

  return (
    <>
      <Button
        className="key clip-close"
        data-icon="only"
        aria-label="Close the clip"
        title="Close the clip"
        onClick={close}
      >
        <FilmIcon name="close" />
      </Button>
      {address !== null && (
        // What is heard in it are engines, and nobody speaks
        <video src={address} autoPlay loop muted playsInline controls />
      )}
      <div className="clip-keys">
        {isShared && (
          <Button className="key main" onClick={share}>
            Share
          </Button>
        )}
        <a
          className={
            isShared ? "key glass glass-key" : "key glass glass-key main"
          }
          href={address ?? undefined}
          download={file.name}
        >
          Save
        </a>
        <Button className="key" onClick={edit}>
          Edit
        </Button>
      </div>
    </>
  );
};

const Filming: FC<SheetProps> = ({ clips }) => {
  const share = useClip((state) => state.share);
  const cancel = useCallback(() => clips.reopen(), [clips]);

  return (
    <div className="clip-keys">
      <progress aria-label="Filming the clip" value={share} />
      <Button className="key" onClick={cancel}>
        Cancel
      </Button>
    </div>
  );
};

const Failed: FC<SheetProps> = ({ clips }) => {
  const close = useCallback(() => clips.reopen(), [clips]);

  return (
    <div className="clip-keys">
      <p role="alert">No clip could be made here.</p>
      <Button className="key" onClick={close}>
        Back
      </Button>
    </div>
  );
};

/** A clip once it is edited: how far it is, then the video and where it can go. */
export const ClipSheet: FC<SheetProps> = ({ clips }) => {
  const stage = useClip((state) => state.stage);
  const file = useClip((state) => state.file);
  const sheet = useRef<HTMLElement>(null);

  useEffect(() => {
    const listening = new AbortController();

    addEventListener(
      "keydown",
      (event) => {
        if (event.key !== "Escape") return;

        event.preventDefault();
        clips.reopen();
      },
      { signal: listening.signal },
    );

    return () => listening.abort();
  }, [clips]);
  useEffect(() => sheet.current?.focus({ preventScroll: true }), []);

  return (
    <main
      ref={sheet}
      className="clip"
      data-stage={stage}
      aria-label="Clip"
      tabIndex={-1}
    >
      {stage === "filming" && <Filming clips={clips} />}
      {stage === "ready" && file && <Made clips={clips} file={file} />}
      {stage === "failed" && <Failed clips={clips} />}
    </main>
  );
};
