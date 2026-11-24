'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Award, Pencil, Plus } from 'lucide-react';
import { rewardActivityDetails, rewardActivityKinds, rewardActivityLabels, type RewardDefinition, type RewardInput } from '@onito/shared-types/rewards';
import s from './rewards-manager.module.css';

type Api = {
  awardPublisherGold: (input: { phone: string; reason: string }) => Promise<{ awarded: boolean }>;
  list: () => Promise<RewardDefinition[]>;
  publishers: () => Promise<Array<{ id: string; nameFa: string }>>;
  create: (input: RewardInput) => Promise<RewardDefinition>;
  update: (id: string, input: RewardInput) => Promise<RewardDefinition>;
};

const number = new Intl.NumberFormat('fa-IR');
const localTime = (value: string | null) => {
  if (!value) return '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

function RuleForm({ row, publishers, admin, busy, onSave, onClose }: {
  row?: RewardDefinition;
  publishers: Array<{ id: string; nameFa: string }>;
  admin: boolean;
  busy: boolean;
  onSave: (input: RewardInput) => void;
  onClose: () => void;
}) {
  const [discountKind, setDiscountKind] = useState<'percentage' | 'fixed' | ''>(row?.discount?.kind ?? '');
  const locked = (row?.claimCount ?? 0) > 0;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key) ?? '');
    const date = (key: string) => value(key) ? new Date(value(key)).toISOString() : null;
    const amount = (key: string) => Number(value(key)) || null;
    const criteria = rewardActivityKinds.flatMap(kind => {
      const target = amount(kind);
      return target === null ? [] : [{ kind, target }];
    });
    onSave({
      title: value('title'), description: value('description'),
      ...(admin ? { publisherId: row ? row.publisherId : value('publisherId') || null } : {}),
      criteria: locked ? row!.criteria : criteria,
      discount: locked ? row!.discount : discountKind ? {
        kind: discountKind, value: Number(value('discountValue')),
        minPurchaseToman: amount('minPurchase'),
        maxDiscountToman: discountKind === 'percentage' ? amount('maxDiscount') : null,
      } : null,
      reportEnabled: form.has('reportEnabled'),
      active: form.has('active'),
      startsAt: date('startsAt'), endsAt: date('endsAt'),
    });
  }

  return <form className={s.form} onSubmit={submit}>
    <h2>{row ? 'ویرایش مدال' : 'مدال جدید'}</h2>
    <div className={s.fields}>
      <label>عنوان<input name="title" maxLength={100} defaultValue={row?.title} required/></label>
      {admin && <label>ارائه‌دهنده<select name="publisherId" defaultValue={row?.publisherId ?? ''} disabled={!!row}>
        <option value="">عمومی، از طرف اونیتو</option>
        {publishers.map(publisher => <option key={publisher.id} value={publisher.id}>{publisher.nameFa}</option>)}
      </select></label>}
      <label className={s.wide}>توضیح<textarea name="description" rows={2} maxLength={800} defaultValue={row?.description}/></label>
    </div>
    <fieldset className={s.fieldset} disabled={locked}>
      <legend>شرط‌های دریافت مدال</legend>
      <p>همهٔ شرط‌هایی که تعداد دارند باید برقرار باشند. فعالیت‌های قبلی هم شمرده می‌شوند.</p>
      <div className={s.fields}>{rewardActivityKinds.map(kind => <label key={kind}>{rewardActivityLabels[kind]}
        <input name={kind} type="number" min={1} max={1000} placeholder="بدون شرط" defaultValue={row?.criteria.find(item => item.kind === kind)?.target}/>
        <small>{rewardActivityDetails[kind]}</small>
      </label>)}</div>
    </fieldset>
    <fieldset className={s.fieldset} disabled={locked}>
      <legend>تخفیف فروشگاه</legend>
      <div className={s.fields}>
        <label>نوع تخفیف<select value={discountKind} onChange={event => {
          const kind = event.target.value;
          setDiscountKind(kind === 'percentage' || kind === 'fixed' ? kind : '');
        }}>
          <option value="">بدون کد تخفیف</option><option value="percentage">درصدی</option><option value="fixed">مبلغ ثابت</option>
        </select></label>
        {discountKind && <>
          <label>{discountKind === 'percentage' ? 'درصد تخفیف' : 'مبلغ تخفیف به تومان'}<input key={discountKind} name="discountValue" type="number" min={1}
            max={discountKind === 'percentage' ? 100 : 9999999999} defaultValue={row?.discount?.kind === discountKind ? row.discount.value : undefined} required/></label>
          <label>حداقل خرید به تومان<input name="minPurchase" type="number" min={1} max={999999999999} defaultValue={row?.discount?.minPurchaseToman ?? undefined}/></label>
          {discountKind === 'percentage' && <label>سقف تخفیف به تومان<input name="maxDiscount" type="number" min={1} max={999999999999} defaultValue={row?.discount?.maxDiscountToman ?? undefined}/></label>}
        </>}
      </div>
      <p>برای هر حساب یک کد شخصی و یک‌بارمصرف صادر می‌شود.</p>
    </fieldset>
    {locked && <p>پس از صدور کد، شرط‌ها و مبلغ تخفیف ثابت می‌مانند.</p>}
    <label className={s.check}><input name="reportEnabled" type="checkbox" defaultChecked={row?.reportEnabled}/> امکان دانلود گزارش میزهای بازی</label>
    <div className={s.fields}>
      <label>شروع نمایش<input name="startsAt" type="datetime-local" defaultValue={localTime(row?.startsAt ?? null)}/></label>
      <label>پایان دسترسی<input name="endsAt" type="datetime-local" defaultValue={localTime(row?.endsAt ?? null)}/></label>
    </div>
    <label className={s.check}><input name="active" type="checkbox" defaultChecked={row?.active}/> مدال فعال</label>
    <div className={s.actions}>
      <button type="submit" disabled={busy}>{busy ? 'در حال ذخیره…' : 'ذخیرهٔ مدال'}</button>
      <button type="button" onClick={onClose} disabled={busy}>انصراف</button>
    </div>
  </form>;
}

