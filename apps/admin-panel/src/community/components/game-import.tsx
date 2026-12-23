'use client';

import Link from '../community-link';
import { useRef, useState, type FormEvent } from 'react';
import { ArrowRight, Upload } from 'lucide-react';
import { can, fa, post, type Me } from '@/community/lib/client';
import { getGameCoverCandidates, importGameCover, storeGameImage } from '@/community/lib/game-cover-import';
import type { GameCover } from '@/community/lib/game-covers';
import { BggGamePicker } from './bgg-game-picker';
import { Title } from './sections';
import { ErrorBox, Field } from './ui';

type ImportResult = {
  created: number;
  restored?: number;
  skipped: { slug: string; reason: 'slug' | 'bggId' }[];
  withoutCover: string[];
  unresolvedProducts?: { slug: string; edition: string; productSlug: string }[];
};
type GameDraft = {
  title: string;
  slug: string;
  bggId?: number;
  cover?: string;
  sources?: GameCover['source'][];
  images?: { url: string; alt: string }[];
  seo?: { image?: string };
};

const maxJsonBytes = 1024 * 1024;

function parseGames(input: string): GameDraft[] {
  let games: unknown;
  const clean = input.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1');
  try {
    games = JSON.parse(clean);
  } catch {
    throw Error('ساختار فایل JSON معتبر نیست.');
  }
  if (!Array.isArray(games) || games.length === 0 || games.length > 1000) throw Error('JSON باید آرایه‌ای از ۱ تا ۱۰۰۰ بازی باشد.');
  for (const [index, game] of games.entries()) {
    const row = fa(index + 1);
    if (typeof game?.title !== 'string' || !game.title.trim() || typeof game.slug !== 'string' ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(game.slug) || game.slug.length > 80) {
      throw Error(`عنوان یا شناسهٔ بازی در ردیف ${row} معتبر نیست.`);
    }
    if ((game.cover !== undefined && typeof game.cover !== 'string') ||
      (game.images !== undefined && (!Array.isArray(game.images) || game.images.length > 20 ||
        game.images.some((image: unknown) => !image || typeof image !== 'object' || !('url' in image) ||
          typeof image.url !== 'string' || !image.url)))) {
      throw Error(`نشانی تصاویر در ردیف ${row} معتبر نیست.`);
    }
  }
  return games;
}

