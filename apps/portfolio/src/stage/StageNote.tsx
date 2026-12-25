import { type FC, useEffect } from "react";
import "./stage.css";
import { clearNote, useAct } from "./useAct";

const READ_MILLISECONDS = 6000;

/** What is left to say when an act is over, for a while. */
export const StageNote: FC = () => {
  const note = useAct((state) => state.note);

  useEffect(() => {
    if (note === null) return;

    const timer = setTimeout(clearNote, READ_MILLISECONDS);

    return () => clearTimeout(timer);
  }, [note]);

  return (
    <p className="stage-note" role="status" hidden={note === null}>
      {note}
    </p>
  );
};
