import { useEffect } from "react";
import { LOBBY_TABS } from "@/deck/fightSteps";
import { OPEN, readWish, WORN } from "@/deck/protocol";
import type { Dogfight } from "../combat/Dogfight";
import { openPage } from "../board/useBoard";
import { askWhenAble, giveUpHeld } from "./askWhenAble";
import { askOnceWorn } from "./askOnceWorn";
import { connectHangar } from "./connectHangar";
import { isEmbedded, useEmbed } from "./useEmbed";

/** The address is read once: a page that opens again does not ask again. */
const takeAsked = () => {
  const address = new URL(location.href);
  const { searchParams: asked } = address;
  const wish = readWish(asked.get("wish"));
  const isWorn = asked.has(WORN);
  // Only a page of the menu: a link is not to press any other key
  const open = LOBBY_TABS.find(({ page }) => page === asked.get(OPEN))?.page;

  if (wish || isWorn || asked.has(OPEN)) {
    asked.delete(OPEN);
    asked.delete("wish");
    asked.delete(WORN);
    history.replaceState(null, "", address);
  }

  return { wish, isWorn, open };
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

    const { wish, isWorn, open } = takeAsked();

    if (open !== undefined) openPage(open);
    if (wish && isWorn) return askOnceWorn(dogfight, wish);
    if (wish) askWhenAble(dogfight, wish);

    return giveUpHeld;
  }, [dogfight]);
};
