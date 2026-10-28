export function musicMime(bytes: Buffer): string | null {
  if (bytes.length < 12) return null;
  if (bytes.subarray(0, 3).toString() === 'ID3' || bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0) return 'audio/mpeg';
  if (bytes.subarray(0, 4).toString() === 'OggS') return 'audio/ogg';
  if (bytes.subarray(0, 4).toString() === 'fLaC') return 'audio/flac';
  if (bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WAVE') return 'audio/wav';
  if (bytes.subarray(4, 8).toString() === 'ftyp') return 'audio/mp4';
  return null;
}
/** One byte range, including suffix ranges; null indicates HTTP 416. */
export function musicRange(header: string | undefined, size: number): { start: number; end: number; partial: boolean } | null {
  if (!header) return { start: 0, end: size - 1, partial: false };
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || !match[1] && !match[2]) return null;
  const suffix = !match[1], a = Number(match[1]), b = Number(match[2]);
  if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b) || suffix && b <= 0) return null;
  const start = suffix ? Math.max(0, size - b) : a;
  const end = suffix || !match[2] ? size - 1 : Math.min(b, size - 1);
  return start >= size || end < start ? null : { start, end, partial: true };
}
