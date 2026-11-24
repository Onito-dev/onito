'use client';

import { useCallback, useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ArrowUpLeft, Check, ChevronDown, Clipboard, Download, Gift, LockKeyhole, X } from 'lucide-react';
import { rewardActivityDetails, rewardActivityLabels, type RewardCoupon, type RewardDashboard, type RewardMedal, type RewardReport, type RewardRequest } from '@onito/shared-types/rewards';
import medalArtwork from './medal-artwork.webp';
import bambooGoldArtwork from './bamboo-games-gold.webp';
import bambooFirstPurchaseArtwork from './bamboo-games-first-purchase.webp';
import s from './rewards-panel.module.css';

const number = new Intl.NumberFormat('fa-IR');
const date = new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium', timeZone: 'Asia/Tehran' });
const filters = [
  { id: 'earned', label: 'مدال‌های من' },
  { id: 'unearned', label: 'دریافت‌نشده' },
] as const;
type Filter = typeof filters[number]['id'];
type Art = 'dice' | 'team' | 'gift' | 'review' | 'order' | 'crown';
const artPositions: Record<Art, string> = {
  dice: '1.9% 2.5%', team: '50% 2.5%', gift: '98.1% 2.5%',
  review: '1.9% 97.5%', order: '50% 97.5%', crown: '98.1% 97.5%',
};

function artFor(medal: RewardMedal): Art {
  if (medal.criteria.length > 1) return 'crown';
  const kind = medal.criteria[0]?.kind;
  if (kind === 'review') return 'review';
  if (medal.publisherName && medal.discount) return 'gift';
  if (kind === 'order') return 'order';
  return medal.reportEnabled ? 'dice' : 'team';
}

function MedalArt({ medal, className = '' }: { medal: RewardMedal; className?: string }) {
  const artwork = medal.artwork === 'bamboo-first-purchase' ? bambooFirstPurchaseArtwork
    : medal.publisherGold?.artwork === 'bamboo-games' ? bambooGoldArtwork : null;
  if (artwork) {
    return <span aria-hidden="true" className={s.artFrame + ' ' + className}>
      <span className={s.art + ' ' + s.publisherArt} style={{ backgroundImage: `url("${artwork.src}")` }}/>
    </span>;
  }
  if (medal.publisherGold) {
    return <span aria-hidden="true" className={s.artFrame + ' ' + className}>
      <span className={s.art + ' ' + s.goldCoin}>★</span>
    </span>;
  }
  const style = { '--medal-position': artPositions[artFor(medal)], backgroundImage: 'url("' + medalArtwork.src + '")' } as CSSProperties;
  return <span aria-hidden="true" className={s.artFrame + ' ' + className}><span className={s.art} style={style}/></span>;
}

function MedalState({ earned }: { earned: boolean }) {
  const Icon = earned ? Check : LockKeyhole;
  return <span className={s.state} data-earned={earned}>
    <Icon size={13} aria-hidden="true"/>
    {earned ? 'دریافت شده' : 'در حال پیشرفت'}
  </span>;
}

