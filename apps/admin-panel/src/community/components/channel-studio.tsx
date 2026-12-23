'use client';

import { Clapperboard, LayoutList, Pencil, Settings2 } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { post } from '@/community/lib/client';
import type { CreatorProfile, CreatorPost, CreatorPlaylist, ContentPage, ContentKind, ContentStatus } from '@/community/lib/creator-content';
import { prepareCreatorImage } from '@/community/lib/creator-image';
import { ErrorBox, Field, State, useResource } from './ui';
import { ChannelEditor } from './channel-editor';
import styles from './creator-studio.module.css';

type Workspace = ContentPage<CreatorPost> & { creators: CreatorProfile[]; creatorApproved: boolean };
const kinds: Record<ContentKind, string> = { video: 'ویدئو', article: 'نوشته', photo: 'عکس', pdf: 'PDF' };
const statuses: Record<ContentStatus, string> = { draft: 'پیش‌نویس', pending: 'در انتظار بررسی', published: 'منتشرشده', rejected: 'ردشده', archived: 'جمع‌آوری‌شده' };
const tabs = [{ id: 'content', label: 'کتابخانه محتوا', Icon: Pencil }, { id: 'videos', label: 'ویدئوها', Icon: Clapperboard },
  { id: 'playlists', label: 'پلی‌لیست‌ها', Icon: LayoutList }, { id: 'profile', label: 'تنظیمات کانال', Icon: Settings2 }] as const;
type Tab = typeof tabs[number]['id'];

function profileData(form: FormData) {
  return { name: form.get('name'), bio: form.get('bio'), avatar: String(form.get('avatar')).trim() || null,
    banner: String(form.get('banner')).trim() || null, publicProfile: form.has('publicProfile') };
}

