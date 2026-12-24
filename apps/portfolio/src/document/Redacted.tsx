/* oxlint-disable jsx-a11y/no-noninteractive-tabindex -- the bars lift for the keyboard and a tap as for a pointer */
import type { FC } from "react";
import { redact } from "./redactions";

/** A text with bars over some of its words, which are still there to be read aloud. */
export const Redacted: FC<{ children: string }> = ({ children }) =>
  redact(children).map(({ text, isRedacted }) =>
    isRedacted ? (
      <span key={text} className="bar" tabIndex={0}>
        {text}
      </span>
    ) : (
      text
    ),
  );
