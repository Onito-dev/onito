import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';

export const size = { width: 64, height: 64 };
export const contentType = 'image/png';

export default async function Icon() {
  const mark = await readFile(join(process.cwd(), 'public/brand/onito-mark.png'));
  return new ImageResponse(
    <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#fcfbfd', borderRadius: 12 }}>
      <img src={`data:image/png;base64,${mark.toString('base64')}`} alt="" width={60} height={45} />
    </div>,
    size,
  );
}
