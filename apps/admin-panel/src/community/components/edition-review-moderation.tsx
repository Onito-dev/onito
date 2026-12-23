'use client';

import { useState } from 'react';
import { date, fa, post } from '@/community/lib/client';
import { ErrorBox, Field, Pager, State, statuses, useResource, type PageResult } from './ui';

type Status = 'pending' | 'approved' | 'rejected';
type EditionReview = {
  editionId: string;
  editionName: string;
  userId: string;
  author: string;
  body: string;
  images: string[];
  updatedAt: string;
  revision: number;
};

export function EditionReviewModeration({ gameId }: { gameId: string }) {
  const [status, setStatus] = useState<Status>('pending');
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [notice, setNotice] = useState('');
  const path = `games/${gameId}/edition-reviews`;
  const reviews = useResource<PageResult<EditionReview>>(`${path}?page=${page}&status=${status}`);

  async function moderate(review: EditionReview, decision: Exclude<Status, 'pending'>) {
    setBusy(true);
    setError(null);
    setNotice('');
    try {
      await post(`${path}/${review.editionId}/${review.userId}`, { status: decision, revision: review.revision }, 'PATCH');
      setNotice(decision === 'approved' ? 'نقد تأیید شد.' : 'نقد رد شد.');
      if (page > 1 && reviews.data?.data.length === 1) setPage(page - 1);
      else await reviews.reload();
    } catch (error) {
      setError(error as Error);
      await reviews.reload();
    } finally {
      setBusy(false);
    }
  }

  return <section className="card">
    <h2>بررسی نقدهای نسخه‌ها</h2>
    <Field label="وضعیت نقد">
      <select value={status} disabled={busy} onChange={event => {
        setStatus(event.target.value as Status);
        setPage(1);
        setError(null);
        setNotice('');
      }}>
        {(['pending', 'approved', 'rejected'] as const).map(value => <option value={value} key={value}>{statuses[value]}</option>)}
      </select>
    </Field>
    <ErrorBox error={error}/>
    {notice && <p className="message success" role="status">{notice}</p>}
    <State {...reviews} empty={!reviews.data?.data.length} retry={reviews.reload}>
      {reviews.data?.data.map(review => <article className="editor-block" key={`${review.editionId}:${review.userId}`}>
        <h3>{review.editionName}</h3>
        <p className="muted">{review.author} · {date(review.updatedAt)}</p>
        <p className="edition-review-body">{review.body}</p>
        <div className="edition-review-photos">{review.images.map((image, index) => <img key={index} src={image} alt={`تصویر ${fa(index + 1)} نقد`} loading="lazy"/>)}</div>
        <div className="actions">
          {status !== 'approved' && <button type="button" className="primary" disabled={busy} onClick={() => void moderate(review, 'approved')}>تأیید نقد</button>}
          {status !== 'rejected' && <button type="button" disabled={busy} onClick={() => void moderate(review, 'rejected')}>{status === 'approved' ? 'خارج کردن از انتشار' : 'رد نقد'}</button>}
        </div>
      </article>)}
    </State>
    {!reviews.loading && reviews.data && (reviews.data.totalPages > 1 || page > 1) && <fieldset disabled={busy}>
      <Pager page={page} total={reviews.data.total} totalPages={reviews.data.totalPages} onChange={setPage}/>
    </fieldset>}
  </section>;
}
