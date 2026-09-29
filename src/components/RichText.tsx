"use client";

import React from "react";

/**
 * Rich text for product descriptions.
 *
 * Editors write a deliberately small Markdown subset — long game descriptions
 * used to be one wall of plain text, which is why the page was an endless
 * scroll with no visual hierarchy. Everything here renders as REACT ELEMENTS,
 * never `dangerouslySetInnerHTML`, so a description can not inject markup even
 * though it comes from a panel field.
 *
 * Supported:
 *   # .. ####      headings (h1 largest → h4 smallest)
 *   **bold**  *italic*  `code`
 *   - item / * item / • item      bulleted list
 *   1. item / 1) item             numbered list
 *   > quote
 *   ---                           divider
 *   [label](https://url)          link
 *   <big>…</big>  <small>…</small>  explicit font size
 *
 * A blank line separates blocks; consecutive plain lines become one paragraph.
 */

type Block =
  | { kind: "heading"; level: 1 | 2 | 3 | 4; text: string }
  | { kind: "paragraph"; text: string }
  | { kind: "bullets"; items: string[] }
  | { kind: "numbers"; items: string[] }
  | { kind: "quote"; text: string }
  | { kind: "divider" };

const HEADING = /^(#{1,4})\s+(.*)$/;
const DIVIDER = /^(-{3,}|\*{3,}|_{3,})$/;
const QUOTE = /^>\s?(.*)$/;
const BULLET = /^[-*•]\s+(.*)$/;
const NUMBERED = /^\d+[.)]\s+(.*)$/;

/** One pass over the source, collecting blocks. */
export function parseRichText(source: string): Block[] {
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  let list: { kind: "bullets" | "numbers"; items: string[] } | null = null;

  const flushParagraph = () => {
    if (paragraph.length) {
      blocks.push({ kind: "paragraph", text: paragraph.join(" ") });
      paragraph = [];
    }
  };
  const flushList = () => {
    if (list) {
      blocks.push(list);
      list = null;
    }
  };

  for (const rawLine of source.replace(/\r\n/g, "\n").split("\n")) {
    const line = rawLine.trim();

    if (!line) {
      flushParagraph();
      flushList();
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading) {
      flushParagraph();
      flushList();
      blocks.push({
        kind: "heading",
        level: Math.min(heading[1].length, 4) as 1 | 2 | 3 | 4,
        text: heading[2].trim(),
      });
      continue;
    }

    if (DIVIDER.test(line)) {
      flushParagraph();
      flushList();
      blocks.push({ kind: "divider" });
      continue;
    }

    const quote = QUOTE.exec(line);
    if (quote) {
      flushParagraph();
      flushList();
      blocks.push({ kind: "quote", text: quote[1].trim() });
      continue;
    }

    const bullet = BULLET.exec(line);
    if (bullet) {
      flushParagraph();
      if (list?.kind !== "bullets") {
        flushList();
        list = { kind: "bullets", items: [] };
      }
      list.items.push(bullet[1].trim());
      continue;
    }

    const numbered = NUMBERED.exec(line);
    if (numbered) {
      flushParagraph();
      if (list?.kind !== "numbers") {
        flushList();
        list = { kind: "numbers", items: [] };
      }
      list.items.push(numbered[1].trim());
      continue;
    }

    flushList();
    paragraph.push(line);
  }

  flushParagraph();
  flushList();
  return blocks;
}

/** Inline tokens, longest-first so `**x**` is never read as two `*x*`. */
const INLINE =
  /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\((?:https?:\/\/|\/)[^)\s]+\)|\*[^*]+\*|<big>[\s\S]*?<\/big>|<small>[\s\S]*?<\/small>)/g;

