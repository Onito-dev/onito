'use client';

import { useState, type FormEvent } from 'react';
import { post } from '@/community/lib/client';
import type { ContentPage, ContentStatus, CreatorPost, CreatorProfile } from '@/community/lib/creator-content';
import { ErrorBox, Field, State, useResource } from './ui';

type Team = CreatorProfile & { members: string[] };
const labels: Record<Exclude<ContentStatus, 'draft'>, string> = {
  pending: 'در انتظار بررسی', published: 'منتشرشده', rejected: 'ردشده', archived: 'جمع‌آوری‌شده',
};
const kinds = { video: 'ویدئو', pdf: 'PDF', photo: 'عکس', article: 'نوشته' };

function profileData(form: FormData) {
  return { name: form.get('name'), bio: form.get('bio'), avatar: String(form.get('avatar')).trim() || null,
    banner: String(form.get('banner')).trim() || null, publicProfile: form.get('publicProfile') === 'on' };
}

export function CreatorsAdmin() {
  const [status, setStatus] = useState<Exclude<ContentStatus, 'draft'>>('pending');
  const [page, setPage] = useState(1);
  const queue = useResource<ContentPage<CreatorPost>>(`creators/queue?status=${status}&page=${page}`);
  const teams = useResource<Team[]>('creators/teams');
  const [game, setGame] = useState('');
  const [commentPage, setCommentPage] = useState(1);
  const comments = useResource<ContentPage<{ id: string; body: string; author: string; hidden: boolean }>>(
    game ? 'creators/game-comments/' + encodeURIComponent(game) + '?page=' + commentPage : null);
  const [error, setError] = useState<Error | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function mutate(task: () => Promise<unknown>, reload: () => Promise<void>, message: string) {
    setBusy(true); setError(null); setMessage('');
    try { await task(); await reload(); setMessage(message); }
    catch (err) { setError(err as Error); }
    finally { setBusy(false); }
  }

  function createTeam(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    void mutate(async () => {
      await post('creators/teams', { ...profileData(form), memberId: form.get('memberId') });
      element.reset();
    }, teams.reload, 'پیج گروه ساخته شد.');
  }

  return <>
    <div className="page-heading"><h1>سازنده‌ها و محتوای بازی‌ها</h1><p>محتوا را بررسی کن و پیج گروه‌های همکار را مدیریت کن.</p></div>
    <ErrorBox error={error}/>
    {message && <p className="message" role="status">{message}</p>}
    <section className="card">
      <h2>دسترسی سازنده‌ها</h2>
      <form className="form-grid" onSubmit={event => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const user = String(form.get('user')).trim();
        const value = form.get('decision') === 'enable';
        void mutate(() => post('creators/approval/' + encodeURIComponent(user), { value }, 'PUT'), queue.reload,
          value ? 'دسترسی ساخت کانال فعال شد.' : 'دسترسی کانال لغو شد.');
      }}>
        <Field label="شناسهٔ حساب اونیتو"><input required name="user" dir="ltr" pattern="[a-fA-F0-9-]{36}"/></Field>
        <Field label="دسترسی"><select name="decision"><option value="enable">تأیید سازنده</option><option value="disable">لغو تأیید</option></select></Field>
        <button className="primary" disabled={busy}>ثبت دسترسی</button>
      </form>
    </section>
    <section className="card">
      <h2>بررسی محتوا</h2>
      <Field label="وضعیت"><select value={status} onChange={event => { setStatus(event.target.value as Exclude<ContentStatus, 'draft'>); setPage(1); }}>
        {Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></Field>
      <State {...queue} empty={queue.data?.items.length === 0} retry={queue.reload}>
        {queue.data?.items.map(item => <div className="card" key={`${item.id}:${item.revision}`}>
          <h3>{item.title}</h3>
          <p>{item.creatorName} · {item.gameTitle}{item.editionName && ` · ${item.editionName}`} · {kinds[item.kind]} · {item.language}</p>
          {item.body && <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{item.body}</p>}
          {item.image && <img src={item.image} alt={item.title} loading="lazy" style={{ maxWidth: 'min(100%, 340px)' }}/>}
          {item.url && <a href={item.url} target="_blank" rel="noopener noreferrer">باز کردن منبع</a>}
          {item.reason && <p>{item.reason}</p>}
          <form className="form-grid" onSubmit={event => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const decision = String(form.get('decision'));
            void mutate(() => post(`creators/posts/${item.id}`, {
              revision: item.revision, status: decision, featured: decision === 'published' && form.get('featured') === 'on',
              reason: form.get('reason'),
            }, 'PATCH'), queue.reload, 'تصمیم ثبت شد.');
          }}>
            <Field label="تصمیم"><select name="decision" defaultValue="published">
              <option value="published">انتشار</option><option value="rejected">رد</option><option value="archived">آرشیو</option>
            </select></Field>
            <Field label="دلیل رد یا یادداشت"><input name="reason" maxLength={500}/></Field>
            <label><input type="checkbox" name="featured" defaultChecked={item.featured}/> راهنمای منتخب اونیتو</label>
            <button className="primary" disabled={busy}>ثبت تصمیم</button>
          </form>
          <form onSubmit={event => {
            event.preventDefault();
            const value = new FormData(event.currentTarget).get('trusted') === 'true';
            void mutate(() => post(`creators/${item.creatorId}/trusted`, { value }, 'PUT'), queue.reload, 'دسترسی انتشار سازنده ذخیره شد.');
          }}>
            <Field label="دسترسی انتشار این سازنده"><select name="trusted"><option value="false">با بررسی تحریریه</option><option value="true">انتشار مستقیم</option></select></Field>
            <button disabled={busy}>اعمال دسترسی</button>
          </form>
        </div>)}
      </State>
      {(page > 1 || queue.data?.hasMore) && <div className="pager">
        <button disabled={page === 1} onClick={() => setPage(page - 1)}>قبلی</button>
        <span>صفحهٔ {page.toLocaleString('fa-IR')}</span>
        <button disabled={!queue.data?.hasMore} onClick={() => setPage(page + 1)}>بعدی</button>
      </div>}
    </section>
    <section className="card">
      <h2>گروه‌های همکار</h2>
      <form className="form-grid" onSubmit={createTeam}>
        <TeamFields/>
        <Field label="شناسهٔ حساب اولین عضو"><input name="memberId" required dir="ltr" maxLength={36}/></Field>
        <button className="primary" disabled={busy}>ساخت گروه</button>
      </form>
      <State {...teams} empty={teams.data?.length === 0} retry={teams.reload}>
        {teams.data?.map(team => <details className="card" key={team.id}>
          <summary>{team.name}</summary>
          <form className="form-grid" onSubmit={event => {
            event.preventDefault();
            const data = profileData(new FormData(event.currentTarget));
            void mutate(() => post(`creators/teams/${team.id}`, data, 'PUT'), teams.reload, 'مشخصات گروه ذخیره شد.');
          }}>
            <TeamFields team={team}/>
            <button className="primary" disabled={busy}>ذخیرهٔ گروه</button>
          </form>
          <button type="button" disabled={busy} onClick={() => void mutate(
            () => post(`creators/${team.id}/trusted`, { value: !team.trusted }, 'PUT'), teams.reload, 'دسترسی انتشار گروه ذخیره شد.',
          )}>{team.trusted ? 'بازگشت به انتشار با بررسی' : 'فعال‌کردن انتشار مستقیم'}</button>
          <ul>{team.members.map(member => <li key={member}><bdi>{member}</bdi> <button type="button" disabled={busy}
            onClick={() => void mutate(() => post(`creators/teams/${team.id}/members/${member}`, { value: false }, 'PUT'), teams.reload, 'عضو از گروه خارج شد.')}>حذف عضو</button></li>)}</ul>
          <form className="form-grid" onSubmit={event => {
            event.preventDefault();
            const element = event.currentTarget;
            const id = String(new FormData(element).get('member')).trim();
            void mutate(async () => {
              await post(`creators/teams/${team.id}/members/${encodeURIComponent(id)}`, { value: true }, 'PUT'); element.reset();
            }, teams.reload, 'عضو به گروه اضافه شد.');
          }}>
            <Field label="شناسهٔ حساب عضو جدید"><input name="member" required dir="ltr" maxLength={36}/></Field>
            <button disabled={busy}>افزودن عضو</button>
          </form>
        </details>)}
      </State>
    </section>
    <section className="card">
      <h2>نقدهای بازیکنان</h2>
      <form className="form-grid" onSubmit={event => {
        event.preventDefault();
        const slug = String(new FormData(event.currentTarget).get('game')).trim();
        if (slug === game && commentPage === 1) void comments.reload();
        setGame(slug); setCommentPage(1);
      }}>
        <Field label="نامک بازی"><input name="game" required dir="ltr" maxLength={80} pattern="[a-z0-9]+(-[a-z0-9]+)*"/></Field>
        <button>نمایش نقدها</button>
      </form>
      {game && <State {...comments} empty={comments.data?.items.length === 0} retry={comments.reload}>
        {comments.data?.items.map(item => <article className="card" key={item.id}>
          <h3>{item.author}</h3><p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{item.body}</p>
          <button disabled={busy} onClick={() => void mutate(
            () => post('creators/comments/' + item.id, { value: !item.hidden }, 'PUT'), comments.reload, 'وضعیت نمایش نقد ذخیره شد.',
          )}>{item.hidden ? 'نمایش عمومی' : 'پنهان‌کردن نقد'}</button>
        </article>)}
        {(commentPage > 1 || comments.data?.hasMore) && <div className="pager">
          <button disabled={commentPage === 1} onClick={() => setCommentPage(commentPage - 1)}>قبلی</button>
          <button disabled={!comments.data?.hasMore} onClick={() => setCommentPage(commentPage + 1)}>بعدی</button>
        </div>}
      </State>}
    </section>
  </>;
}

function TeamFields({ team }: { team?: Team }) {
  return <>
    <Field label="نام گروه"><input name="name" defaultValue={team?.name} required minLength={2} maxLength={80}/></Field>
    <Field label="معرفی"><textarea name="bio" defaultValue={team?.bio} maxLength={600}/></Field>
    <Field label="لینک لوگو"><input name="avatar" type="url" dir="ltr" defaultValue={team?.avatar ?? ''} maxLength={2048}/></Field>
    <Field label="لینک بنر"><input name="banner" type="url" dir="ltr" defaultValue={team?.banner ?? ''} maxLength={2048}/></Field>
    <label><input type="checkbox" name="publicProfile" defaultChecked={team?.publicProfile ?? true}/> نمایش عمومی پیج</label>
  </>;
}
