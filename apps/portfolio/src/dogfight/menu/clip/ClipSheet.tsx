import { type FC, useCallback, useEffect, useRef, useState } from "react";
import type { ClipStudio } from "../../clips/ClipStudio";
import { useClip } from "../../clips/useClip";
import { ClipKey } from "./ClipKey";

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
      <header>
        <div className="cut-glass">
          <ClipKey
            kind="bare"
            icon="close"
            title="Close the clip"
            onPress={close}
          />
        </div>
        <div className="cut-glass">
          <ClipKey kind="bare" onPress={edit}>
            Edit
          </ClipKey>
        </div>
      </header>
      {address !== null && (
        // What is heard in it are engines, and nobody speaks
        <video src={address} autoPlay loop muted playsInline controls />
      )}
      <footer>
        <a
          className="cut-key"
          data-kind={isShared ? "large" : "main"}
          href={address ?? undefined}
          download={file.name}
        >
          Save
        </a>
        {isShared && (
          <ClipKey kind="main" onPress={share}>
            Share
          </ClipKey>
        )}
      </footer>
    </>
  );
};

const Filming: FC<SheetProps> = ({ clips }) => {
  const share = useClip((state) => state.share);
  const cancel = useCallback(() => clips.reopen(), [clips]);

  return (
    <footer>
      <div className="cut-glass clip-progress">
        <span>
          Exporting <b>{Math.round(share * 100)}%</b>
        </span>
        <progress aria-label="Exporting the clip" value={share} />
        <ClipKey kind="bare" icon="close" title="Cancel" onPress={cancel} />
      </div>
    </footer>
  );
};

const Failed: FC<SheetProps> = ({ clips }) => {
  const close = useCallback(() => clips.reopen(), [clips]);

  return (
    <footer>
      <p role="alert">No clip could be made here.</p>
      <ClipKey kind="large" onPress={close}>
        Back
      </ClipKey>
    </footer>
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
