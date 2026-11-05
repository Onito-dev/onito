import type { Metadata, Viewport } from 'next';
import { ThemeProvider } from '@/src/context/ThemeContext';
import { AuthProvider } from '@/src/context/AuthContext';
import { ThemeSwitcher } from '@/src/components/ThemeSwitcher';
import { siteIsIndexable, siteUrl } from '@/src/lib/site-config';
import './globals.css';
import { TorobAttribution } from '@/src/components/TorobAttribution';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  robots: siteIsIndexable() ? { index: true, follow: true } : { index: false, follow: false },
  title: 'اونیتو (Onito) | کیک‌استارتر و فروشگاه تخصصی بردگیم',
  description:
    'پلتفرم جذب سرمایه جمعی و فروشگاه تخصصی بازی‌های رومیزی، با خرید اقساطی، پرداخت کارت‌به‌کارت و محاسبه اسلیو کارت.',
  keywords: [
    'کیک‌استارتر بردگیم',
    'پیش خرید بازی رومیزی',
    'خرید بردگیم',
    'اسلیو کارت بازی',
    'Onito',
  ],
  openGraph: {
    title: 'اونیتو | پلتفرم کیک‌استارتر و فروشگاه بازی‌های رومیزی',
    description:
      'پلتفرم حمایت جمعی و فروشگاه تخصصی بردگیم با پرداخت اقساطی و کارت‌به‌کارت مستقیم.',
    locale: 'fa_IR',
    type: 'website',
  },
  twitter: { card: 'summary_large_image' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#7c3aed',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fa" dir="rtl" data-mode="light" data-accent="royal" suppressHydrationWarning>
      <head>
        {/* Stamp the saved theme on <html> before the first paint so a returning
            visitor never sees a light flash, and so the client render matches
            the server output (no hydration mismatch on mode-dependent icons). */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var s=JSON.parse(localStorage.getItem('onito_theme_v5')||'{}');var r=document.documentElement;r.setAttribute('data-theme','');if(s.mode)r.setAttribute('data-mode',s.mode);if(s.accent)r.setAttribute('data-accent',s.accent);}catch(e){}})();`,
          }}
        />
        {/* Keep the font source identical in local and deployed storefronts. */}
        <link rel="preconnect" href="https://lib.arvancloud.ir" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://lib.arvancloud.ir/vazir-font/33.003/Vazirmatn-font-face.css"
        />
        <link
          rel="preload"
          href="https://lib.arvancloud.ir/vazir-font/33.003/fonts/webfonts/Vazirmatn-Regular.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <link
          rel="preload"
          href="https://lib.arvancloud.ir/vazir-font/33.003/fonts/webfonts/Vazirmatn-Black.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
      </head>
      <body className="bg-[var(--cs-canvas)] text-[var(--cs-text)] font-['Vazirmatn','Yekan_Bakh','IRANSans','Sahel','Samim','Vazir',system-ui,-apple-system,sans-serif] antialiased">
        <TorobAttribution />
        <ThemeProvider>
          <AuthProvider>
            {children}
            <ThemeSwitcher />
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
