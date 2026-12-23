'use client';
import Link from '../community-link';
import { useEffect,useRef,useState } from 'react';
import { Plus,ArrowRight,Eye,Save,Trash2,Upload } from 'lucide-react';
import { ApiError,can,fa,date,post,type Me } from '@/community/lib/client';
import { getGameCoverCandidates, importGameCover, storeGameImage } from '@/community/lib/game-cover-import';
import { Title } from './sections';
import { EditionReviewModeration } from './edition-review-moderation';
import { useResource,State,ErrorBox,Field,Filters,Pager,statuses,type PageResult } from './ui';
type Data=Record<string,any>;
type Doc={id:string;kind:string;slug:string;status:string;revision:number;data:Data;publishedData:Data|null;updatedAt:string;publishAt:string|null;editions:Edition[];products:ProductLink[];bggRating?:{rank:number|null;average:number|null;weighted:number|null;votes:number;importedAt:string}};
const editionNoteLabels = { strengths: 'نقاط قوت', weaknesses: 'نقاط ضعف', fixedBugs: 'باگ‌های رفع‌شده' };
type EditionNote = keyof typeof editionNoteLabels;
type Edition={id:string;name:string;producerName?:string|null;language:string;publisherId:string|null;year:number|null} & Partial<Record<EditionNote, string[]>>;
type ProductLink={productId:string;editionId:string|null};
type GameRemovalResult={games:{id:string;status:'archived'|'deleted'}[]};
const docStatuses=Object.fromEntries(['draft','review','scheduled','published','archived'].map(k=>[k,statuses[k]]));
const area=(kind:string)=>kind==='game'?'games':'articles';
export function Documents({kind,me}:{kind:'game'|'article';me:Me}){
 const isGameBank=kind==='game', write=can(me,`community.${area(kind)}.write`), publish=can(me,'community.games.publish');
 const [page,setPage]=useState(1),[status,setStatus]=useState(''),[q,setQ]=useState('');
 const r=useResource<PageResult<Doc>>(`documents/${kind}?${new URLSearchParams({page:String(page),q,...(status?{status}:{})})}`);
 const [selectedIds,setSelectedIds]=useState<string[]>([]);
 const [removal,setRemoval]=useState<{games:Doc[];requestId:string}|null>(null);
 const [removing,setRemoving]=useState(false),[removeError,setRemoveError]=useState<Error|null>(null),[removeSuccess,setRemoveSuccess]=useState('');
 const canRemove=(row:Doc)=>isGameBank&&write&&row.status!=='archived'&&(publish||(!row.publishedData&&!['published','scheduled'].includes(row.status)));
 const rows=r.data?.data ?? [];
 const selectableRows=rows.filter(canRemove);
 const selectedRows=selectableRows.filter(row=>selectedIds.includes(row.id));
 const allSelected=selectedRows.length>0 && selectedRows.length===selectableRows.length;
 const showSelection=isGameBank&&write&&status!=='archived';

 function confirmRemoval(games:Doc[]) {
  setRemoveSuccess('');
  setRemoveError(null);
  setRemoval({games,requestId:crypto.randomUUID()});
 }

 async function removeGames() {
  if (!removal || removing) return;
  const {games,requestId}=removal;
  setRemoving(true);
  setRemoveError(null);
  try {
   const result=await post<GameRemovalResult>('games/remove',{requestId,games:games.map(({id,revision})=>({id,revision}))});
   setRemoval(null);
   const removedIds=new Set(result.games.map(game=>game.id));
   setSelectedIds(ids=>ids.filter(id=>!removedIds.has(id)));
   const deleted=result.games.filter(game=>game.status==='deleted').length;
   const archived=result.games.length-deleted;
   setRemoveSuccess(games.length===1
    ? `«${games[0].data.title}» ${deleted?'حذف':'آرشیو'} شد.`
    : [deleted?`${fa(deleted)} بازی حذف شد.`:'',archived?`${fa(archived)} بازی آرشیو شد.`:''].filter(Boolean).join(' '));
   if (page>1 && page===r.data?.totalPages && rows.every(row=>removedIds.has(row.id))) {
    setSelectedIds([]);
    setPage(page-1);
   }
   else await r.reload();
  } catch(e) {
   const error=e as Error;
   if(error instanceof ApiError && error.status===409) {
    setRemoval(null);
    setSelectedIds([]);
    await r.reload();
   }
   setRemoveError(error);
  } finally {
   setRemoving(false);
  }
 }

 return<><Title title={isGameBank?'بانک بازی‌ها':'تحریریه و محتوا'} description={isGameBank?'شناسنامهٔ مستقل بازی، چاپ‌ها و اتصال به محصولات واقعی.':'مقاله، معرفی، آموزش و راهنما؛ از پیش‌نویس تا انتشار.'}>{write&&<div className="actions">{isGameBank&&<Link className="button" href="/games/import"><Upload size={17}/>ورود گروهی</Link>}<Link className="button primary" href={`/${area(kind)}/new`}><Plus size={17}/>{isGameBank?'افزودن بازی':'نوشتهٔ جدید'}</Link></div>}</Title>
 <Filters status={status} statuses={docStatuses} defaultStatusLabel={isGameBank?'همه به‌جز آرشیو':undefined}
  onStatus={v=>{setStatus(v);setPage(1);setSelectedIds([]);}} onSearch={v=>{setQ(v);setPage(1);setSelectedIds([]);}}/>
 {!removal&&<ErrorBox error={removeError}/>}
 {removeSuccess&&<p className="message success" role="status">{removeSuccess}</p>}
 <State {...r} empty={!rows.length} retry={r.reload}>
  {showSelection&&<div className="actions game-bulk-actions">
   <button type="button" disabled={removing||!selectedRows.length} onClick={()=>confirmRemoval(selectedRows)}>
    <Trash2 size={16} aria-hidden="true"/>حذف انتخاب‌شده‌ها
   </button>
   <span className="muted" aria-live="polite">{selectedRows.length>0&&`${fa(selectedRows.length)} بازی انتخاب شده`}</span>
  </div>}
  <div className="table-wrap"><table>
   <thead><tr>
    {showSelection&&<th scope="col" className="game-selection-cell"><label className="checkbox game-selection">
     <input type="checkbox" aria-label="انتخاب همهٔ بازی‌های قابل حذف این صفحه" checked={allSelected}
      disabled={removing||!selectableRows.length} ref={input=>{if(input)input.indeterminate=selectedRows.length>0&&!allSelected;}}
      onChange={e=>setSelectedIds(e.target.checked?selectableRows.map(row=>row.id):[])}/>
    </label></th>}
    <th>{isGameBank?'بازی':'نوشته'}</th><th>وضعیت</th>{isGameBank&&<th>آمار BGG</th>}<th>آخرین ویرایش</th><th>نسخه</th><th/>
   </tr></thead>
   <tbody>{rows.map(row=><tr key={row.id}>
    {showSelection&&<td className="game-selection-cell">{canRemove(row)&&<label className="checkbox game-selection">
     <input type="checkbox" aria-label={`انتخاب ${row.data.title}`} checked={selectedIds.includes(row.id)} disabled={removing}
      onChange={e=>{const checked=e.target.checked;setSelectedIds(ids=>checked?[...ids,row.id]:ids.filter(id=>id!==row.id));}}/>
    </label>}</td>}
    <td><strong>{row.data.title}</strong><small><bdi>{row.slug}</bdi></small></td>
    <td><span className={`badge ${row.status==='published'?'green':''}`}>{statuses[row.status]}</span></td>
    {isGameBank&&<td>{row.data.bggId?<><bdi>{fa(row.data.bggId)}</bdi>
     {row.bggRating?<small title={date(row.bggRating.importedAt)}>رتبه {fa(row.bggRating.rank)} · میانگین {fa(row.bggRating.average)} · {fa(row.bggRating.votes)} رأی</small>:<small>آمار دریافت نشده</small>}</>:<span className="muted">بدون شناسه</span>}</td>}
    <td>{date(row.updatedAt)}</td><td>{fa(row.revision)}</td>
    <td><div className="actions">
     <Link className="text-link" href={`/${area(kind)}/${row.id}`}>مشاهده و ویرایش</Link>
     {canRemove(row)&&<button type="button" aria-label={`حذف ${row.data.title} از بانک بازی‌ها`} disabled={removing} onClick={()=>confirmRemoval([row])}>
      <Trash2 size={16} aria-hidden="true"/>حذف
     </button>}
    </div></td>
   </tr>)}</tbody>
  </table></div>
  {r.data&&<Pager {...r.data} onChange={next=>{setSelectedIds([]);setPage(next);}}/>}
 </State>
 {removal&&<GameRemovalDialog games={removal.games} busy={removing} error={removeError} onConfirm={removeGames} onCancel={()=>{setRemoveError(null);setRemoval(null);}}/>}
 </>;
}

