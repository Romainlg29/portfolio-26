import { Object3D, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { turnCard } from "../src/jet/cockpit/useCompass";

/** Where on the card, as it hangs in the jet, a heading is written. */
const onCard = (headingDegrees: number): Vector3 => {
  const angle = (headingDegrees * Math.PI) / 180;

  return new Vector3(Math.sin(angle), 0, Math.cos(angle));
};

/** The card under its hinge, whose X points down and whose Z looks aft. */
const hangCard = (): Object3D => {
  const hinge = new Object3D();
  const card = new Object3D();

  hinge.rotation.z = -Math.PI / 2;
  hinge.add(card);

  return card;
};

describe("the compass on the dash", () => {
  it.each([0, 45, 90, 270])(
    "has %s under its line on that heading",
    (heading) => {
      const card = hangCard();
      const written = card.worldToLocal(onCard(heading));

      turnCard(card, heading);
      card.updateWorldMatrix(true, false);

      const { x, z } = card.localToWorld(written);

      expect(x).toBeCloseTo(0);
      expect(z).toBeCloseTo(1);
    },
  );
});
