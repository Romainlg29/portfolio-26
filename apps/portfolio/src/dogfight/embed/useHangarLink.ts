import { useEffect } from "react";
import { readWish, WORN } from "@/deck/protocol";
import type { Dogfight } from "../combat/Dogfight";
import { askWhenAble, giveUpHeld } from "./askWhenAble";
import { askOnceWorn } from "./askOnceWorn";
import { connectHangar } from "./connectHangar";
import { isEmbedded, useEmbed } from "./useEmbed";

/** The address is read once: a page that opens again does not ask again. */
const takeWish = () => {
  const address = new URL(location.href);
  const { searchParams: asked } = address;
  const wish = readWish(asked.get("wish"));
  const isWorn = asked.has(WORN);

  if (wish || isWorn) {
    asked.delete("wish");
    asked.delete(WORN);
    history.replaceState(null, "", address);
  }

  return { wish, isWorn };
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

    const { wish, isWorn } = takeWish();

    if (wish && isWorn) return askOnceWorn(dogfight, wish);
    if (wish) askWhenAble(dogfight, wish);

    return giveUpHeld;
  }, [dogfight]);
};
