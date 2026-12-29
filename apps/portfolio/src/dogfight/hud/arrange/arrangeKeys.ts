import {
  canHide,
  type Hung,
  type Item,
  ITEMS,
  LIMITS,
  type LoosePage,
} from "@/deck/arrangement";
import {
  arrangementOf,
  changeItem,
  changePage,
  type Measure,
  placeNow,
  putBack,
  stepDisplay,
} from "./changeDisplay";
import {
  choose,
  isItem,
  pageOfSubject,
  stopArranging,
  type Subject,
  useArranging,
} from "./useArranging";

/** A key beside the display, on the page and in a headset alike. */
export type ArrangeKey = { id: string; name: string; press: () => void };

export const SUBJECT_NAMES: Readonly<Record<Subject, string>> = {
  all: "Whole display",
  speed: "Speed",
  altitude: "Altitude",
  heading: "Heading",
  clock: "Clock",
  weapons: "Weapons",
  cautions: "Cautions",
  damage: "Damage",
  warnings: "Warnings",
  hints: "Hints",
  circle: "Lock circle",
  "page-tactical": "Tactical page",
  "page-radar": "Radar page",
  "page-defence": "Defence page",
  "page-stores": "Stores page",
  "page-systems": "Systems page",
  "page-lights": "Lights page",
};

const SUBJECTS: readonly Subject[] = ["all", ...ITEMS, "circle"];

const chooseNext = (steps: 1 | -1) => (): void => {
  const at = SUBJECTS.indexOf(useArranging.getState().subject);

  choose(SUBJECTS.at((at + steps) % SUBJECTS.length)!);
};

const measureKey = (
  name: string,
  measure: Measure,
  steps: 1 | -1,
): ArrangeKey => ({
  id: `${measure}${steps}`,
  name,
  press: () => stepDisplay(measure, steps),
});

const percent = (share: number): string => `${Math.round(share * 100)}%`;

const wholeKeys = (): readonly ArrangeKey[] => [
  measureKey("Narrower", "spread", -1),
  measureKey("Wider", "spread", 1),
  measureKey("Smaller text", "text", -1),
  measureKey("Larger text", "text", 1),
  measureKey("Higher", "down", -1),
  measureKey("Lower", "down", 1),
  { id: "putBack", name: "Reset all", press: () => putBack(null) },
];

const circleKeys = (): readonly ArrangeKey[] => [
  measureKey("Higher", "aimDegrees", -1),
  measureKey("Lower", "aimDegrees", 1),
];

/** What hangs somewhere goes with the head, or is a part of the cockpit. */
const stayKey = (
  { isFixed }: Hung,
  change: (isFixed: boolean) => void,
): ArrangeKey => ({
  id: "stay",
  name: isFixed ? "Follow my head" : "Stay in cockpit",
  press: () => change(!isFixed),
});

const pageKeys = (page: LoosePage): readonly ArrangeKey[] => {
  const place = arrangementOf().pages[page];

  if (!place) return [];

  return [
    stayKey(place.hung, (isFixed) =>
      changePage(page, { ...place, hung: { ...place.hung, isFixed } }),
    ),
    {
      id: "putAway",
      name: "Put away",
      press: () => {
        changePage(page, null);
        choose("all");
      },
    },
  ];
};

export const resize = (item: Item, by: number, isKept = true): void =>
  changeItem(item, { size: placeNow(item).size + by }, isKept);

const itemKeys = (item: Item): readonly ArrangeKey[] => {
  const { isHidden, hung } = placeNow(item);
  const { step } = LIMITS.size;

  return [
    { id: "smaller", name: "Smaller", press: () => resize(item, -step) },
    { id: "bigger", name: "Bigger", press: () => resize(item, step) },
    ...(hung
      ? [
          stayKey(hung, (isFixed) =>
            changeItem(item, { hung: { ...hung, isFixed } }),
          ),
        ]
      : []),
    ...(canHide(item)
      ? [
          {
            id: "hide",
            name: isHidden ? "Show" : "Hide",
            press: () => changeItem(item, { isHidden: !isHidden }),
          },
        ]
      : []),
    { id: "putBack", name: "Reset", press: () => putBack(item) },
  ];
};

/** How what is chosen stands, in a few words. */
export const describeSubject = (): string => {
  const { subject } = useArranging.getState();
  const { spread, text, aimDegrees } = arrangementOf();
  const name = SUBJECT_NAMES[subject];

  if (subject === "all") {
    return `${name}: width ${percent(spread)}, text ${percent(text)}`;
  }
  if (subject === "circle") {
    if (aimDegrees === 0) return `${name}: straight ahead`;

    return `${name}: ${Math.abs(aimDegrees).toFixed(0)}° ${aimDegrees > 0 ? "lower" : "higher"}`;
  }

  if (!isItem(subject)) return name;

  const { size, isHidden } = placeNow(subject);

  return `${name}: ${isHidden ? "hidden" : percent(size)}`;
};

/** What there is to do with something. */
export const keysOf = (subject: Subject): readonly ArrangeKey[] => {
  const page = pageOfSubject(subject);

  if (page) return pageKeys(page);
  if (isItem(subject)) return itemKeys(subject);

  return subject === "circle" ? circleKeys() : wholeKeys();
};

/** The same for what is chosen, and how to choose something else. */
export const readArrangeKeys = (): readonly ArrangeKey[] => {
  const own = keysOf(useArranging.getState().subject);

  return [
    { id: "previous", name: "Previous", press: chooseNext(-1) },
    { id: "next", name: "Next", press: chooseNext(1) },
    ...own,
    { id: "done", name: "Done", press: stopArranging },
  ];
};
