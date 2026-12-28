import { partOf, type ReadPage } from "../liveBoard";
import { openPage } from "../useBoard";

/** What the heights and pictures of the ground come with, and has to be there. */
const NOTICES = [
  "Heights produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.",
  "The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30.",
  "Photographs of the ground: IGN, BD ORTHO, flown on 10 and 17 July 2024, under the Licence Ouverte 2.0. They were resampled and relit.",
  "Buildings: IGN, BD TOPO, as of December 2026, under the Licence Ouverte 2.0. They were made into plain shapes.",
] as const;

export const readCredits: ReadPage = ({ isCompact }) => {
  const { shown, pager } = partOf(NOTICES, isCompact ? 1 : NOTICES.length);

  return {
    title: "Map credits",
    back: { id: "back", name: "Back", press: () => openPage("setup") },
    lines: shown,
    groups: [{ columns: 2, keys: pager }],
  };
};
