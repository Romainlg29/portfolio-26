import type { FC } from "react";
import type { Article, ArticleBlock } from "@/content";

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

  return block.kind === "heading" ? <h4>{block.text}</h4> : <p>{block.text}</p>;
};

/** One article, whole. */
export const ArticleSection: FC<{ article: Article }> = ({ article }) => (
  <article id={article.slug}>
    <h3>{article.title}</h3>
    <p>
      <time dateTime={article.date}>{article.date}</time>
    </p>
    {article.blocks.map((block) => (
      <Block
        key={block.kind === "list" ? block.items.join() : block.text}
        block={block}
      />
    ))}
  </article>
);
