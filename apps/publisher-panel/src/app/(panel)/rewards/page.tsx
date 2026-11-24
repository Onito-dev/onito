'use client';

import { RewardsManager } from '../../../../../../src/components/rewards/rewards-manager';
import { useAuth } from '@/context/AuthContext';

export default function RewardsPage() {
  const { api, me } = useAuth();
  if (!me?.permissions.includes('rewards.read')) return <p role="alert">به مدیریت مدال‌ها دسترسی ندارید.</p>;
  return <RewardsManager api={api.rewards} admin={false} canManage={me.permissions.includes('rewards.manage')}/>;
}