function csvText(value: string) {
  const safe = /^[\s\u0000-\u001f]*[=+\-@]|^[\t\r\n]/u.test(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}

function downloadReport(report: RewardReport) {
  const csv = [
    'میز,تاریخ پایان,دقیقه بازی,تعداد بازیکنان,امتیاز من,نتیجه',
    ...report.rows.map(row => [csvText(row.title), csvText(row.finishedAt), row.minutes, row.players, row.score, row.winner ? 'برنده' : 'بازیکن'].join(',')),
  ].join('\r\n');
  const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'onito-table-report.csv';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function MedalDetails({ medal, titleId, request, onClaim }: { medal: RewardMedal; titleId: string; request: RewardRequest; onClaim: (coupon: RewardCoupon) => void }) {
  const [busy, setBusy] = useState<'claim' | 'report' | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const { discount, coupon } = medal;
  const ready = medal.earned && medal.available;

  async function act(action: 'claim' | 'report') {
    setBusy(action);
    setError('');
    setNotice('');
    try {
      const path = 'rewards/me/' + medal.id + '/' + action;
      if (action === 'claim') {
        onClaim(await request<RewardCoupon>(path, { method: 'POST', body: {} }));
        setNotice('کد تخفیف در حسابت ثبت شد.');
      } else {
        const report = await request<RewardReport>(path);
        if (!report.rows.length) setNotice('هنوز میز پایان‌یافته‌ای برای این مدال ثبت نشده است.');
        else {
          downloadReport(report);
          setNotice(report.truncated ? 'گزارش شامل هزار میز اخیر است.' : 'گزارش برای دانلود آماده شد.');
        }
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'درخواست انجام نشد. دوباره تلاش کن.');
    } finally {
      setBusy(null);
    }
  }

  async function copyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setNotice('کد کپی شد.');
    } catch {
      setNotice('کد را انتخاب و کپی کن.');
    }
  }

  return <>
    <div className={s.dialogHero}>
      <MedalArt medal={medal} className={s.dialogArt}/>
      <div className={s.dialogTitle}>
        <span className={s.provider}>{medal.siteManaged ? 'اونیتو · ' + medal.publisherName : medal.publisherName ?? 'اونیتو'}</span>
        <h2 id={titleId}>{medal.title}</h2>
        <MedalState earned={medal.earned}/>
      </div>
    </div>
    {medal.description && <p className={s.description}>{medal.description}</p>}
    <section className={s.detailSection}>
      <h3>{medal.earned ? 'دلیل دریافت' : 'شرایط دریافت'}</h3>
      {medal.publisherGold ? <>
        <p className={s.description}>{medal.publisherGold.reason}</p>
        <p className={s.muted}>اعطا شده توسط {medal.publisherName} در {date.format(new Date(medal.publisherGold.awardedAt))}</p>
      </> : <ul className={s.criteria}>
        {medal.criteria.map(item => {
          const label = rewardActivityLabels[item.kind];
          const complete = item.count >= item.target;
          return <li key={item.kind} className={s.criterion}>
            <div className={s.progressLabel}>
              <span>{number.format(item.target)} {label}</span>
              <span className={complete ? s.complete : s.muted}>
                {complete && <Check size={14} aria-hidden="true"/>}
                {complete ? number.format(item.count) + ' ثبت شده' : number.format(item.count) + ' از ' + number.format(item.target)}
              </span>
            </div>
            {!complete && <progress aria-label={label} max={item.target} value={item.count}/>}
          </li>;
        })}
      </ul>}
    </section>
    {(discount || medal.reportEnabled) && <section className={s.detailSection}>
      <h3>جایزه</h3>
      <div className={s.benefits}>
        {discount && <div className={s.benefit}>
          <div>
            <strong><Gift size={17} aria-hidden="true"/> {number.format(discount.value)} {discount.kind === 'percentage' ? 'درصد تخفیف' : 'تومان تخفیف'}</strong>
            {discount.minPurchaseToman !== null && <small>حداقل خرید {number.format(discount.minPurchaseToman)} تومان</small>}
            {discount.maxDiscountToman !== null && <small>سقف تخفیف {number.format(discount.maxDiscountToman)} تومان</small>}
            {medal.publisherName && <small>ویژهٔ محصولات {medal.publisherName}</small>}
          </div>
          {coupon?.used ? <span className={s.muted}>استفاده‌شده</span> : ready && (coupon
            ? <div className={s.coupon}><code dir="ltr">{coupon.code}</code><button type="button" className={s.button} onClick={() => void copyCode(coupon.code)}><Clipboard size={15} aria-hidden="true"/> کپی کد</button></div>
            : <button type="button" className={s.primary} disabled={busy !== null} onClick={() => void act('claim')}>{busy === 'claim' ? 'در حال دریافت…' : 'دریافت کد'}</button>)}
        </div>}
        {medal.reportEnabled && <div className={s.benefit}>
          <strong><Download size={17} aria-hidden="true"/> گزارش میزهای من</strong>
          {ready && <button type="button" className={s.button} disabled={busy !== null} onClick={() => void act('report')}>{busy === 'report' ? 'در حال دریافت…' : 'دانلود CSV'}</button>}
        </div>}
        {!medal.available ? <p className={s.muted}>دریافت مزایا در حال حاضر غیرفعال است.</p>
          : medal.endsAt && <p className={s.muted}>مهلت استفاده تا {date.format(new Date(medal.endsAt))}</p>}
      </div>
    </section>}
    {error && <p className={s.error} role="alert">{error}</p>}
    {notice && <p className={s.notice} role="status">{notice}</p>}
  </>;
}

