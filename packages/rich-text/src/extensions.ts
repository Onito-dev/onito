import { Mark } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { Markdown } from '@tiptap/markdown';
import Placeholder from '@tiptap/extension-placeholder';
import { TableKit } from '@tiptap/extension-table';
import Image from '@tiptap/extension-image';

// Older descriptions support these inline tags. Preserve them when an editor
// opens and saves existing content instead of silently dropping font sizes.
function legacySize(tag: 'big' | 'small') {
  return Mark.create({
    name: tag,
    parseHTML: () => [{ tag }],
    renderHTML: () => [tag, 0],
    parseMarkdown: (token, helpers) => helpers.applyMark(tag, helpers.parseInline(token.tokens ?? [])),
    renderMarkdown: (node, helpers) => `<${tag}>${helpers.renderChildren(node)}</${tag}>`,
    markdownTokenizer: {
      name: tag, level: 'inline',
      start: source => source.toLowerCase().indexOf(`<${tag}>`),
      tokenize(source, _tokens, lexer) {
        const match = new RegExp(`^<${tag}>([\\s\\S]+?)</${tag}>`, 'i').exec(source);
        if (!match) return undefined;
        return { type: tag, raw: match[0], text: match[1], tokens: lexer.inlineTokens(match[1]) };
      },
    },
  });
}

export function richTextExtensions(placeholder = 'متن را اینجا بنویسید…') {
  return [
    StarterKit.configure({ heading: { levels: [1, 2, 3, 4] }, link: { openOnClick: false, protocols: ['https', 'http', 'mailto'] } }),
    Markdown,
    Placeholder.configure({ placeholder }),
    TableKit.configure({ table: { resizable: false } }),
    Image.configure({ allowBase64: false }),
    legacySize('big'), legacySize('small'),
  ];
}
