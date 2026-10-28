import { ImageResponse } from 'next/og';

export const alt = 'اونیتو، فروشگاه بازی‌های رومیزی';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function OpenGraphImage() {
  return new ImageResponse(<div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: 90, background: 'linear-gradient(135deg, #241044, #6d28d9)', color: 'white' }}>
    <div style={{ display: 'flex', fontSize: 112, fontWeight: 800, letterSpacing: -4 }}>ONITO</div>
    <div style={{ display: 'flex', fontSize: 38, marginTop: 24 }}>Board games. Shared adventures.</div>
    <div style={{ display: 'flex', fontSize: 30, marginTop: 80, opacity: 0.8 }}>onito.ir</div>
  </div>, size);
}
