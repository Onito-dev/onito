import { Suspense } from 'react';
import DesignPreview from '@/app/design-preview/preview';
import { ProfileToolsReturn } from '@/src/components/ProfileToolsReturn';
export const metadata = { title: 'حساب کاربری | اونیتو', robots: { index: false, follow: false } };
export default function Page() { return <><Suspense fallback={null}><ProfileToolsReturn /></Suspense><DesignPreview accountMode="account" /></>; }
