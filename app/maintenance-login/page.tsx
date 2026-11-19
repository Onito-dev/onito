import type { Metadata } from 'next';
import { MaintenanceLogin } from '@/src/components/MaintenanceLogin';

export const metadata: Metadata = {
  title: 'ورود افراد مجاز | اونیتو',
  robots: { index: false, follow: false },
};

export default function MaintenanceLoginPage() {
  return <MaintenanceLogin />;
}
