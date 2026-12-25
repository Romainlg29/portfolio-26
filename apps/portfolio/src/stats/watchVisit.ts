import { onJetButton } from "@/desk/buttonPresses";
import { currentRoute, type Route, subscribeToRoute } from "@/router";
import { useSound } from "@/sound/useSound";
import { record } from "./record";

const nameOf = ({ station, page }: Route): string => page ?? station;

/** Where one goes, for how long, and all of the visit in one line at its end. */
export const watchVisit = (): (() => void) => {
  const places = new Set([nameOf(currentRoute())]);
  let place = nameOf(currentRoute());
  let since = performance.now();
  let isOver = false;

  const tellPlace = (): void => {
    const seconds = Math.round((performance.now() - since) / 1000);

    since = performance.now();
    // Gone through on the way to another
    if (seconds > 0) record("time-spent", { place, seconds });
  };

  const onRoute = (): void => {
    const next = nameOf(currentRoute());

    if (next === place) return;

    tellPlace();
    place = next;
    places.add(next);
  };

  const onLeave = (): void => {
    if (isOver) return;

    isOver = true;
    tellPlace();
    record("visit-summary", {
      minutes: Math.round(performance.now() / 6000) / 10,
      places: places.size,
      last_place: place,
      sound: useSound.getState().isOn ? "on" : "off",
    });
  };

  const stops = [
    subscribeToRoute(onRoute),
    useSound.subscribe(({ isOn }) =>
      record("sound", { state: isOn ? "on" : "off" }),
    ),
    onJetButton(() => record("red-button")),
  ];

  addEventListener("pagehide", onLeave);

  return () => {
    for (const stop of stops) stop();
    removeEventListener("pagehide", onLeave);
  };
};
