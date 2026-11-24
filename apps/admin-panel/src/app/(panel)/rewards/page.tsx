'use client';

import { RewardsManager } from '../../../../../../src/components/rewards/rewards-manager';
import { useAuth } from '@/context/AuthContext';

export default function RewardsPage() {
  const { api } = useAuth();
  return <RewardsManager api={api.rewards} admin canManage/>;
}