function GameRemovalDialog({games,busy,error,onConfirm,onCancel}:{games:Doc[];busy:boolean;error:Error|null;onConfirm:()=>void;onCancel:()=>void}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{
  const dialog=ref.current;
  dialog?.showModal();
  return ()=>dialog?.close();
 },[]);
 return <dialog ref={ref} className="modal game-removal" aria-labelledby="game-removal-title" aria-describedby="game-removal-description"
  onCancel={event=>{event.preventDefault();if(!busy)onCancel();}}>
  <h2 id="game-removal-title">{games.length===1?`حذف «${games[0].data.title}» از بانک بازی‌ها`:`حذف ${fa(games.length)} بازی از بانک بازی‌ها`}</h2>
  <p id="game-removal-description">پیش‌نویس بدون ارتباط برای همیشه حذف می‌شود. بازی دارای سابقهٔ انتشار یا ارتباط ثبت‌شده به آرشیو می‌رود و از کاتالوگ عمومی هم کنار گذاشته می‌شود.</p>
  {games.length>1&&<ul className="game-removal-list">{games.map(game=><li key={game.id}>{game.data.title}</li>)}</ul>}
  <ErrorBox error={error}/>
  <div className="actions">
   <button type="button" autoFocus disabled={busy} onClick={onCancel}>انصراف</button>
   <button type="button" className="danger" disabled={busy} onClick={onConfirm}>{busy?'در حال حذف…':'تأیید حذف'}</button>
  </div>
 </dialog>;
}
function blank(kind:string):Data{return kind==='game'?{slug:'',bggId:null,title:'',titleEn:'',tagline:'',description:[''],players:['',''],minutes:['',''],age:'',year:'',designer:'',artists:[],difficulty:'easy',categories:[],mechanisms:[],cover:'',coverAlt:'',color:'#e5e9df',bestFor:'',considerations:'',rules:{setup:'',turn:'',goal:''},source:{label:'',url:''},sources:[],updatedAt:new Date().toISOString().slice(0,10)}:{slug:'',title:'',excerpt:'',category:'آموزش',image:'',imageAlt:'',publishedAt:new Date().toISOString().slice(0,10),updatedAt:new Date().toISOString().slice(0,10),minutes:'',relatedGames:[],author:'',sources:[],tags:[],sections:[{title:'',paragraphs:[''],bullets:[]}]};}
export function DocumentEditor({kind,id,me}:{kind:'game'|'article';id:string;me:Me}){
 const isNew=id==='new',r=useResource<Doc>(isNew?null:`documents/${kind}/${id}`),[newId]=useState(()=>crypto.randomUUID()),[data,setData]=useState<Data>(()=>blank(kind)),[revision,setRevision]=useState(0),[status,setStatus]=useState('draft'),[publishAt,setPublishAt]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState<Error|string|null>(null),[success,setSuccess]=useState(''),[preview,setPreview]=useState(false),[historyOpen,setHistoryOpen]=useState(false),[editions,setEditions]=useState<Edition[]>([]),[products,setProducts]=useState<ProductLink[]>([]);
 const actualId=isNew?newId:id,write=can(me,`community.${area(kind)}.write`),publish=can(me,`community.${area(kind)}.publish`),history=useResource<{revision:number;status:string;createdAt:string}[]>(historyOpen&&revision?`documents/${kind}/${actualId}/history`:null);
 useEffect(()=>{if(r.data){setData({...blank(kind),...r.data.data});setRevision(r.data.revision);setStatus(!publish && ['published','scheduled','archived'].includes(r.data.status) ? 'draft' : r.data.status);setPublishAt(r.data.publishAt?new Date(Date.parse(r.data.publishAt)+210*60000).toISOString().slice(0,16):'');setEditions(r.data.editions);setProducts(r.data.products);}},[r.data]);
 const set=(key:string,value:any)=>setData(d=>({...d,[key]:value}));
 const input=(key:string,label:string,options:{type?:string;max?:number;required?:boolean;hint?:string}={})=><Field label={label} hint={options.hint}><input type={options.type||'text'} maxLength={options.max||300} required={options.required} value={data[key]??''} onChange={e=>set(key,options.type==='number'?(e.target.value===''?(key==='bggId'?null:''):Number(e.target.value)):e.target.value)}/></Field>;
 const textarea=(key:string,label:string,array=false)=><Field label={label}><textarea rows={4} maxLength={array?40000:10000} value={array?(data[key]||[]).join('\n\n'):data[key]||''} onChange={e=>set(key,array?e.target.value.split(/\n\n/):e.target.value)}/></Field>;
 const list=(key:string,label:string)=><Field label={label} hint="هر مورد را در یک خط بنویسید."><textarea rows={3} value={(data[key]||[]).join('\n')} onChange={e=>set(key,e.target.value.split('\n').map(v=>v.trim()).filter(Boolean))}/></Field>;
 async function save(e:React.FormEvent){
  e.preventDefault();
  if(!write)return;
  setBusy(true);setError(null);setSuccess('');
  try{
   const snapshot={...data,updatedAt:new Date().toISOString().slice(0,10)} as Data;
   if(kind==='game'){
    if(snapshot.cover){
     if(snapshot.cover!==r.data?.data.cover) snapshot.cover=await storeGameImage(snapshot.cover.trim());
    }
    else if(Number.isInteger(snapshot.bggId)&&snapshot.bggId>0&&snapshot.bggId<=99999999){
     const candidate=await getGameCoverCandidates([snapshot.bggId]).then(covers=>covers[snapshot.bggId]).catch(()=>null);
     const cover=candidate&&await importGameCover({title:snapshot.title,sources:snapshot.sources},candidate).catch(()=>null);
     if(cover)Object.assign(snapshot,cover);
    }
   }
   const result=await post<Doc>(`documents/${kind}/${actualId}`,{requestId:crypto.randomUUID(),revision,status,publishAt:status==='scheduled'&&publishAt?new Date(`${publishAt}:00+03:30`).toISOString():null,data:snapshot});
   setRevision(result.revision);setData({...blank(kind),...result.data});
   setSuccess(kind==='game'&&!result.data.cover?'بازی ذخیره شد. برای این بازی جلدی ثبت نشده است.':'محتوا روی سرور ذخیره شد.');
   if(isNew)window.history.replaceState(null,'',`/community/${area(kind)}/${actualId}`);
  }catch(e){setError(e as Error);}finally{setBusy(false);}
 }
 return<><Link className="text-link" href={`/${area(kind)}`}><ArrowRight size={16}/>بازگشت به فهرست</Link><Title title={data.title||(kind==='game'?'شناسنامهٔ بازی':'نوشتهٔ جدید')} description="پیش‌نویس جدا از نسخهٔ عمومی ذخیره می‌شود. انتشار به مجوز مستقل نیاز دارد."><div className="actions"><button onClick={()=>setPreview(!preview)}><Eye size={16}/>پیش‌نمایش امن</button><button disabled={!revision} onClick={()=>setHistoryOpen(!historyOpen)}>سابقهٔ تغییرات</button></div></Title><State {...r} retry={r.reload}><form onSubmit={save} noValidate={!['published','scheduled'].includes(status)}><fieldset disabled={!write||busy}><section className="card"><h2>اطلاعات اصلی</h2><div className="form-grid">{input('title','عنوان فارسی',{required:true})}{kind==='game'&&input('titleEn','نام اصلی')}{input('slug','آدرس پایدار',{required:true,hint:kind==='game'?'پس از ثبت، برای حفظ ارتباط شلف، موسیقی و سشن تغییر نمی‌کند.':'تغییر آدرس با redirect دائمی از آدرس قبلی همراه است.'})}{kind==='game'&&input('bggId','شناسهٔ BGG (اختیاری)',{type:'number'})}{kind==='article'&&input('author','نویسنده')}{kind==='article'&&<Field label="دسته‌بندی"><select value={data.category} onChange={e=>set('category',e.target.value)}>{['شروع بازی','راهنمای انتخاب','آموزش','فرهنگ بردگیم'].map(c=><option key={c}>{c}</option>)}</select></Field>}</div>{textarea(kind==='game'?'tagline':'excerpt','خلاصه')}{kind==='game'&&textarea('description','توضیح کامل؛ هر بند با یک خط خالی جدا شود',true)}</section>
 {kind==='game'?<><section className="card"><h2>مشخصات معتبر بازی</h2><div className="form-grid">{['players','minutes'].flatMap(key=>[0,1].map(index=><Field key={`${key}/${index}`} label={`${index===0?'حداقل':'حداکثر'} ${key==='players'?'بازیکن':'زمان (دقیقه)'}`}><input type="number" min={1} max={key==='players'?100:10080} value={data[key][index]??''} onChange={e=>{const pair=[...data[key]];pair[index]=e.target.value===''?'':Number(e.target.value);set(key,pair);}} required/></Field>))}{input('age','حداقل سن',{type:'number',required:true})}{input('year','سال انتشار اصلی',{type:'number',required:true})}{input('designer','طراح')}{list('artists','هنرمندان')}<Field label="درجهٔ یادگیری"><select value={data.difficulty} onChange={e=>set('difficulty',e.target.value)}><option value="easy">آسان</option><option value="medium">متوسط</option><option value="advanced">پیشرفته</option></select></Field>{list('mechanisms','مکانیک‌ها')}</div><div className="field"><span>سبک‌ها</span><div className="checkbox-group">{Object.entries({strategy:'استراتژی',family:'خانوادگی',party:'مهمانی',cooperative:'همکاری','two-player':'دو نفره'}).map(([key,label])=><label className="checkbox" key={key}><input type="checkbox" checked={data.categories.includes(key)} onChange={e=>set('categories',e.target.checked?[...data.categories,key]:data.categories.filter((c:string)=>c!==key))}/>{label}</label>)}</div></div>{textarea('bestFor','مناسب برای')}{textarea('considerations','نکته‌های پیش از انتخاب')}</section><section className="card"><h2>راهنمای بازی</h2>{Object.entries({setup:'آماده‌سازی',turn:'نوبت بازی',goal:'هدف و پایان بازی'}).map(([key,label])=><Field key={key} label={label}><textarea rows={3} maxLength={6000} value={data.rules[key]} onChange={e=>set('rules',{...data.rules,[key]:e.target.value})}/></Field>)}</section></>:<><section className="card"><h2>بدنهٔ نوشته</h2>{data.sections.map((s:Data,index:number)=><div className="editor-block" key={index}><Field label={`عنوان بخش ${fa(index+1)}`}><input value={s.title} maxLength={500} onChange={e=>set('sections',data.sections.map((v:Data,i:number)=>i===index?{...v,title:e.target.value}:v))}/></Field>{['paragraphs','bullets'].map(key=><Field key={key} label={key==='paragraphs'?'بندها؛ یک خط خالی بین بندها':'فهرست؛ هر مورد در یک خط'}><textarea rows={4} value={(s[key]||[]).join(key==='paragraphs'?'\n\n':'\n')} onChange={e=>set('sections',data.sections.map((v:Data,i:number)=>i===index?{...v,[key]:e.target.value.split(key==='paragraphs'?/\n\n/:/\n/)}:v))}/></Field>)}<button type="button" disabled={data.sections.length<=1} onClick={()=>set('sections',data.sections.filter((_:Data,i:number)=>i!==index))}>حذف این بخش</button></div>)}<button type="button" onClick={()=>set('sections',[...data.sections,{title:'',paragraphs:[''],bullets:[]}])}><Plus size={16}/>افزودن بخش</button></section><section className="card"><h2>ارتباط و انتشار مطلب</h2><div className="form-grid">{list('relatedGames','شناسهٔ بازی‌های مرتبط')}{list('tags','برچسب‌ها')}{input('minutes','زمان مطالعه (دقیقه)',{type:'number',required:true})}{input('publishedAt','تاریخ انتشار (میلادی)',{type:'date',required:true})}</div></section></>}
 <section className="card"><h2>تصویر و منابع</h2><div className="form-grid">{input(kind==='game'?'cover':'image','نشانی تصویر',{required:kind==='article',max:2048,hint:kind==='game'?'اختیاری. اگر خالی باشد، پنل با شناسهٔ BGG دنبال جلد می‌گردد.':'پیوند HTTPS یا مسیر تصویر موجود در /images/'})}{input(kind==='game'?'coverAlt':'imageAlt','متن جایگزین تصویر',{max:500})}{kind==='game'&&<><Field label="نام منبع اصلی"><input value={data.source.label} onChange={e=>set('source',{...data.source,label:e.target.value})} required/></Field><Field label="پیوند منبع اصلی"><input type="url" value={data.source.url} onChange={e=>set('source',{...data.source,url:e.target.value})} required/></Field></>}</div>{kind==='game'&&<div><h3>تصاویر تکمیلی</h3>{(data.images||[]).map((image:Data,i:number)=><div className="editor-block form-grid" key={i}><Field label="نشانی تصویر"><input required value={image.url} onChange={e=>set('images',data.images.map((v:Data,j:number)=>i===j?{...v,url:e.target.value}:v))}/></Field><Field label="متن جایگزین"><input required maxLength={500} value={image.alt} onChange={e=>set('images',data.images.map((v:Data,j:number)=>i===j?{...v,alt:e.target.value}:v))}/></Field><button type="button" onClick={()=>set('images',data.images.filter((_:Data,j:number)=>i!==j))}>حذف تصویر</button></div>)}<button type="button" onClick={()=>set('images',[...(data.images||[]),{url:'',alt:''}])}>افزودن تصویر</button></div>}{(data.sources||[]).map((s:Data,i:number)=><div className="form-grid editor-block" key={i}><Field label="نام منبع"><input value={s.label} onChange={e=>set('sources',data.sources.map((v:Data,j:number)=>i===j?{...v,label:e.target.value}:v))}/></Field><Field label="پیوند منبع"><input type="url" value={s.url} onChange={e=>set('sources',data.sources.map((v:Data,j:number)=>i===j?{...v,url:e.target.value}:v))}/></Field><button type="button" onClick={()=>set('sources',data.sources.filter((_:Data,j:number)=>i!==j))}>حذف منبع</button></div>)}<button type="button" onClick={()=>set('sources',[...(data.sources||[]),{label:'',url:''}])}>افزودن منبع</button></section>
 <section className="card"><h2>سئو</h2><div className="form-grid">{['title','description','canonical'].map(key=><Field key={key} label={{title:'عنوان سئو',description:'توضیح سئو',canonical:'canonical (اختیاری)'}[key]!}><input value={data.seo?.[key]||''} maxLength={key==='description'?320:key==='title'?160:2048} onChange={e=>{const next={title:'',description:'',...data.seo};if(e.target.value)next[key]=e.target.value;else if(key==='canonical')delete next.canonical;else next[key]='';set('seo',next);}}/></Field>)}</div></section>
 <section className="card publish-bar"><div className="form-grid"><Field label="وضعیت"><select value={status} onChange={e=>setStatus(e.target.value)}>{Object.entries(docStatuses).filter(([key])=>publish||['draft','review'].includes(key)).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></Field>{status==='scheduled'&&<Field label="زمان انتشار به وقت تهران"><input type="datetime-local" required value={publishAt} onChange={e=>setPublishAt(e.target.value)}/></Field>}</div><ErrorBox error={error}/>{success&&<p className="message success" role="status">{success}</p>}<button type="submit" className="primary" disabled={!write||busy}><Save size={17}/>{busy?'در حال ذخیره…':'ذخیرهٔ محتوا'}</button></section></fieldset></form>{kind==='game'&&revision>0&&<LinksEditor id={actualId} revision={revision} editions={editions} products={products} write={write} onSaved={n=>setRevision(n)}/>}{kind==='game'&&revision>0&&publish&&<EditionReviewModeration gameId={actualId}/>}{historyOpen&&<section className="card"><h2>تاریخچهٔ تغییرات</h2><State {...history} retry={history.reload}>{history.data?.map(h=><p key={h.revision}>نسخهٔ {fa(h.revision)} · {statuses[h.status]} · {date(h.createdAt)}</p>)}</State></section>}{preview&&<section className="card preview"><span className="badge">پیش‌نمایش خصوصی · منتشر نشده</span><h1>{data.title}</h1><p>{data.tagline||data.excerpt}</p>{kind==='game'?data.description.map((p:string,i:number)=><p key={i}>{p}</p>):data.sections.map((s:Data,i:number)=><section key={i}><h2>{s.title}</h2>{s.paragraphs.map((p:string,j:number)=><p key={j}>{p}</p>)}<ul>{s.bullets?.map((b:string,j:number)=><li key={j}>{b}</li>)}</ul></section>)}</section>}</State></>;
}
const editionNoteKeys = Object.keys(editionNoteLabels) as EditionNote[];

function cleanEditionNotes(edition: Edition) {
 const cleaned = { ...edition };
 for (const key of editionNoteKeys) {
  if (edition[key]) cleaned[key] = edition[key].map(value => value.trim()).filter(Boolean);
 }
 return cleaned;
}

function EditionNotesFields({ edition, onChange }: { edition: Edition; onChange: (edition: Edition) => void }) {
 return editionNoteKeys.map(key => <Field key={key} label={editionNoteLabels[key]} hint="هر مورد را در یک خط بنویسید. حداکثر ۲۰ مورد، هر مورد تا ۴۰۰ نویسه.">
  <textarea rows={3} value={(edition[key] ?? []).join('\n')} onChange={event => onChange({ ...edition, [key]: event.target.value.split('\n') })}/>
 </Field>);
}

function LinksEditor({id,revision,editions:initial,products:initialProducts,write,onSaved}:{id:string;revision:number;editions:Edition[];products:ProductLink[];write:boolean;onSaved:(n:number)=>void}){
 const[editions,setEditions]=useState(initial),[products,setProducts]=useState(initialProducts),[busy,setBusy]=useState(false),[error,setError]=useState<Error|null>(null),[success,setSuccess]=useState(false);
 return<form className="card" onSubmit={async e=>{e.preventDefault();setBusy(true);setError(null);setSuccess(false);try{const result=await post<Doc>(`games/${id}/links`,{requestId:crypto.randomUUID(),revision,editions:editions.map(cleanEditionNotes),products});onSaved(result.revision);setSuccess(true);}catch(e){setError(e as Error);}finally{setBusy(false);}}}><fieldset disabled={!write||busy}><h2>چاپ‌ها و محصولات مرتبط</h2><p className="muted">برای هر تولیدی یا چاپ یک نسخهٔ جدا ثبت کنید. کاربران به هر نسخه جداگانه امتیاز می‌دهند.</p>{editions.map((row,i)=><div className="editor-block form-grid" key={row.id}>{(['name','producerName','language','publisherId','year'] as const).map(key=><Field key={key} label={{name:'نام نسخه',producerName:'نام تولیدی (اختیاری)',language:'زبان',publisherId:'شناسهٔ ناشر مرکزی (اختیاری)',year:'سال چاپ'}[key]}><input type={key==='year'?'number':'text'} required={key==='name'||key==='language'} value={row[key]??''} onChange={e=>setEditions(editions.map((v,j)=>i===j?{...v,[key]:key==='year'?Number(e.target.value)||null:e.target.value||(key==='publisherId'||key==='producerName'?null:'')}:v))}/></Field>)}<EditionNotesFields edition={row} onChange={next=>setEditions(current=>current.map(item=>item.id===row.id?next:item))}/><button type="button" onClick={()=>{setEditions(editions.filter((_,j)=>i!==j));setProducts(products.map(p=>p.editionId===row.id?{...p,editionId:null}:p));}}>حذف نسخه</button></div>)}<button type="button" onClick={()=>setEditions([...editions,{id:crypto.randomUUID(),name:'',producerName:null,language:'',publisherId:null,year:null}])}>افزودن نسخه</button><h3>ارتباط محصولات</h3>{products.map((row,i)=><div className="form-grid editor-block" key={i}><Field label="شناسهٔ محصول واقعی اونیتو"><input required value={row.productId} onChange={e=>setProducts(products.map((v,j)=>i===j?{...v,productId:e.target.value}:v))}/></Field><Field label="نسخهٔ مرتبط"><select value={row.editionId||''} onChange={e=>setProducts(products.map((v,j)=>i===j?{...v,editionId:e.target.value||null}:v))}><option value="">بدون نسخهٔ مشخص</option>{editions.map(e=><option key={e.id} value={e.id}>{e.name||e.id}</option>)}</select></Field><button type="button" onClick={()=>setProducts(products.filter((_,j)=>i!==j))}>حذف ارتباط</button></div>)}<div className="actions"><button type="button" onClick={()=>setProducts([...products,{productId:'',editionId:null}])}>افزودن محصول</button><button className="primary" disabled={busy}>ذخیرهٔ چاپ‌ها و ارتباط‌ها</button></div><ErrorBox error={error}/>{success&&<p className="message success" role="status">چاپ‌ها و ارتباط‌ها ذخیره شدند.</p>}</fieldset></form>;
}
