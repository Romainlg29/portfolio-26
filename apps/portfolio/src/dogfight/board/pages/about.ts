import { ABOUT_BVR } from "../../menu/lobbyWords";
import { partOf, type ReadPage } from "../liveBoard";

/**
 * How it is played, where it is, and the notices that the heights and pictures
 * come with, which have to be there.
 */
const PARAGRAPHS = [
  `One jet against another, five minutes at most, or ten in BVR. Yours carries what you hung on it in the hangar. ${ABOUT_BVR}`,
  "In the playground nobody shoots back, there is no clock, and missiles, rounds and flares come back.",
  "Click the picture, then move the mouse to look round. Escape gives it back, and opens this menu in a fight. On a controller it is the right stick, and on a phone a drag.",
  "On a phone, hold it sideways: the stick is on the left, the throttle on the edge at the right. Tap a screen to lean in to it, and hold a finger on a switch to read its name.",
  "You fly over the Gulf of Porto, in Corsica, and all of the island is there to fly over. The mountains hide you from radar and missiles, and stop both.",
  "Heights produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.",
  "The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30.",
  "Photographs of the ground: IGN, BD ORTHO, flown on 10 and 17 July 2024, under the Licence Ouverte 2.0. They were resampled and relit.",
] as const;

export const readAbout: ReadPage = ({ isCompact }) => {
  const { shown, pager } = partOf(PARAGRAPHS, isCompact ? 1 : 2);

  return {
    title: "About the dogfight",
    lines: shown,
    groups: [{ columns: isCompact ? 2 : 6, keys: pager }],
  };
};