export function RewardsPanel({ request, heading }: { request: RewardRequest; heading?: ReactNode }) {
  const [data, setData] = useState<RewardDashboard>();
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<Filter>('earned');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const backdropPress = useRef(false);
  const sequence = useRef(0);
  const titleId = useId();
  const selected = data?.medals.find(medal => medal.id === selectedId);

  const load = useCallback(async () => {
    const current = ++sequence.current;
    setError('');
    try {
      const result = await request<RewardDashboard>('rewards/me');
      if (sequence.current === current) setData(result);
    } catch (cause) {
      if (sequence.current === current) setError(cause instanceof Error ? cause.message : 'دریافت مدال‌ها ناموفق بود.');
    }
  }, [request]);

  useEffect(() => {
    void load();
    const refresh = () => { if (document.visibilityState === 'visible') void load(); };
    document.addEventListener('visibilitychange', refresh);
    return () => {
      sequence.current++;
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [load]);

  const showDetails = Boolean(selected);
  useEffect(() => {
    const modal = dialog.current;
    if (showDetails && !modal?.open) modal?.showModal();
    else if (!showDetails && modal?.open) modal.close();
  }, [showDetails]);

  function received(id: string, coupon: RewardCoupon) {
    sequence.current++;
    setData(previous => previous && {
      ...previous,
      medals: previous.medals.map(item => item.id === id ? { ...item, coupon } : item),
    });
  }

  const showEarned = filter === 'earned';
  const medals = data?.medals.filter(medal => medal.earned === showEarned) ?? [];
  return <div className={s.hub}>
    <section className={s.hall} aria-label="مجموعهٔ مدال‌ها">
      {heading}
      {!data && !error && <p className={s.message} role="status">در حال دریافت مدال‌ها…</p>}
      {error && <div className={s.message} role="alert">{error} <button type="button" className={s.button} onClick={() => void load()}>تلاش دوباره</button></div>}
      {data && <>
        <div className={s.toolbar}>
          <div className={s.filters} role="group" aria-label="نمایش مدال‌ها">
            {filters.map(option => <button key={option.id} type="button" className={s.filter} aria-pressed={filter === option.id} onClick={() => setFilter(option.id)}>{option.label}</button>)}
          </div>
          <span className={s.collectionCount}>{number.format(data.medals.filter(medal => medal.earned).length)} مدال دریافت شده</span>
        </div>
        {medals.length > 0 ? <ul className={s.gallery}>{medals.map(medal => <li key={medal.id}>
          <button type="button" className={s.medal} data-earned={medal.earned} aria-haspopup="dialog" onClick={event => {
            opener.current = event.currentTarget;
            setSelectedId(medal.id);
          }}>
            <span className={s.exhibit} aria-hidden="true">
              <span className={s.lamp}/>
              <span className={s.plinth}/>
              <MedalArt medal={medal} className={s.tileArt}/>
            </span>
            <span className={s.caption}>
              <span className={s.captionText}><strong>{medal.title}</strong><MedalState earned={medal.earned}/></span>
              <ArrowUpLeft className={s.arrow} size={17} aria-hidden="true"/>
            </span>
          </button>
        </li>)}</ul> : <p className={s.message}>{showEarned ? 'هنوز مدالی دریافت نکرده‌ای.' : 'مدال دریافت‌نشده‌ای برای نمایش وجود ندارد.'}</p>}
      </>}
    </section>
    {data && <details className={s.activity}>
        <summary>فعالیت‌های اخیر <ChevronDown size={17} aria-hidden="true"/></summary>
        {data.activity.length ? <ol>{data.activity.map(event => <li key={event.kind + ':' + event.id}>
          <div><strong>{event.title}</strong><span>{rewardActivityLabels[event.kind]}</span></div>
          <time dateTime={event.at}>{date.format(new Date(event.at))}</time>
        </li>)}</ol> : <p className={s.muted}>هنوز فعالیتی برای مدال‌ها ثبت نشده است.</p>}
        <details className={s.help}>
          <summary>کدام فعالیت‌ها حساب می‌شوند؟ <ChevronDown size={15} aria-hidden="true"/></summary>
          <ul>{Object.entries(rewardActivityDetails).map(([kind, label]) => <li key={kind}>{label}</li>)}</ul>
          <p>برای مدال ناشر، فعالیت‌های مرتبط با همان ناشر شمرده می‌شوند.</p>
        </details>
    </details>}
    <dialog className={s.dialog} ref={dialog} aria-labelledby={titleId}
      onClose={() => {
        setSelectedId(null);
        opener.current?.focus();
      }}
      onPointerDown={event => { backdropPress.current = event.target === event.currentTarget; }}
      onClick={event => {
        if (backdropPress.current && event.target === event.currentTarget) event.currentTarget.close();
        backdropPress.current = false;
      }}>
      {selected && <div className={s.dialogBody}>
        <button type="button" className={s.close} aria-label="بستن جزئیات مدال" onClick={() => dialog.current?.close()} autoFocus><X size={21} aria-hidden="true"/></button>
        <MedalDetails key={selected.id} medal={selected} titleId={titleId} request={request} onClaim={coupon => received(selected.id, coupon)}/>
      </div>}
    </dialog>
  </div>;
}
