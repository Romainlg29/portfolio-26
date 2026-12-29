import { Group, type Mesh, type Raycaster } from "three";
import {
  type Arrangement,
  LOOSE_PAGES,
  type LoosePage as PageName,
  MOST_LOOSE_PAGES,
} from "@/deck/arrangement";
import type { Item, Met, Panel } from "@/headset/panel";
import type { Blueprint } from "@/jet/blueprint";
import { loadBlueprint } from "@/jet/useBlueprint";
import { isFlying } from "../../combat/useDogfight";
import { type Head, hang } from "./hang";
import { LoosePage } from "./LoosePage";

/**
 * The pages that the pilot has taken out of the wide screen. Each is drawn at a
 * pace of its own, and no two of them in one frame.
 */
export class LoosePages extends Group implements Panel {
  protected readonly _pages = new Map<PageName, LoosePage>();
  protected _blueprint: Blueprint | null = null;
  protected _isDisposed = false;

  /** What a ray can meet of a page, or null while it is on the screen alone. */
  partOf(page: PageName): Mesh | null {
    return this._pages.get(page) ?? null;
  }

  /** Hangs each in its place. @hot */
  follow({ pages }: Arrangement, head: Head | null): void {
    let count = 0;

    for (const name of LOOSE_PAGES) {
      const place = pages[name];

      if (!place || count === MOST_LOOSE_PAGES) {
        this._putAway(name);
        continue;
      }

      count += 1;

      const page = this._pages.get(name) ?? this._takeOut(name);

      hang(page, place.hung, place.size, head);
      page.glow();
    }
  }

  /** Draws the one that has waited longest, if any is due. @hot */
  draw(milliseconds: number): void {
    let latest: LoosePage | null = null;
    let lateness = 0;

    for (const page of this._pages.values()) {
      const late = page.lateness(milliseconds);

      if (late <= lateness) continue;

      latest = page;
      lateness = late;
    }
    latest?.draw(milliseconds, this._blueprint);
  }

  /** In the air a hand presses what is on them. */
  meet(raycaster: Raycaster): Met | null {
    let first: Met | null = null;

    if (!this.visible || !isFlying()) return null;

    for (const page of this._pages.values()) {
      const met = page.meet(raycaster);

      if (met && (!first || met.distance < first.distance)) first = met;
    }

    return first;
  }

  light(items: readonly (Item | null)[]): void {
    for (const page of this._pages.values()) page.light(items);
  }

  override dispose(): void {
    this._isDisposed = true;
    for (const name of LOOSE_PAGES) this._putAway(name);
  }

  protected _takeOut(name: PageName): LoosePage {
    const page = new LoosePage(name);

    this._pages.set(name, page);
    this.add(page);
    if (!this._blueprint) {
      void loadBlueprint().then((plan) => {
        if (!this._isDisposed) this._blueprint = plan;
      });
    }

    return page;
  }

  protected _putAway(name: PageName): void {
    const page = this._pages.get(name);

    if (!page) return;

    this._pages.delete(name);
    page.removeFromParent();
    page.dispose();
  }
}
