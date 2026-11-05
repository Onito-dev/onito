/** Keep the bullet glyph accepted by the previous renderer, except in code. */
export function normalizeMarkdown(source: string) {
  let fence: { marker: string; length: number } | null = null;
  return source.replace(/\r\n/g, '\n').split('\n').map(line => {
    const delimiter = /^\s{0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (delimiter) {
      if (!fence) fence = { marker: delimiter[0], length: delimiter.length };
      else if (delimiter[0] === fence.marker && delimiter.length >= fence.length) fence = null;
      return line;
    }
    return fence ? line : line.replace(/^(\s*)•\s+/, '$1- ');
  }).join('\n');
}
