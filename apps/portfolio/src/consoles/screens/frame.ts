import { navigate, type PageName, pagePath } from "@/router";
import { findCommand } from "../commands";
import type { Painter } from "../Painter";
import { monitorPages, sideOf } from "../pages";
import { layout } from "../theme";

const TAB = { size: 19, tracking: 3 } as const;
const TAB_GAP = 26;
/** A page's name on its tab, where it is not the address's. */
const TAB_NAMES: Partial<Record<PageName, string>> = { aircraft: "BENCH" };

const paintTabs = (painter: Painter, page: PageName): void => {
  let { margin: x }: { margin: number } = layout;

  for (const name of monitorPages[sideOf(page)]) {
    const id = `tab:${name}`;
    const label = TAB_NAMES[name] ?? name.toUpperCase();
    const width = painter.measure(label, TAB);
    const isShown = name === page;

    painter.text(label, x, layout.headerY, {
      ...TAB,
      shade: isShown ? "bright" : painter.isActive(id) ? "body" : "dim",
    });
    painter.press(id, { x: x - 12, y: 14, width: width + 24, height: 60 }, () =>
      navigate(pagePath(name)),
    );
    if (isShown) {
      painter.fillBox(
        { x, y: layout.ruleY - 1, width: width - 5, height: 3 },
        "bright",
      );
    }
    x += width + TAB_GAP;
  }
};

const paintRule = (painter: Painter, y: number): void => {
  const { margin } = layout;

  painter.stroke([margin, y, painter.width - margin, y], "line");
};

const paintPrompt = (painter: Painter): void => {
  const y = painter.height - layout.footer / 2;
  const { query } = painter.view;
  const command = findCommand(query);

  painter.text(">", layout.margin, y, { size: 17, shade: "dim", isMono: true });
  painter.text(query, layout.margin + 22, y, {
    size: 17,
    shade: "bright",
    isMono: true,
  });
  if (query === "") return;

  painter.text(
    command === null ? "nothing by that name" : `${command.name}  ⏎`,
    painter.width - layout.margin,
    y,
    { size: 17, shade: "dim", align: "right", isMono: true },
  );
};

/** The body's box, between the header and the prompt. */
export const bodyBox = (painter: Painter) => ({
  x: 0,
  y: layout.bodyY,
  width: painter.width,
  height: painter.height - layout.bodyY - layout.footer,
});

/** A monitor's list page: its tabs and the prompt. */
export const paintFrame = (painter: Painter, page: PageName): void => {
  paintTabs(painter, page);
  paintRule(painter, layout.ruleY);
  paintPrompt(painter);
};

/** One project's or article's page: the way back, its name, the prompt. */
export const paintDetailFrame = (
  painter: Painter,
  page: PageName,
  title: string,
): void => {
  const { margin, headerY } = layout;
  const width = painter.measure("BACK", TAB) + 26;

  painter.stroke(
    [margin + 8, headerY - 8, margin, headerY, margin + 8, headerY + 8],
    painter.isActive("back") ? "bright" : "dim",
    2,
  );
  painter.text("BACK", margin + 24, headerY, {
    ...TAB,
    shade: painter.isActive("back") ? "bright" : "dim",
  });
  painter.press("back", { x: 20, y: 14, width: width + 40, height: 60 }, () =>
    navigate(pagePath(page)),
  );
  painter.text(title.toUpperCase(), painter.width - margin, headerY, {
    ...TAB,
    shade: "bright",
    align: "right",
  });
  paintRule(painter, layout.ruleY);
  paintPrompt(painter);
};
