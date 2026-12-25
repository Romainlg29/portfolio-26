import { Component, type ReactNode } from "react";
import { leaveBrokenHangar } from "./view";

/** A hangar that breaks gives way to the text, which cannot. */
export class HangarBoundary extends Component<{ children: ReactNode }> {
  override state = { hasFailed: false };

  static getDerivedStateFromError(): { hasFailed: boolean } {
    return { hasFailed: true };
  }

  override componentDidCatch(error: unknown): void {
    void leaveBrokenHangar(error);
  }

  override render(): ReactNode {
    return this.state.hasFailed ? null : this.props.children;
  }
}
