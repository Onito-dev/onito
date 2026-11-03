import { ImageResponse } from 'next/og';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export const alt = 'اونیتو، فروشگاه بازی‌های رومیزی';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default async function OpenGraphImage() {
  const wordmark = await readFile(join(process.cwd(), 'public/brand/onito-wordmark.png'));
  return new ImageResponse(<div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 70, background: '#f5f0fc', color: '#38264c' }}>
    <img src={`data:image/png;base64,${wordmark.toString('base64')}`} alt="Onito" width={624} height={260} />
    <div style={{ display: 'flex', fontSize: 34, marginTop: 24 }}>Board games. Shared adventures.</div>
    <div style={{ display: 'flex', fontSize: 27, marginTop: 38, color: '#693bb6' }}>onito.ir</div>
  </div>, size);
}
