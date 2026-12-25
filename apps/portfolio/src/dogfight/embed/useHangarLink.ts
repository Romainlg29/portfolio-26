import { useEffect } from "react";
import { readWish } from "@/deck/protocol";
import type { Dogfight } from "../combat/Dogfight";
import { askWhenAble, giveUpHeld } from "./askWhenAble";
import { connectHangar } from "./connectHangar";
import { isEmbedded, useEmbed } from "./useEmbed";

/** The address is read once: a page that opens again does not ask again. */
const takeWish = () => {
  const address = new URL(location.href);
  const wish = readWish(address.searchParams.get("wish"));

  if (wish) {
    address.searchParams.delete("wish");
    history.replaceState(null, "", address);
  }

  return wish;
};

/** White as the day out of the hangar's doors, then the picture. */
const useArrival = (isReady: boolean): void => {
  const view = useEmbed((state) => state.view);

  useEffect(() => {
    if (!isEmbedded) return;

    const { dataset } = document.documentElement;

    dataset.deck = view;
    if (view === "flight") dataset.arriving = isReady ? "seen" : "";
    else delete dataset.arriving;
  }, [view, isReady]);
};

/** What this page has to do with the hangar it was asked from. */
export const useHangarLink = (dogfight: Dogfight, isReady: boolean): void => {
  useEffect(() => {
    useEmbed.setState({ isReady });
  }, [isReady]);

  useArrival(isReady);

  useEffect(() => {
    if (isEmbedded) return connectHangar(dogfight);

    const wish = takeWish();

    if (wish) askWhenAble(dogfight, wish);

    return giveUpHeld;
  }, [dogfight]);
};