export function GameImport({ me }: { me: Me }) {
  const [input, setInput] = useState('');
  const [fileName, setFileName] = useState('');
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const retry = useRef<{ id: string; images: Map<string, string>; payload?: GameDraft[] } | null>(null);

  function changeInput(value: string) {
    setInput(value);
    setError(null);
    setResult(null);
    retry.current = null;
  }

  async function select(file?: File) {
    setError(null);
    if (!file) return;
    setBusy(true);
    try {
      if (file.size >= maxJsonBytes) throw Error('فایل باید کمتر از یک مگابایت باشد.');
      const text = await file.text();
      parseGames(text);
      changeInput(text);
      setFileName(file.name);
    } catch (error) {
      setError(error as Error);
    } finally {
      setBusy(false);
    }
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!input.trim()) return;
    const form = event.currentTarget;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      if (new Blob([input]).size >= maxJsonBytes) throw Error('اندازهٔ ورودی از یک مگابایت بیشتر است.');
      const attempt: NonNullable<typeof retry.current> = retry.current ??= { id: crypto.randomUUID(), images: new Map() };
      const games = attempt.payload ?? parseGames(input);
      const initialBody = { requestId: attempt.id, games };
      if (new Blob([JSON.stringify(initialBody)]).size > maxJsonBytes) throw Error('اندازهٔ داده از یک مگابایت بیشتر است.');

      if (!attempt.payload) {
        const ids = [...new Set(games.flatMap(game => !game.cover && game.bggId && Number.isInteger(game.bggId) && game.bggId>0 && game.bggId<=99999999 ? [game.bggId] : []))];
        setProgress('جست‌وجوی جلد برای بازی‌های بدون تصویر…');
        const candidates = ids.length ? await getGameCoverCandidates(ids).catch(() => ({} as Record<number, GameCover>)) : {};
        const storeImage = (url: string) => storeGameImage(url, attempt.images);

        for (const [index, game] of games.entries()) {
          setProgress(`آماده‌سازی تصاویر بازی ${fa(index + 1)} از ${fa(games.length)}`);
          try {
            if (game.cover) game.cover = await storeImage(game.cover);
            else if (game.bggId && candidates[game.bggId]) {
              const cover = await importGameCover(game, candidates[game.bggId], attempt.images).catch(() => null);
              if (cover) Object.assign(game, cover);
            }
            for (const image of game.images ?? []) image.url = await storeImage(image.url);
            if (game.seo?.image) game.seo.image = await storeImage(game.seo.image);
          } catch (error) {
            throw Error(`تصاویر «${game.title}» · ${(error as Error).message}`);
          }
        }
        if (new Blob([JSON.stringify(initialBody)]).size > maxJsonBytes) throw Error('اندازهٔ داده پس از افزودن تصاویر از یک مگابایت بیشتر است.');
        attempt.payload=games;
      }
      setProgress('در حال ثبت پیش‌نویس‌ها…');
      const submitted = await post<Omit<ImportResult, 'withoutCover'>>('games/import', { requestId: attempt.id, games });
      const skipped = new Set(submitted.skipped.map(game => game.slug));
      setResult({ ...submitted, withoutCover: games.filter(game => !game.cover && !skipped.has(game.slug)).map(game => game.title) });
      setInput('');
      setFileName('');
      retry.current = null;
      form.reset();
    } catch (error) {
      setError(error as Error);
    } finally {
      setProgress('');
      setBusy(false);
    }
  }
  return <>
    <Title title="ورود گروهی بازی‌ها" description="بازی‌های جدید به‌صورت پیش‌نویس ثبت می‌شوند. ورود دوبارهٔ بازی آرشیوشده، شناسنامه‌اش را به‌روز می‌کند و آن را با چاپ‌ها و ارتباط‌های قبلی به پیش‌نویس برمی‌گرداند.">
      <Link className="button" href="/games"><ArrowRight size={17}/> بانک بازی‌ها</Link>
    </Title>
    <BggGamePicker canUpload={can(me,'community.bgg.manage')}/>
    <form className="card" onSubmit={save} aria-busy={busy}>
      <h2>ثبت خروجی JSON و تبدیل تصاویر</h2>
      <Field label="فایل فهرست بازی‌ها" hint="JSON، حداکثر ۱۰۰۰ بازی و یک مگابایت">
        <input type="file" accept=".json,application/json" disabled={busy} onChange={event => void select(event.target.files?.[0])}/>
      </Field>
      <Field label="یا متن JSON را اینجا جای‌گذاری کنید">
        <textarea dir="ltr" rows={8} value={input} disabled={busy} onChange={event => { changeInput(event.target.value); setFileName(''); }}/>
      </Field>
      <p className="muted">برای بازی بدون جلد، پنل با شناسهٔ BGG دنبال تصویر تأییدشده می‌گردد. تصاویر هنگام ثبت روی سرور به AVIF تبدیل می‌شوند.</p>
      <details><summary>نمونهٔ ساختار فایل</summary><pre dir="ltr">{JSON.stringify([{
        slug: 'example-game', title: 'نام بازی', titleEn: 'Example game', bggId: 12345,
        editions: [{ name: 'چاپ فارسی', language: 'فارسی' }],
      }], null, 2)}</pre></details>
      {fileName && <p><bdi>{fileName}</bdi></p>}
      {progress && <p role="status">{progress}</p>}
      <ErrorBox error={error}/>
      <div className="actions"><button type="submit" className="primary" disabled={!input.trim() || busy}><Upload size={17}/>{busy ? 'در حال پردازش…' : 'ایجاد پیش‌نویس‌ها'}</button></div>
    </form>
    {result && <section className="card"><h2>نتیجهٔ ورود</h2>
      <p role="status">{fa(result.created)} پیش‌نویس ایجاد شد. {!!result.restored && `${fa(result.restored)} بازی از آرشیو به پیش‌نویس برگشت. `}{fa(result.skipped.length)} ردیف تکراری بود.</p>
      {result.withoutCover.length>0&&<details><summary>{fa(result.withoutCover.length)} بازی بدون جلد ثبت شد</summary><ul>{result.withoutCover.map((title,index)=><li key={index}>{title}</li>)}</ul></details>}
      {!!result.unresolvedProducts?.length && <details><summary>{fa(result.unresolvedProducts.length)} نسخه با پیوند فروشگاه نیازمند بازبینی</summary>
        <p>این نسخه‌ها ثبت شدند. شناسهٔ پیشنهادی محصول پیدا نشد یا برای چاپ دیگری از همان بازی استفاده شده بود.</p>
        <ul>{result.unresolvedProducts.map(({ slug, edition, productSlug }, index) => <li key={index}>
          {edition} · <bdi>{slug}</bdi> · <bdi>{productSlug}</bdi>
        </li>)}</ul>
      </details>}
      {result.skipped.length > 0 && <details><summary>ردیف‌های تکراری</summary><ul>{result.skipped.map((row, index) => <li key={index}>
        <bdi>{row.slug}</bdi> · {row.reason === 'slug' ? 'شناسهٔ بازی تکراری است' : 'شناسهٔ BGG تکراری است'}
      </li>)}</ul></details>}
      <Link className="text-link" href="/games">بازگشت به بانک بازی‌ها</Link>
    </section>}
  </>;
}
