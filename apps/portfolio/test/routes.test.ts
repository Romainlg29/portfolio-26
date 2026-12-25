import { describe, expect, it } from "vitest";
import { matchRoute, pagePath, parentPath, routes } from "@/router/routes";

describe("matchRoute", () => {
  it("finds a station by its address, with or without a last slash", () => {
    expect(matchRoute("/jet").station).toBe("jet");
    expect(matchRoute("/jet/").path).toBe("/jet");
  });

  it("opens a project's page on the projects' monitor", () => {
    const route = matchRoute("/projects/aeronautic");

    expect(route).toMatchObject({
      station: "console",
      page: "projects",
      slug: "aeronautic",
      path: "/projects/aeronautic",
    });
  });

  it("goes home for an address it does not know", () => {
    expect(matchRoute("/nothing/here").path).toBe("/");
    expect(matchRoute("/jet/wing").path).toBe("/");
  });

  it("reads back every address it writes", () => {
    for (const route of routes) {
      expect(matchRoute(route.path)).toEqual(route);
    }

    const slug = "a slug/with & signs";

    expect(matchRoute(pagePath("articles", slug)).slug).toBe(slug);
  });
});

describe("parentPath", () => {
  it("goes from a project to the list, then to the desk", () => {
    expect(parentPath(matchRoute("/projects/earthkit"))).toBe("/projects");
    expect(parentPath(matchRoute("/projects"))).toBe("/");
  });

  it("climbs down from the cockpit beside the jet", () => {
    expect(parentPath(matchRoute("/cockpit"))).toBe("/jet");
  });
});
