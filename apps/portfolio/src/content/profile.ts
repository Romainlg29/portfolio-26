import type { Link } from "./types";

/** What the previous site and the projects' READMEs say, and nothing else. */
export const profile = {
  name: "Romain Le Gall",
  greeting: "Hi, I'm Romain.",
  headline: "I'm a software engineer based in Brest, France.",
  description:
    "Hi, I'm Romain Le Gall, a software engineer based in Brest, France.",
  siteUrl: "https://romain-legall.com",
  gitHubLogin: "Romainlg29",
  tools: ["TypeScript", "React", "three.js", "WebGPU", "Go", "Bun"],
  interests:
    "I write open-source libraries for three.js and React Three Fiber: aircraft effects worked out from the physics, and a map engine for the whole Earth, both on WebGPU.",
} as const;

export const contacts: readonly Link[] = [
  { label: "LinkedIn", url: "https://linkedin.com/in/romainlg29/" },
  { label: "GitHub", url: "https://github.com/Romainlg29" },
];
