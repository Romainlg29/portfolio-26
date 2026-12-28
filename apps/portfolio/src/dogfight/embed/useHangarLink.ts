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

/** Tells the styles what the hangar shows of this page. */
const useViewMark = (): void => {
  const view = useEmbed((state) => state.view);

  useEffect(() => {
    if (isEmbedded) document.documentElement.dataset.deck = view;
  }, [view]);
};

/** What this page has to do with the hangar it was asked from. */
export const useHangarLink = (dogfight: Dogfight, isReady: boolean): void => {
  useEffect(() => {
    useEmbed.setState({ isReady });
  }, [isReady]);

  useViewMark();

  useEffect(() => {
    if (isEmbedded) return connectHangar(dogfight);

    const wish = takeWish();

    if (wish) askWhenAble(dogfight, wish);

    return giveUpHeld;
  }, [dogfight]);
};
