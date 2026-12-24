import type { FC } from "react";

export const Switch: FC<{
  label: string;
  isOn: boolean;
  onToggle: () => void;
}> = ({ label, isOn, onToggle }) => (
  <label className="switch">
    <span>{label}</span>
    <input
      type="checkbox"
      role="switch"
      aria-checked={isOn}
      checked={isOn}
      onChange={onToggle}
    />
  </label>
);
