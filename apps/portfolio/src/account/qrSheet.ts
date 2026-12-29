import { encodeQR } from "qr";

const SVG = "http://www.w3.org/2000/svg";
/** What a reader needs round it, in its own squares. */
const BORDER = 4;

/** All of its dark squares as one path. */
const traceOf = (rows: readonly (readonly boolean[])[]): string =>
  rows
    .flatMap((row, y) =>
      row.map((isDark, x) => (isDark ? `M${x} ${y}h1v1h-1z` : "")),
    )
    .join("");

const draw = (page: Document, text: string): SVGSVGElement => {
  const rows = encodeQR(text, "raw", { ecc: "medium", border: BORDER });
  const picture = page.createElementNS(SVG, "svg");
  const path = page.createElementNS(SVG, "path");

  picture.setAttribute("viewBox", `0 0 ${rows.length} ${rows.length}`);
  picture.setAttribute("role", "img");
  picture.setAttribute("aria-label", "QR code");
  picture.setAttribute("shape-rendering", "crispEdges");
  path.setAttribute("d", traceOf(rows));
  picture.append(path);
  // As large as the screen lets it: a headset sees it from an arm's length
  Object.assign(picture.style, {
    display: "block",
    width: "min(82vw, 62vh, 480px)",
    margin: "0 auto",
  });

  return picture;
};

export type QrSheet = {
  close: () => void;
  /** Also when its owner closes it */
  closed: Promise<void>;
};

/**
 * Shows a QR code flat, white and over everything: on the curved and dark screen
 * of a cockpit no camera would read it. The dogfight can be in the hangar's
 * frame, out of sight, so it is the outer page that has it. It brings its own
 * styles, as each of those pages has others.
 */
export const openQrSheet = (text: string, words: string): QrSheet => {
  const page = (window.top ?? window).document;
  const sheet = page.createElement("dialog");
  const line = page.createElement("p");
  const shut = page.createElement("button");

  line.textContent = words;
  shut.textContent = "Close";
  shut.type = "button";
  shut.addEventListener("click", () => sheet.close());
  Object.assign(sheet.style, {
    boxSizing: "border-box",
    width: "min(94vw, 560px)",
    maxHeight: "96vh",
    padding: "16px",
    border: "0",
    borderRadius: "12px",
    color: "#111",
    background: "#fff",
    font: "16px/1.4 B612, sans-serif",
    textAlign: "center",
  });
  Object.assign(line.style, { margin: "0 0 12px", color: "#111" });
  Object.assign(shut.style, {
    minHeight: "44px",
    padding: "0 28px",
    border: "1px solid #111",
    color: "#111",
    background: "#fff",
    font: "inherit",
  });
  sheet.setAttribute("aria-label", "QR code for a headset");
  sheet.append(line, draw(page, text), shut);
  page.body.append(sheet);
  sheet.showModal();

  const closed = new Promise<void>((resolve) => {
    sheet.addEventListener("close", () => {
      sheet.remove();
      resolve();
    });
  });

  return { close: () => sheet.close(), closed };
};
