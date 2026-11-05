import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize';
import s from './rich-text.module.css';
import { normalizeMarkdown } from './normalize';

// Preserve legacy size tags and editor underline, without allowing scripts,
// event handlers, arbitrary styles, or unsafe link protocols.
const schema = {
  ...defaultSchema,
  tagNames: [...(defaultSchema.tagNames ?? []), 'big', 'small', 'u'],
};

export function RichText({ text, size = 'large', className = '' }: {
  text: string; size?: 'large' | 'compact'; className?: string;
}) {
  if (!text?.trim()) return null;
  return <div dir="rtl" className={`${s.content} ${size === 'compact' ? s.compact : ''} ${className}`}>
    <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeRaw, [rehypeSanitize, schema]]}
      components={{
        // Product titles already provide h1. Stored Markdown headings start at h2.
        h1: ({ children }) => <h2>{children}</h2>,
        h2: ({ children }) => <h3>{children}</h3>,
        h3: ({ children }) => <h4>{children}</h4>,
        h4: ({ children }) => <h5>{children}</h5>,
        a: ({ children, href }) => <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>,
        table: ({ children }) => <div className={s.tableScroll}><table>{children}</table></div>,
        img: ({ src, alt }) => <img src={src} alt={alt ?? ''} loading="lazy" />,
      }}>{normalizeMarkdown(text)}</ReactMarkdown>
  </div>;
}
