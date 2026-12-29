import type { BoardKey, PictureName } from "./board";
import { backTo, stepKey, type StepPage } from "./stepKeys";
import {
  describeEarning,
  hasEarned,
  type Paint,
  PAINT_RANKS,
  paintKeyId,
  PAINTS,
  type Visor,
  VISOR_RANKS,
  visorKeyId,
  VISORS,
  wornPaint,
  wornVisor,
} from "./useLook";
import { type RankId, readRank } from "./useRecords";
import type { LockerStep } from "./useStep";

type Shown = { name: string; picture: PictureName };

const PAINT_KEYS: Readonly<Record<Paint, Shown>> = {
  grey: { name: "Grey", picture: "paintGrey" },
  ocean: { name: "Ocean", picture: "paintOcean" },
  desert: { name: "Desert", picture: "paintDesert" },
  aggressor: { name: "Aggressor", picture: "paintAggressor" },
  gold: { name: "Gold", picture: "paintGold" },
};
const VISOR_KEYS: Readonly<Record<Visor, Shown>> = {
  green: { name: "Green", picture: "visorGreen" },
  amber: { name: "Amber", picture: "visorAmber" },
  aqua: { name: "Aqua", picture: "visorAqua" },
  violet: { name: "Violet", picture: "visorViolet" },
  rose: { name: "Rose", picture: "visorRose" },
};
const PATCHES: Readonly<Record<RankId, PictureName>> = {
  cadet: "patchCadet",
  wingman: "patchWingman",
  flightLead: "patchFlightLead",
  ace: "patchAce",
  legend: "patchLegend",
};

type Offered = Shown & { id: string; rank: RankId; isWorn: boolean };

/** Something of the locker. What is not earned yet says what it takes. */
const offerKey = ({ id, name, picture, rank, isWorn }: Offered): BoardKey => {
  const isEarned = hasEarned(rank);

  return {
    id,
    name,
    picture: isEarned ? picture : "locked",
    note: isEarned ? (isWorn ? "Worn" : "Put on") : describeEarning(rank),
    ...(isWorn ? { isOn: true } : {}),
  };
};

const paintKeys = (): readonly BoardKey[] =>
  PAINTS.map((paint) =>
    offerKey({
      ...PAINT_KEYS[paint],
      id: paintKeyId(paint),
      rank: PAINT_RANKS[paint],
      isWorn: wornPaint() === paint,
    }),
  );

const visorKeys = (): readonly BoardKey[] =>
  VISORS.map((visor) =>
    offerKey({
      ...VISOR_KEYS[visor],
      id: visorKeyId(visor),
      rank: VISOR_RANKS[visor],
      isWorn: wornVisor() === visor,
    }),
  );

const describeNext = (): string => {
  const { next } = readRank();

  return next
    ? `${next.missing} more stars, and you are ${next.name}: a new paint and visor.`
    : "All of it is yours.";
};

/** What the ranks of the school have brought, to be put on. */
export const readLocker = (step: LockerStep): StepPage => {
  if (step === "paints") {
    return {
      title: "Paint: others see it too",
      back: backTo("locker"),
      progress: null,
      keys: paintKeys(),
    };
  }
  if (step === "visors") {
    return {
      title: "What the helmet writes in",
      back: backTo("locker"),
      progress: null,
      keys: visorKeys(),
    };
  }

  const { id, name } = readRank();

  return {
    title: "Your locker",
    back: backTo("school"),
    progress: null,
    hero: { picture: PATCHES[id], text: name },
    lines: [describeNext()],
    keys: [
      stepKey("paints", { name: "Paint", value: PAINT_KEYS[wornPaint()].name }),
      stepKey("visors", { name: "Visor", value: VISOR_KEYS[wornVisor()].name }),
    ],
  };
};
