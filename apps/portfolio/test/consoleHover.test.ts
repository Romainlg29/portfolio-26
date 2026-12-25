import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Console, type Paint } from "@/consoles/Console";
import { Painter } from "@/consoles/Painter";
import { CONSOLE_WIDTH, regionAt } from "@/consoles/regions";
import { paintAbout, paintContact } from "@/consoles/screens/about";
import { paintArticle, paintArticles } from "@/consoles/screens/articles";
import { paintGitHub } from "@/consoles/screens/github";
import { paintProject, paintProjects } from "@/consoles/screens/projects";
import { layout } from "@/consoles/theme";
import { projects } from "@/content";

const HEIGHT = 480;

/** A drawing context that draws nothing and finds every word 10 wide. */
const createContext = () =>
  new Proxy(
    { canvas: { width: CONSOLE_WIDTH } },
    {
      get: (target, name) =>
        name in target
          ? target[name as keyof typeof target]
          : () => ({ width: 10 }),
      set: () => true,
    },
  ) as unknown as CanvasRenderingContext2D;

const article = {
  slug: "one",
  title: "One",
  date: "2027-01-01",
  summary: "One.",
  blocks: [{ kind: "paragraph", text: "Words. ".repeat(400) }],
} as const;

const pages: readonly (readonly [name: string, paint: Paint])[] = [
  ["projects", paintProjects],
  ...projects.map((project) => [project.name, paintProject(project)] as const),
  ["about", paintAbout],
  ["github", paintGitHub],
  ["articles", paintArticles],
  ["an article", paintArticle(article)],
  ["contact", paintContact],
];

const isOfHeader = (id: string): boolean => /^(?:tab:|back$)/.test(id);

describe.each(pages)("the %s page, scrolled anywhere", (_name, paint) => {
  it("gives the header to the header, the prompt to nothing, and the body to its rows", () => {
    const painter = new Painter(createContext());
    const bottom = HEIGHT - layout.footer;
    let length = 0;

    for (let scroll = 0; scroll <= Math.max(0, length - 200); scroll += 7) {
      painter.begin(HEIGHT, { activeId: null, query: "" });
      length = paint(painter, scroll);

      for (let y = 0.5; y < HEIGHT; y += 3) {
        for (const x of [1, 40, 200, 360, 600, 719]) {
          const across = x / CONSOLE_WIDTH;
          const id = regionAt(painter.regions, across, y / HEIGHT, HEIGHT)?.id;

          if (id === undefined) continue;

          expect(isOfHeader(id), `${id} at ${y}, scrolled ${scroll}`).toBe(
            y < layout.bodyY,
          );
          expect(y).toBeLessThan(bottom);
        }
      }
    }
  });
});

describe("a pointer that stays while the page scrolls under it", () => {
  beforeEach(() => {
    vi.stubGlobal("document", {
      createElement: () => ({ getContext: createContext }),
    });
  });
  afterEach(() => void vi.unstubAllGlobals());

  const open = () => {
    const screen = new Console(CONSOLE_WIDTH, CONSOLE_WIDTH / HEIGHT);
    const onHover = vi.fn();

    screen.onHover = onHover;
    screen.show(paintGitHub);
    screen.flush();

    return { screen, onHover };
  };

  it("moves its hover to the row that came under it", () => {
    const { screen, onHover } = open();

    screen.scrollBy(400);
    screen.flush();
    const before = screen.hover(0.5, 0.5);

    screen.flush();
    screen.scrollBy(96);
    screen.flush();

    const after = screen.regionAt(0.5, 0.5);

    expect(before).not.toBeNull();
    expect(after?.id).not.toBe(before?.id);
    expect(onHover).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: after?.id }),
    );
  });

  it("keeps the tab it is on, whatever row passes behind", () => {
    const { screen, onHover } = open();
    const down = layout.headerY / HEIGHT;

    expect(screen.hover(0.1, down)?.id).toMatch(/^tab:/);

    for (let i = 0; i < 30; i += 1) {
      screen.scrollBy(31);
      screen.flush();
    }

    expect(onHover).toHaveBeenCalledOnce();
  });

  it("gives way to the arrow keys until it moves again", () => {
    const { screen, onHover } = open();

    screen.scrollBy(400);
    screen.flush();
    screen.hover(0.5, 0.5);
    screen.focusNext(1);
    screen.flush();

    expect(onHover).toHaveBeenLastCalledWith(null);
    expect(screen.focused).not.toBeNull();
  });
});