function renderInline(text: string, keyBase: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  let cursor = 0;
  let index = 0;
  let match: RegExpExecArray | null;
  INLINE.lastIndex = 0;

  while ((match = INLINE.exec(text)) !== null) {
    if (match.index > cursor) nodes.push(text.slice(cursor, match.index));
    const token = match[0];
    const key = `${keyBase}-${index++}`;

    if (token.startsWith("**")) {
      nodes.push(
        <strong key={key} className="font-extrabold text-[var(--cs-text)]">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("`")) {
      nodes.push(
        <code
          key={key}
          className="rounded-md bg-[var(--cs-surface-raised)] px-1.5 py-0.5 font-mono text-[0.9em] text-purple-700 dark:text-purple-300"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("[")) {
      const label = token.slice(1, token.indexOf("]"));
      const href = token.slice(token.indexOf("](") + 2, -1);
      nodes.push(
        <a
          key={key}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="font-bold text-purple-700 dark:text-purple-300 underline decoration-purple-400/60 underline-offset-4 hover:text-purple-600"
        >
          {label}
        </a>
      );
    } else if (token.startsWith("<big>")) {
      nodes.push(
        <span key={key} className="text-[1.15em] font-bold text-[var(--cs-text)]">
          {token.slice(5, -6)}
        </span>
      );
    } else if (token.startsWith("<small>")) {
      nodes.push(
        <span key={key} className="text-[0.85em] text-[var(--cs-text-muted)]">
          {token.slice(7, -8)}
        </span>
      );
    } else {
      nodes.push(
        <em key={key} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    }

    cursor = match.index + token.length;
  }

  if (cursor < text.length) nodes.push(text.slice(cursor));
  return nodes;
}

const HEADING_CLASS: Record<1 | 2 | 3 | 4, string> = {
  1: "text-2xl sm:text-3xl font-black text-[var(--cs-text)]",
  2: "text-xl sm:text-2xl font-extrabold text-[var(--cs-text)]",
  3: "text-lg sm:text-xl font-bold text-[var(--cs-text)]",
  4: "text-base sm:text-lg font-bold text-[var(--cs-text-secondary)]",
};

/**
 * Render a description. `size="large"` bumps the base paragraph size for the
 * main product story; the compact size is used inside narrow panels.
 */
export function RichText({
  text,
  size = "large",
  className = "",
}: {
  text: string;
  size?: "large" | "compact";
  className?: string;
}) {
  const blocks = React.useMemo(() => parseRichText(text ?? ""), [text]);
  if (!blocks.length) return null;

  const paragraphClass =
    size === "large"
      ? "text-sm sm:text-base leading-8 text-[var(--cs-text-secondary)]"
      : "text-xs sm:text-sm leading-7 text-[var(--cs-text-secondary)]";

  return (
    <div className={`space-y-4 ${className}`}>
      {blocks.map((block, i) => {
        switch (block.kind) {
          case "heading": {
            // The first heading in a story reads better with a little air above.
            const Tag = (`h${block.level + 1}` as unknown) as "h2";
            return (
              <Tag
                key={i}
                className={`${HEADING_CLASS[block.level]} ${i > 0 ? "pt-2" : ""}`}
              >
                {renderInline(block.text, `h${i}`)}
              </Tag>
            );
          }
          case "paragraph":
            return (
              <p key={i} className={paragraphClass}>
                {renderInline(block.text, `p${i}`)}
              </p>
            );
          case "bullets":
            return (
              <ul key={i} className="space-y-2">
                {block.items.map((item, j) => (
                  <li key={j} className={`flex gap-2.5 ${paragraphClass}`}>
                    <span
                      aria-hidden
                      className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-purple-500/70"
                    />
                    <span>{renderInline(item, `ul${i}-${j}`)}</span>
                  </li>
                ))}
              </ul>
            );
          case "numbers":
            return (
              <ol key={i} className="space-y-2">
                {block.items.map((item, j) => (
                  <li key={j} className={`flex gap-2.5 ${paragraphClass}`}>
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-purple-500/15 text-[11px] font-bold text-purple-700 dark:text-purple-300">
                      {formatIndex(j + 1)}
                    </span>
                    <span>{renderInline(item, `ol${i}-${j}`)}</span>
                  </li>
                ))}
              </ol>
            );
          case "quote":
            return (
              <blockquote
                key={i}
                className="rounded-2xl border-r-4 border-purple-500/60 bg-purple-500/5 px-4 py-3 text-sm font-medium leading-7 text-[var(--cs-text-secondary)]"
              >
                {renderInline(block.text, `q${i}`)}
              </blockquote>
            );
          case "divider":
            return <hr key={i} className="border-[var(--cs-border-subtle)]" />;
          default:
            return null;
        }
      })}
    </div>
  );
}

/** Persian digits for list markers — matches `formatNumberFa` elsewhere. */
function formatIndex(n: number): string {
  return String(n).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
}