function PublisherGoldForm({ award }: { award: Api['awardPublisherGold'] }) {
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ message: string; error: boolean }>();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    setBusy(true);
    setFeedback(undefined);
    try {
      const { awarded } = await award({ phone: String(values.get('phone')), reason: String(values.get('reason')) });
      setFeedback({ message: awarded ? 'نشان طلایی اعطا شد.' : 'این حساب قبلاً نشان طلایی شما را دریافت کرده است.', error: false });
      if (awarded) form.reset();
    } catch (cause) {
      setFeedback({ message: cause instanceof Error ? cause.message : 'اعطای نشان ناموفق بود.', error: true });
    } finally {
      setBusy(false);
    }
  }

  return <form className={s.form} onSubmit={submit}>
    <h2>اعطای نشان طلایی تولیدی</h2>
    <p>هر حساب می‌تواند یک بار نشان طلایی تولیدی شما را دریافت کند. دلیل اعطا را صاحب حساب در تالار می‌بیند.</p>
    <div className={s.fields}>
      <label>شمارهٔ موبایل حساب اونیتو<input name="phone" type="tel" dir="ltr" placeholder="09123456789"
        maxLength={32} required disabled={busy}/></label>
      <label className={s.wide}>دلیل اعطا<textarea name="reason" rows={2} maxLength={800} required disabled={busy}/></label>
    </div>
    <div className={s.actions}>
      <button type="submit" disabled={busy}>{busy ? 'در حال اعطا…' : 'اعطای نشان طلایی'}</button>
    </div>
    {feedback && <p className={feedback.error ? s.error : undefined} role={feedback.error ? 'alert' : 'status'}>{feedback.message}</p>}
  </form>;
}

