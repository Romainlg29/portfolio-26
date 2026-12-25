import { type FC, useMemo } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { profile } from "@/content";
import { Document } from "./Document";
import { isRead, type Sheet, sheetOf } from "./sheets";
import { structuredData } from "./structuredData";

export { renderFeed, renderRobots, renderSitemap } from "./feeds";
export { pagePaths } from "./sheets";

const Head: FC<{ sheet: Sheet }> = ({ sheet }) => {
  const { path, title, description, article } = sheet;
  const fullTitle = path === "/" ? title : `${title} · ${profile.name}`;
  // A place in the hangar has no words of its own: the cover stands for it
  const url = `${profile.siteUrl}${isRead(sheet) ? path : "/"}`;
  const data = useMemo(() => ({ __html: structuredData(sheet) }), [sheet]);

  return (
    <>
      <title>{fullTitle}</title>
      <meta name="description" content={description} />
      <link rel="canonical" href={url} />
      <meta property="og:type" content={article ? "article" : "website"} />
      <meta property="og:title" content={fullTitle} />
      <meta property="og:description" content={description} />
      <meta property="og:url" content={url} />
      <script type="application/ld+json" dangerouslySetInnerHTML={data} />
    </>
  );
};

/** One address, as the HTML of its head and of its text. */
export const renderPage = (path: string): { head: string; text: string } => ({
  head: renderToStaticMarkup(<Head sheet={sheetOf(path)} />),
  text: renderToStaticMarkup(<Document path={path} />),
});
