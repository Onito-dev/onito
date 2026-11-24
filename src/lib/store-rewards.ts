import { useCallback } from 'react';
import type { RewardRequest } from '@onito/shared-types/rewards';
import { readStoredAccessToken, useAuth } from '../context/AuthContext';

export function useRewardsRequest(): RewardRequest {
  const { refreshSession } = useAuth();
  return useCallback(async <T,>(path: string, options?: Parameters<RewardRequest>[1]): Promise<T> => {
    const send = () => {
      const token = readStoredAccessToken();
      return fetch(`/api/${path}`, {
        method: options?.method ?? 'GET',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        cache: 'no-store',
      });
    };
    let response = await send();
    if (response.status === 401 && await refreshSession()) response = await send();
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.success === false) throw new Error(result.message || 'دریافت اطلاعات جوایز ناموفق بود.');
    return result.data as T;
  }, [refreshSession]);
}
