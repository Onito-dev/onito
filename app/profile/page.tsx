import { Suspense } from 'react';
import App from '../../src/App';
import { ProfileToolsReturn } from '../../src/components/ProfileToolsReturn';

export default function ProfilePage() {
  return <>
    <Suspense fallback={null}><ProfileToolsReturn /></Suspense>
    <App route={{ view: 'profile' }} />
  </>;
}
