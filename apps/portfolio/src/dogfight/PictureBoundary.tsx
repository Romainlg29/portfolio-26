import { Component, type ReactNode } from "react";
import { post } from "@/deck/protocol";
import { dropGrant } from "@/headset/granted";
import { liftLoading } from "@/shell/loadingScreen";
import { isEmbedded } from "./embed/useEmbed";
import {
  describeError,
  openAgain,
  recordFailure,
  recordRetry,
  takeFirstReason,
} from "./failure";

type Failure = { hasFailed: boolean; reasons: readonly string[] };

/** A picture that cannot be drawn says so and why, and leads back to the site. */
export class PictureBoundary extends Component<
  { children: ReactNode },
  Failure
> {
  override state: Failure = { hasFailed: false, reasons: [] };

  protected _firstReason: string | null = null;

  static getDerivedStateFromError(): Partial<Failure> {
    return { hasFailed: true };
  }

  override componentDidMount(): void {
    this._firstReason ??= takeFirstReason();
    if (this._firstReason !== null) recordRetry(this._firstReason);
  }

  override componentDidCatch(error: unknown): void {
    console.warn("The dogfight broke.", error);
    void this._giveUp(error);
  }

  override render(): ReactNode {
    const { hasFailed, reasons } = this.state;

    if (!hasFailed) return this.props.children;
    // It is black until the page is there again
    if (reasons.length === 0) return null;

    return (
      <main className="panel glass-sheet">
        <h1>The jet does not start</h1>
        <p>This browser could not draw the dogfight, or lost its files.</p>
        <a className="key glass glass-key" href="/">
          Back to the hangar
        </a>
        <a className="key glass glass-key" href="/account/">
          Your account
        </a>
        {reasons.map((reason) => (
          <p key={reason} className="reason">
            {reason}
          </p>
        ))}
      </main>
    );
  }

  protected async _giveUp(error: unknown): Promise<void> {
    if (await openAgain(error)) return;

    const last = describeError(error);
    const first = this._firstReason ?? takeFirstReason();
    const reasons = first === null || first === last ? [last] : [first, last];

    recordFailure(reasons);
    void dropGrant();
    if (isEmbedded) post(window.parent, { type: "broke" });
    liftLoading();
    this.setState({ reasons });
  }
}
