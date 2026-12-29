import { createRoot, type Root } from "react-dom/client";
import { GlassLink } from "@/shell/GlassLink";
import { TEXT_SHOWN } from "@/shell/pageText";
import { LiveBar } from "./LiveBar";

const links = new Map<Element, Root>();

const wakeBar = (): void => {
  const bar = document.querySelector<HTMLElement>(".bar:not([data-live])");

  if (!bar) return;

  const name = bar.querySelector("a")!.textContent;

  bar.dataset.live = "";
  createRoot(bar).render(<LiveBar name={name} />);
};

/** The links on glass in the text, which goes away with them on the way to another page. */
const wakeLinks = (): void => {
  for (const [holder, root] of links) {
    if (holder.isConnected) continue;

    root.unmount();
    links.delete(holder);
  }

  for (const link of document.querySelectorAll<HTMLAnchorElement>(
    ".links a.glass",
  )) {
    const holder = link.parentElement!;
    const root = createRoot(holder);

    links.set(holder, root);
    root.render(
      <GlassLink href={link.href} rel={link.rel} target={link.target}>
        {link.textContent}
      </GlassLink>,
    );
  }
};

const wake = (): void => {
  wakeBar();
  wakeLinks();
};

/**
 * Puts live glass where the page was written with a still one, which is what there is
 * without scripts, and until they come.
 */
export const wakeGlass = (): void => {
  wake();
  // Asked for again, it is still listened to once
  document.addEventListener(TEXT_SHOWN, wake);
};
