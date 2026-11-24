'use client';

import { useEffect, useRef, useState } from 'react';
import type { RewardCoupon, RewardDashboard, RewardMedal } from '@onito/shared-types/rewards';
import { useRewardsRequest } from '../../lib/store-rewards';
import s from './store-reward-choices.module.css';

export function StoreRewardChoices({ apply, disabled }: { apply: (code: string) => Promise<void>; disabled: boolean }) {
  const request = useRewardsRequest();
  const [medals, setMedals] = useState<RewardMedal[]>();
  const [running, setRunning] = useState<string>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const live = useRef(false);
  const applyLatest = useRef(apply);
  applyLatest.current = apply;

  useEffect(() => {
    live.current = true;
    let current = true;
    request<RewardDashboard>('rewards/me').then(result => {
      if (current) setMedals(result.medals.filter(medal => medal.available && medal.earned && medal.discount && !medal.coupon?.used));
    }).catch(cause => {
      if (current) setError(cause instanceof Error ? cause.message : 'دریافت تخفیف‌های جایزه ناموفق بود.');
    });
    return () => { current = false; live.current = false; };
  }, [attempt, request]);

  async function useReward(medal: RewardMedal) {
    setError('');
    setRunning(medal.id);
    try {
      const code = medal.coupon?.code ?? (await request<RewardCoupon>(`rewards/me/${medal.id}/claim`, { method: 'POST' })).code;
      if (live.current) await applyLatest.current(code);
    } catch (cause) {
      if (live.current) setError(cause instanceof Error ? cause.message : 'دریافت کد جایزه ناموفق بود.');
    } finally {
      if (live.current) setRunning(undefined);
    }
  }

  return <div className={s.choices}>
    {error && <div role="alert">{error} {!medals && <button type="button" onClick={() => { setError(''); setAttempt(value => value + 1); }}>تلاش دوباره</button>}</div>}
    {!medals && !error && <p role="status">در حال دریافت تخفیف‌های مدال…</p>}
    {medals?.length === 0 && <p>تخفیف فعالی برای استفاده نداری.</p>}
    {medals?.map(medal => <button type="button" key={medal.id} disabled={disabled || !!running} onClick={() => void useReward(medal)}>
      <span>{medal.title}{medal.publisherName ? ` · ${medal.publisherName}` : ''}</span><strong>{running === medal.id ? 'در حال بررسی…' : 'اعمال تخفیف'}</strong>
    </button>)}
    <a href="/profile#rewards">مشاهدهٔ مدال‌ها و جوایز</a>
  </div>;
}
