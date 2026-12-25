import { contacts, profile } from "@/content";
import type { Paint } from "../Console";
import { layout } from "../theme";
import { bodyBox, paintFrame } from "./frame";
import { openLink, paintRows } from "./row";

export const paintAbout: Paint = (painter, scroll) => {
  const x = layout.margin;
  const width = painter.width - x * 2;
  let y = layout.bodyY + 34;

  paintFrame(painter, "about");
  painter.scrolled(bodyBox(painter), scroll, () => {
    painter.text(profile.greeting, x, y + 16, { size: 36, shade: "bright" });
    y = painter.paragraph(
      profile.headline,
      { x, y: y + 48, width },
      { size: 23 },
    );
    y = painter.paragraph(
      profile.interests,
      { x, y: y + 18, width },
      { size: 20 },
    );
    y += 30;
    painter.stroke([x, y, x + width, y], "line");
    y = painter.paragraph(
      profile.tools.join("   "),
      { x, y: y + 20, width },
      { size: 18, shade: "dim", isMono: true },
    );
  });

  return y - layout.bodyY;
};

const rows = contacts.map(({ label, url }) => ({
  id: `contact:${label}`,
  title: label,
  note: url.replaceAll(/^https:\/\/|\/$/g, ""),
  activate: () => openLink(url),
}));

export const paintContact: Paint = (painter) => {
  paintFrame(painter, "contact");

  return paintRows(painter, rows, layout.bodyY);
};