export function ChannelStudio({ displayName, initialGame, initialEdition }: { displayName: string; initialGame?: string; initialEdition?: string }) {
  const [tab, setTab] = useState<Tab>('content');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<CreatorPost>();
  const [playlist, setPlaylist] = useState<CreatorPlaylist>();
  const [error, setError] = useState<Error | null>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [formVersion, resetForm] = useState(0);
  const workspace = useResource<Workspace>(`studio/workspace?page=${page}${tab === 'videos' || tab === 'playlists' ? '&kind=video' : ''}`);
  const games = useResource<{ slug: string; title: string }[]>(workspace.data?.creators.length ? 'studio/games' : null);
  const playlists = useResource<CreatorPlaylist[]>(tab === 'playlists' ? 'studio/playlists' : null);
  const creators = workspace.data?.creators ?? [];
  const personal = creators.find(item => !item.team);
  const ready = Boolean(creators.length || workspace.data?.creatorApproved);

  async function save(task: () => Promise<unknown>, reload: () => Promise<void>, success: string) {
    setBusy(true); setError(null); setNotice('');
    try { await task(); await reload(); setNotice(success); }
    catch (err) { setError(err as Error); }
    finally { setBusy(false); }
  }

  return <>
    <header className={styles.hero}><h1>استودیوی سازنده</h1><p>کانال، محتوا و پلی‌لیست‌هایت را مدیریت کن.</p></header>
    <ErrorBox error={error}/>
    {notice && <p className="message" role="status">{notice}</p>}
    <State {...workspace} loading={workspace.loading && !workspace.data} retry={workspace.reload}>
      {!ready ? <div className="card"><h2>دسترسی ساخت محتوا</h2><p>استودیو برای سازنده‌ها و گروه‌های تأییدشده در دسترس است.</p></div> : <>
        <div className={styles.tabs} aria-label="بخش‌های استودیو">
          {tabs.map(({ id, label, Icon }) => <button type="button" key={id} aria-pressed={tab === id} onClick={() => {
            setTab(id); setEditing(undefined); setPage(1); setError(null);
          }}><Icon size={16} aria-hidden="true"/> {label}</button>)}
        </div>
        {(!creators.length || tab === 'profile') && <section className="card">
          <h2>مشخصات کانال</h2>
          {workspace.data?.creatorApproved && <form className="form-grid" key={personal?.id} onSubmit={event => {
            event.preventDefault();
            const data = profileData(new FormData(event.currentTarget));
            void save(() => post('studio/profile', data, 'PUT'), workspace.reload, 'مشخصات کانال ذخیره شد.');
          }}>
            <ProfileFields creator={personal} displayName={displayName}/>
            <button className="primary" disabled={busy}>{personal ? 'ذخیرهٔ کانال' : 'ساخت کانال'}</button>
          </form>}
          {creators.filter(item => item.team).map(team => <details className="card" key={team.id}>
            <summary>تنظیمات گروه {team.name}</summary>
            <form className="form-grid" onSubmit={event => {
              event.preventDefault();
              const data = profileData(new FormData(event.currentTarget));
              void save(() => post('studio/profile/' + team.id, data, 'PUT'), workspace.reload, 'مشخصات گروه ذخیره شد.');
            }}>
              <ProfileFields creator={team}/>
              <button className="primary" disabled={busy}>ذخیرهٔ کانال گروه</button>
            </form>
          </details>)}
          {creators.filter(item => item.visible).map(item => <a key={item.id} href={`https://onito.ir/tools/creators/${item.id}`} target="_blank" rel="noopener noreferrer">مشاهدهٔ {item.name}</a>)}
        </section>}
        {creators.length > 0 && (tab === 'content' || tab === 'videos') && <div className={styles.columns}>
          <section className="card">
            <h2>{editing ? 'ویرایش محتوا' : tab === 'videos' ? 'ثبت ویدئو' : 'محتوای تازه'}</h2>
            {editing && <button type="button" onClick={() => setEditing(undefined)}>محتوای تازه</button>}
            <ContentForm key={editing?.id ?? `${tab}-${formVersion}`} item={editing} creators={creators} games={games.data ?? []} game={initialGame}
              edition={initialEdition} defaultKind={tab === 'videos' ? 'video' : 'article'} onSaved={status => {
                setEditing(undefined);
                resetForm(version => version + 1);
                setNotice(statuses[status]);
                void workspace.reload();
              }}/>
          </section>
          <section className="card">
            <h2>{tab === 'videos' ? 'کتابخانه ویدئو' : 'کتابخانه محتوا'}</h2>
            <div className={styles.list}>{workspace.data?.items.filter(item => tab !== 'videos' || item.kind === 'video').map(item =>
              <div key={item.id} className={styles.item}>
                <div>{item.thumbnail && <img className={styles.cover} src={item.thumbnail} alt="" referrerPolicy="no-referrer" loading="lazy"/>}
                  <h3>{item.title}</h3><small>{kinds[item.kind]} · {statuses[item.status]} · {item.gameTitle}</small>
                  {item.reason && <p>{item.reason}</p>}
                </div>
                {item.status !== 'archived' && <div className={styles.actions}>
                  <button onClick={() => setEditing(item)}>ویرایش</button>
                  <details><summary>جمع‌آوری</summary><button type="button" disabled={busy} onClick={() => void save(
                    () => post(`studio/posts/${item.id}`, null, 'DELETE'), workspace.reload, 'محتوا جمع‌آوری شد.',
                  )}>تأیید</button></details>
                </div>}
              </div>)}
              {!workspace.data?.items.some(item => tab !== 'videos' || item.kind === 'video') && <p>در این صفحه محتوایی برای نمایش نیست.</p>}
            </div>
            <Paging page={page} next={Boolean(workspace.data?.hasMore)} move={setPage}/>
          </section>
        </div>}
        {creators.length > 0 && tab === 'playlists' && <div className={styles.columns}>
          <section className="card"><h2>{playlist ? 'ویرایش پلی‌لیست' : 'پلی‌لیست تازه'}</h2>
            {playlist && <button type="button" onClick={() => setPlaylist(undefined)}>پلی‌لیست تازه</button>}
            <PlaylistForm key={playlist?.id ?? formVersion} initial={playlist} creators={creators} items={workspace.data?.items ?? []}
              busy={busy} onSave={data => void save(async () => {
                await post('studio/playlists', data, 'PUT');
                setPlaylist(undefined);
                resetForm(version => version + 1);
              }, playlists.reload, 'پلی‌لیست ذخیره شد.')}/>
            <Paging page={page} next={Boolean(workspace.data?.hasMore)} move={setPage}/>
          </section>
          <section className="card"><h2>پلی‌لیست‌های من</h2>
            <State {...playlists} retry={playlists.reload} empty={playlists.data?.length === 0}>
              {playlists.data?.map(item => <div key={item.id} className={styles.item}>
                <div><h3>{item.title}</h3><small>{item.publicPlaylist ? 'عمومی' : 'خصوصی'}</small></div>
                <div className={styles.actions}><button onClick={() => setPlaylist(item)}>ویرایش</button>
                  <details><summary>حذف</summary><button type="button" disabled={busy} onClick={() => void save(
                    () => post(`studio/playlists/${item.id}`, null, 'DELETE'), playlists.reload, 'پلی‌لیست حذف شد.',
                  )}>تأیید حذف</button></details>
                </div>
              </div>)}
            </State>
          </section>
        </div>}
      </>}
    </State>
  </>;
}

