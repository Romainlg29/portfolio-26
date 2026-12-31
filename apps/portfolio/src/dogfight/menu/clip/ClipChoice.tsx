import { type FC, type ReactNode, useCallback } from "react";
import { FilmKey } from "../film/FilmKey";

type ChoiceProps<Value> = {
  value: Value;
  isChosen: boolean;
  title?: string;
  onChoose: (value: Value) => void;
  children: ReactNode;
};

/** Things of one kind to choose from, side by side. */
export const ClipRow: FC<{ name: string; children: ReactNode }> = ({
  name,
  children,
}) => (
  <div className="cut-row" role="group" aria-label={name}>
    {children}
  </div>
);

/** One of them. */
export const ClipChoice = <Value,>({
  value,
  isChosen,
  title,
  onChoose,
  children,
}: ChoiceProps<Value>): ReactNode => {
  const choose = useCallback(() => onChoose(value), [onChoose, value]);

  return (
    <FilmKey
      isChosen={isChosen}
      onPress={choose}
      {...(title === undefined ? {} : { title })}
    >
      {children}
    </FilmKey>
  );
};