export function RewardsManager({ api, admin, canManage }: { api: Api; admin: boolean; canManage: boolean }) {
  const [rows, setRows] = useState<RewardDefinition[]>();
  const [publishers, setPublishers] = useState<Array<{ id: string; nameFa: string }>>([]);
  const [form, setForm] = useState<'new' | RewardDefinition>();
  const [filter, setFilter] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const alert = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    let current = true;
    setError('');
    Promise.all([api.list(), admin ? api.publishers() : Promise.resolve([])]).then(([rows, publishers]) => {
      if (current) { setRows(rows); setPublishers(publishers); }
    }).catch(cause => {
      if (current) setError(cause instanceof Error ? cause.message : 'دریافت مدال‌ها ناموفق بود.');
    });
    return () => { current = false; };
  }, [api, admin, retry]);

  async function save(input: RewardInput) {
    if (!form || busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const saved = form === 'new' ? await api.create(input) : await api.update(form.id, input);
      setRows(previous => form === 'new' ? [saved, ...(previous ?? [])] : previous?.map(row => row.id === saved.id ? saved : row));
      if (filter && (saved.publisherId ?? 'site') !== filter) setFilter('');
      setForm(undefined);
      setNotice('مدال ذخیره شد.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'ذخیرهٔ مدال ناموفق بود.');
      requestAnimationFrame(() => alert.current?.focus());
    } finally {
      setBusy(false);
    }
  }

  const visible = rows?.filter(row => !filter || (row.publisherId ?? 'site') === filter);
  return <section className={s.manager} aria-labelledby="rewards-title">
    <header className={s.header}>
      <div><h1 id="rewards-title"><Award size={25} aria-hidden="true"/> مدال‌ها و جوایز</h1>
        <p>{admin ? 'مدال‌های عمومی اونیتو و مدال‌های ناشران را مدیریت کنید.' : 'مدال‌ها و جوایز ویژهٔ محصولات و بازی‌های ناشر خود را مدیریت کنید.'}</p></div>
      {canManage && rows && !form && <button type="button" onClick={() => { setForm('new'); setError(''); setNotice(''); }}><Plus size={17}/> مدال جدید</button>}
    </header>
    {!admin && canManage && <PublisherGoldForm award={api.awardPublisherGold}/>}
    {error && <div><p className={s.error} ref={alert} tabIndex={-1} role="alert">{error}</p>
      {!rows && <button type="button" onClick={() => setRetry(value => value + 1)}>تلاش دوباره</button>}</div>}
    {notice && <p role="status">{notice}</p>}
    {form && <RuleForm key={form === 'new' ? 'new' : form.id} row={form === 'new' ? undefined : form} publishers={publishers}
      admin={admin} busy={busy} onSave={input => void save(input)} onClose={() => { setForm(undefined); setError(''); }}/>}
    {!rows && !error && <p role="status">در حال دریافت مدال‌ها…</p>}
    {admin && rows && <label className={s.filter}>نمایش مدال‌های<select value={filter} onChange={event => setFilter(event.target.value)}>
      <option value="">همه</option><option value="site">اونیتو</option>
      {publishers.map(publisher => <option key={publisher.id} value={publisher.id}>{publisher.nameFa}</option>)}
    </select></label>}
    {visible?.length ? <div className={s.list}>{visible.map(row => <article key={row.id} className={s.row}>
      <div><h2>{row.title}</h2><p>{row.siteManaged ? 'اونیتو · ' + row.publisherName : row.publisherName ?? 'اونیتو'} · {row.active ? 'فعال' : 'غیرفعال'}</p>
        <ul>{row.criteria.map(item => <li key={item.kind}>{number.format(item.target)} {rewardActivityLabels[item.kind]}</li>)}</ul>
        {row.discount && <p>{number.format(row.discount.value)} {row.discount.kind === 'percentage' ? 'درصد تخفیف' : 'تومان تخفیف'} · {number.format(row.claimCount)} کد صادرشده · {number.format(row.usedCount)} کد مصرف‌شده</p>}
        {row.reportEnabled && <p>امکان دانلود گزارش میزها</p>}
      </div>
      {canManage && (admin || !row.siteManaged) && <button type="button" disabled={busy} onClick={() => { setForm(row); setError(''); setNotice(''); window.scrollTo({ top: 0, behavior: 'smooth' }); }}><Pencil size={15}/> ویرایش</button>}
    </article>)}</div> : visible && <p>مدالی برای نمایش وجود ندارد.</p>}
  </section>;
}
