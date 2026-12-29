import { type FC, useEffect, useRef } from "react";
import { addStrip, needsMirror } from "./mirrors";
import "./mirror.css";

const Strip: FC<{ place: "top" | "bottom" }> = ({ place }) => {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => addStrip(ref.current!), []);

  return (
    <canvas
      ref={ref}
      className="mirror-strip"
      data-place={place}
      data-glisse-backdrop=""
      aria-hidden
    />
  );
};

/**
 * What of the picture is behind the glass along the top and the bottom, for it to be bent
 * where the browser does not do it. They are never seen themselves.
 */
export const MirrorStrips: FC = () =>
  needsMirror(navigator.userAgent) && (
    <>
      <Strip place="top" />
      <Strip place="bottom" />
    </>
  );
