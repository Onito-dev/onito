import type { Metadata, Viewport } from 'next';
import { ThemeProvider } from '@/src/context/ThemeContext';
import { AuthProvider } from '@/src/context/AuthContext';
import { ThemeSwitcher } from '@/src/components/ThemeSwitcher';
import './globals.css';

export const metadata: Metadata = {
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
    <html lang="fa" dir="rtl" data-mode="light" data-accent="royal">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* Vazirmatn only, as ONE variable font (100..900) — the old URL pulled
            15 static font files across 3 families (Sahel/Samim are never
            referenced) which dominated mobile load time. */}
        <link
          href="https://fonts.googleapis.com/css2?family=Vazirmatn:wght@100..900&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="bg-[var(--cs-canvas)] text-[var(--cs-text)] font-['Vazirmatn','Yekan_Bakh','IRANSans','Sahel','Samim','Vazir',system-ui,-apple-system,sans-serif] antialiased">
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