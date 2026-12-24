import type { FC } from "react";
import { type Article, type ArticleBlock, articles } from "@/content";
import { pagePath } from "@/router/routes";
import { Subject } from "../Marks";
import { Neighbours } from "../Neighbours";

const Block: FC<{ block: ArticleBlock }> = ({ block }) => {
  if (block.kind === "list") {
    return (
      <ul>
        {block.items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    );
  }

  if (block.kind === "code") {
    return (
      <pre>
        <code>{block.text}</code>
      </pre>
    );
  }

  return block.kind === "heading" ? <h2>{block.text}</h2> : <p>{block.text}</p>;
};

/** The first written first, so that "next" is the one written after. */
const byDate = articles
  .map(({ slug, title }) => ({ path: pagePath("articles", slug), title }))
  .toReversed();

/** One article, set to be read from one end to the other. */
export const ArticlePage: FC<{ article: Article }> = ({ article }) => (
  <article className="prose">
    <header>
      <p className="code">
        <time dateTime={article.date}>{article.date}</time>
      </p>
      <Subject>{article.title}</Subject>
      <p className="lead">{article.summary}</p>
    </header>
    {article.blocks.map((block) => (
      <Block
        key={block.kind === "list" ? block.items.join() : block.text}
        block={block}
      />
    ))}
    <Neighbours
      label="Articles"
      items={byDate}
      path={pagePath("articles", article.slug)}
    />
  </article>
);