function ProfileFields({ creator, displayName }: { creator?: CreatorProfile; displayName?: string }) {
  return <>
    <Field label="نام کانال"><input name="name" required minLength={2} maxLength={80} defaultValue={creator?.name ?? displayName}/></Field>
    <Field label="معرفی"><textarea name="bio" maxLength={600} defaultValue={creator?.bio}/></Field>
    <Field label="آدرس تصویر پروفایل"><input type="url" name="avatar" dir="ltr" maxLength={2048} defaultValue={creator?.avatar ?? ''}/></Field>
    <Field label="آدرس تصویر بنر"><input type="url" name="banner" dir="ltr" maxLength={2048} defaultValue={creator?.banner ?? ''}/></Field>
    <label><input type="checkbox" name="publicProfile" defaultChecked={creator?.publicProfile ?? true}/> نمایش عمومی کانال</label>
  </>;
}

function Paging({ page, next, move }: { page: number; next: boolean; move: (n: number) => void }) {
  if (page === 1 && !next) return null;
  return <div className="pager"><button type="button" disabled={page === 1} onClick={() => move(page - 1)}>محتوای قبلی</button>
    <button type="button" disabled={!next} onClick={() => move(page + 1)}>محتوای بعدی</button></div>;
}

function ContentForm({ item, creators, games, game, edition, defaultKind, onSaved }: {
  item?: CreatorPost; creators: CreatorProfile[]; games: { slug: string; title: string }[]; game?: string;
  edition?: string; defaultKind: ContentKind; onSaved: (status: ContentStatus) => void;
}) {
  const [kind, setKind] = useState(item?.kind ?? defaultKind);
  const [chosenGame, setGame] = useState(item?.game ?? game ?? '');
  const [selectedEdition, setEdition] = useState(item?.editionId ?? edition ?? '');
  const [body, setBody] = useState(item?.body ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const id = useRef(item?.id);
  const editions = useResource<{ id: string; name: string }[]>(chosenGame ? `studio/games/${chosenGame}/editions` : null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const action = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value');
    const form = new FormData(event.currentTarget);
    const file = form.get('photo');
    setBusy(true); setError(null);
    try {
      const image = kind === 'photo' ? file instanceof File && file.size ? await prepareCreatorImage(file) : item?.image ?? null : null;
      if (kind === 'photo' && !image) throw Error('عکس را انتخاب کن.');
      if (!id.current) id.current = crypto.randomUUID();
      const data = await post<{ status: ContentStatus }>('studio/posts', {
        id: id.current, revision: item?.revision, creatorId: form.get('creatorId'), title: form.get('title'), body,
        language: form.get('language'), kind, game: chosenGame, editionId: selectedEdition || null, image,
        url: ['video','pdf'].includes(kind) ? String(form.get('url')).trim() : null,
        thumbnail: String(form.get('thumbnail') ?? '').trim() || null,
        durationMinutes: kind === 'video' && form.get('duration') ? Number(form.get('duration')) : null,
        draft: action === 'draft',
      });
      id.current = undefined;
      onSaved(data.status);
    } catch (err) { setError(err as Error); }
    finally { setBusy(false); }
  }
  return <form className="form-grid" onSubmit={submit}>
    <Field label="کانال"><select name="creatorId" defaultValue={item?.creatorId} disabled={Boolean(item)} required>
      {creators.map(creator => <option key={creator.id} value={creator.id}>{creator.name}</option>)}
    </select>{item && <input type="hidden" name="creatorId" value={item.creatorId}/>}</Field>
    <Field label="بازی"><select required value={chosenGame} onChange={event => { setGame(event.target.value); setEdition(''); }}>
      <option value="">انتخاب بازی</option>{games.map(game => <option key={game.slug} value={game.slug}>{game.title}</option>)}
    </select></Field>
    {Boolean(editions.data?.length) && <Field label="چاپ مرتبط"><select value={selectedEdition} onChange={event => setEdition(event.target.value)}>
      <option value="">همهٔ چاپ‌ها</option>{editions.data?.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
    </select></Field>}
    <Field label="عنوان"><input name="title" required minLength={3} maxLength={120} defaultValue={item?.title}/></Field>
    <Field label="نوع محتوا"><select value={kind} onChange={event => setKind(event.target.value as ContentKind)}>
      {Object.entries(kinds).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </select></Field>
    <Field label="زبان"><input name="language" required minLength={2} maxLength={40} defaultValue={item?.language ?? 'فارسی'}/></Field>
    {['video','pdf'].includes(kind) && <Field label="نشانی منبع"><input type="url" required name="url" dir="ltr" defaultValue={item?.url ?? ''}/></Field>}
    {kind === 'video' && <Field label="مدت ویدئو به دقیقه"><input type="number" name="duration" min={1} max={1440} defaultValue={item?.durationMinutes ?? undefined}/></Field>}
    {kind === 'photo' && <Field label="تصویر"><input type="file" name="photo" accept="image/jpeg,image/png,image/webp" required={!item?.image}/></Field>}
    {kind !== 'photo' && <Field label="نشانی تصویر بندانگشتی"><input type="url" name="thumbnail" dir="ltr" defaultValue={item?.thumbnail ?? ''}/></Field>}
    <ChannelEditor value={body} onChange={setBody}/>
    <ErrorBox error={error}/>
    <div className={styles.actions}>
      <button className="primary" disabled={busy || editions.loading || games.length === 0} type="submit" value="publish">ارسال برای انتشار</button>
      <button disabled={busy || editions.loading || games.length === 0} type="submit" value="draft">ذخیرهٔ پیش‌نویس</button>
    </div>
  </form>;
}

function PlaylistForm({ initial, creators, items, busy, onSave }: {
  initial?: CreatorPlaylist; creators: CreatorProfile[]; items: CreatorPost[]; busy: boolean; onSave: (value: CreatorPlaylist) => void;
}) {
  const [creator, setCreator] = useState(initial?.creatorId ?? creators[0].id);
  const [ids, setIds] = useState(initial?.postIds ?? []);
  const [names, setNames] = useState<Record<string, string>>({});
  const id = useRef(initial?.id);
  const available = items.filter(item => item.creatorId === creator && item.kind === 'video' && item.status !== 'archived');
  function reorder(index: number, shift: number) {
    const next = [...ids];
    [next[index], next[index + shift]] = [next[index + shift], next[index]];
    setIds(next);
  }
  return <form className="form-grid" onSubmit={event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (!id.current) id.current = crypto.randomUUID();
    onSave({ id: id.current, creatorId: creator, title: String(form.get('title')), description: String(form.get('description')),
      postIds: ids, publicPlaylist: form.has('public') });
  }}>
    <Field label="کانال"><select disabled={Boolean(initial)} value={creator} onChange={event => { setCreator(event.target.value); setIds([]); }}>
      {creators.map(creator => <option key={creator.id} value={creator.id}>{creator.name}</option>)}
    </select></Field>
    <Field label="نام پلی‌لیست"><input name="title" required minLength={2} maxLength={100} defaultValue={initial?.title}/></Field>
    <Field label="توضیح"><textarea name="description" maxLength={800} defaultValue={initial?.description}/></Field>
    <fieldset><legend>افزودن از ویدئوهای این صفحه</legend>
      {available.filter(item => !ids.includes(item.id)).map(item => <button type="button" key={item.id} disabled={ids.length >= 30} onClick={() => {
        setIds([...ids, item.id]); setNames({ ...names, [item.id]: item.title });
      }}>افزودن {item.title}</button>)}
    </fieldset>
    {ids.length > 0 && <ol>{ids.map((id, index) => <li key={id} className={styles.actions}>
      {available.find(item => item.id === id)?.title ?? names[id] ?? 'ویدئوی انتخاب‌شده'}
      <button type="button" disabled={index === 0} onClick={() => reorder(index, -1)}>بالاتر</button>
      <button type="button" disabled={index + 1 === ids.length} onClick={() => reorder(index, 1)}>پایین‌تر</button>
      <button type="button" onClick={() => setIds(ids.filter(item => item !== id))}>برداشتن</button>
    </li>)}</ol>}
    <label><input type="checkbox" name="public" defaultChecked={initial?.publicPlaylist}/> نمایش در صفحهٔ عمومی کانال</label>
    <button className="primary" disabled={busy}>ذخیرهٔ پلی‌لیست</button>
  </form>;
}
