'use client';
import { useState } from 'react';
import { date, fa, post, request } from '@/community/lib/client';
import { ErrorBox, useResource } from './ui';
import styles from './integrations.module.css';

type Schedule={
 automatic:boolean;githubTime:string;apiTime:string;apiMinutes:number|null;enrich:boolean;
 githubDue:string|null;apiDue:string|null;nextRequest:string|null;
};
type Metrics=Schedule & {
  games:number;enriched:number;translated:number;delayed:number;snapshot:string|null;downloaded:string|null;
  encryptionReady:boolean;endpoint:string;model:string;hasAi:boolean;hasBgg:boolean;
  usage:{kind:string;cost:number|null;bytes:number;calls:number;errors:number;amount:number}[];
  events:{at:string;model?:string;kind:string;success:boolean;amount:number;note:string}[];
};
const labels={title:'عنوان فارسی',intro:'معرفی کوتاه',body:'راهنمای بازی',seoTitle:'عنوان جست‌وجو',description:'توضیحات متا'};
type Copy=Record<keyof typeof labels,string>;
type Entry={id:number;name:string;details:{summary:string}|null;copy:Copy|null};
const empty:Copy={title:'',intro:'',body:'',seoTitle:'',description:''};
const limits={title:100,intro:500,body:5000,seoTitle:70,description:170};
const names:Record<string,string>={product_ai:'هوش مصنوعی فروشگاه',ai:'هوش مصنوعی بازی‌ها',github:'GitHub',bgg:'BGG API',upload:'فایل دستی'};
function ScheduleForm({data,busy,run}:{data:Schedule;busy:boolean;run:(action:()=>Promise<string>)=>Promise<void>}){
 const [github,setGithub]=useState(data.automatic);
 const [api,setApi]=useState(data.enrich);
 const [interval,setIntervalMode]=useState(data.apiMinutes!==null);
 const [githubTime,setGithubTime]=useState(data.githubTime);
 const [apiTime,setApiTime]=useState(data.apiTime);
 const [minutes,setMinutes]=useState(String(data.apiMinutes??60));
 const [saved,setSaved]=useState(false);
 const modes=(label:string,active:boolean,toggle:(v:boolean)=>void)=>
  <div className={styles.modes} role="group" aria-label={label}>
   <button type="button" aria-pressed={!active} onClick={()=>{toggle(false);setSaved(false)}}>دستی</button>
   <button type="button" aria-pressed={active} onClick={()=>{toggle(true);setSaved(false)}}>خودکار</button>
  </div>;
 const next=(at:string|null)=>at?'اجرای بعدی · '+date(at):'برنامهٔ فعلی · دستی';
 return <form className={'card '+styles.schedule} onChange={()=>setSaved(false)} onSubmit={event=>{
  event.preventDefault();
  void run(async()=>{
   await post('bgg/schedule',{auto:github,githubTime:githubTime||data.githubTime,enrich:api,apiTime:apiTime||data.apiTime,
    apiMinutes:interval&&api?Number(minutes):null});
   if(!api)setIntervalMode(false);
   setSaved(true);
   return 'زمان‌بندی ذخیره شد.';
  });
 }}>
  <h2>زمان‌بندی دریافت اطلاعات</h2>
  <p>زمان‌ها به وقت تهران هستند. دریافت دستی در هر دو حالت امکان‌پذیر است.</p>
  <div className={styles.forms}>
   <fieldset disabled={busy}>
    <legend>رتبه‌های GitHub</legend>
    {modes('حالت دریافت رتبه‌ها',github,setGithub)}
    {github?<label>ساعت دانلود روزانه<input dir="ltr" type="time" required value={githubTime} onChange={e=>setGithubTime(e.target.value)}/></label>
     :<p>با دکمهٔ «دریافت دستی رتبه‌ها» فایل روز را بگیرید.</p>}
    <small>{next(data.githubDue)}</small>
   </fieldset>
   <fieldset disabled={busy}>
    <legend>جزئیات بازی‌ها از BGG API</legend>
    {modes('حالت دریافت جزئیات',api,setApi)}
    {api?<><label>نوع برنامه<select value={interval?'interval':'daily'} onChange={e=>setIntervalMode(e.target.value==='interval')}>
     <option value="daily">روزانه در ساعت مشخص</option><option value="interval">تکرار با فاصلهٔ زمانی</option>
    </select></label>
    {interval?<label>فاصلهٔ نوبت‌ها به دقیقه (۱ تا ۱۴۴۰)<input type="number" dir="ltr" required min={1} max={1440} step={1} value={minutes} onChange={e=>setMinutes(e.target.value)}/></label>
    :<label>ساعت دریافت روزانه<input dir="ltr" type="time" required value={apiTime} onChange={e=>setApiTime(e.target.value)}/></label>}</>
    :<p>با دکمهٔ «دریافت دستهٔ بعدی» مشخصات بازی‌ها را بگیرید.</p>}
    <small>{next(data.apiDue)}</small>
    {data.nextRequest&&Date.parse(data.nextRequest)>Date.now()&&<small>پایان وقفهٔ سرویس · {date(data.nextRequest)}</small>}
   </fieldset>
  </div>
  <p>هر نوبت API تا ۲۰ بازی دریافت می‌کند. در صورت محدودیت سرویس، دریافت به تعویق می‌افتد.</p>
  <div className="actions"><button type="submit" className="primary" disabled={busy}>ذخیرهٔ زمان‌بندی</button>
   {saved&&<span role="status">ذخیره شد</span>}</div>
 </form>;
}
export function WorldAdmin({canPublish,view="all"}:{canPublish:boolean;view?:"ai"|"schedule"|"all"|"catalog"}){
 const metrics=useResource<Metrics>('bgg/metrics');
 const [busy,setBusy]=useState(false),[error,setError]=useState<Error|null>(null),[message,notify]=useState('');
 const [game,select]=useState<Entry|null>(null),[copy,edit]=useState<Copy>(empty);
 const data=metrics.data;
 async function run(action:()=>Promise<string>){
  setBusy(true);setError(null);notify('');
  try{notify(await action())}catch(e){setError(e as Error)}finally{await metrics.reload();setBusy(false)}
 }
 if(!data)return <><ErrorBox error={metrics.error}/><button disabled={metrics.loading} onClick={metrics.reload}>دریافت آمار</button></>;
 return <div className={styles.world}>
  {(view==="all"||view==="schedule")&&<ScheduleForm data={data} busy={busy} run={run}/>}
  {view!=="ai"&&<>
  <h2>وضعیت فهرست جهانی</h2>
  <p>نسخهٔ {data.snapshot?date(data.snapshot).split('،')[0]:'—'} · آخرین دانلود {data.downloaded?date(data.downloaded):'—'}</p>
  <div className={styles.metrics}>
   <article className="stat-card">بازی یکتا<strong className="stat-number">{fa(data.games)}</strong></article>
   <article className="stat-card">دارای جزئیات<strong className="stat-number">{fa(data.enriched)}</strong></article>
   <article className="stat-card">منتشرشده به فارسی<strong className="stat-number">{fa(data.translated)}</strong></article>
  </div>
  </>}
  <section className="card">
   <h2>مصرف ۳۰ روز گذشته</h2>
   <div className="table-wrap"><table><thead><tr><th>سرویس</th><th>درخواست</th><th>خطا</th><th>حجم</th><th>خروجی</th><th>هزینهٔ تخمینی (دلار)</th></tr></thead>
   <tbody>{data.usage.map(u=><tr key={u.kind}><td>{names[u.kind]}</td><td>{fa(u.calls)}</td><td>{fa(u.errors)}</td>
    <td>{u.bytes?fa(+(u.bytes/1048576).toFixed(2))+' مگابایت':'—'}</td><td>{fa(u.amount)} {['ai','product_ai'].includes(u.kind)?'توکن گزارش‌شده':'بازی'}</td><td dir="ltr">{u.cost==null?'—':u.cost.toFixed(5)}</td></tr>)}</tbody></table></div>
   {!data.usage.length&&<p>هنوز درخواستی ثبت نشده است.</p>}
   <details><summary>۱۲ اجرای اخیر</summary>{data.events.map((e,i)=><p key={i}>{date(e.at)} · {names[e.kind]} · {e.success?'موفق':'خطا'} · {fa(e.amount)} <bdi>{e.model} {e.note}</bdi></p>)}</details>
  </section>
  {view!=="schedule"&&<div className={view==="all"?styles.forms:undefined}>
   {view!=="catalog"&&<form className="card" onSubmit={e=>{
    e.preventDefault();const form=e.currentTarget,fields=new FormData(form);
    void run(async()=>{
     await post('bgg/config',{...Object.fromEntries(fields),clearAi:fields.has('clearAi'),clearBgg:fields.has('clearBgg')});
     form.querySelectorAll<HTMLInputElement>('input[type=password]').forEach(x=>x.value='');
     form.querySelectorAll<HTMLInputElement>('input[name^=clear]').forEach(x=>x.checked=false);
     return 'تنظیمات ذخیره شد.';
    });
   }}>
    <h2>اتصال سرویس‌ها</h2>
    <p>حداکثر ۲۰ بازی در هر نوبت · بازبینی پس از ۹۰ روز</p>
    {!data.encryptionReady&&<p role="alert">برای ذخیرهٔ کلیدها ابتدا COMMUNITY_SECRET_KEY را روی سرور تنظیم کنید.</p>}
    <label>توکن BGG · {data.hasBgg?'ثبت شده':'ثبت نشده'}<input dir="ltr" type="password" autoComplete="new-password" name="token" disabled={!data.encryptionReady}/></label>
    <label><input type="checkbox" name="clearBgg"/> حذف توکن ذخیره‌شده در پنل</label>
    <h3>سرویس سازگار با OpenAI</h3>
    <p>این اتصال برای معرفی بازی‌ها و تولید پیش‌نویس محصول استفاده می‌شود.</p>
    <label>نشانی پایهٔ مجاز<input type="url" name="endpoint" placeholder="https://api.openai.com/v1" dir="ltr" defaultValue={data.endpoint}/></label>
    <label>مدل پیش‌فرض بازی‌ها و فروشگاه<input name="model" dir="ltr" defaultValue={data.model}/></label>
    <label>کلید API · {data.hasAi?'ثبت شده':'ثبت نشده'}<input name="key" dir="ltr" type="password" autoComplete="new-password" disabled={!data.encryptionReady}/></label>
    <p>خالی گذاشتن رمز، کلید قبلی را حفظ می‌کند. با تغییر نشانی باید کلید را دوباره وارد کنید.</p>
    <label><input type="checkbox" name="clearAi"/> حذف کلید هوش مصنوعی</label>
    <button className="primary" disabled={busy}>ذخیرهٔ تنظیمات</button>
   </form>}
   {view!=="ai"&&<section className="card">
    <h2>صف دریافت و تولید محتوا</h2>
    <p>{fa(data.games-data.enriched)} بازی بدون جزئیات · {fa(data.delayed)} در انتظار تلاش مجدد</p>
    <button disabled={busy||!data.hasBgg} onClick={()=>void run(()=>post<string>('bgg/batch',{}))}>دریافت دستهٔ بعدی</button>
    <form onSubmit={e=>{
     e.preventDefault();const id=Number(new FormData(e.currentTarget).get('id'));
     select(null);
     void run(async()=>{const item=await request<Entry>('bgg/world?id='+id);select(item);edit(item.copy||empty);return 'بازی انتخاب شد.'});
    }}>
     <label>شناسهٔ بازی در BGG<input name="id" required type="number" min={1} max={99999999} placeholder="224517"/></label>
     <button disabled={busy}>نمایش اطلاعات</button>
    </form>
    {game&&<><h3 dir="auto">{game.name} · {game.id}</h3>
     {game.details?.summary?<details><summary>متن اصلی</summary><p dir="auto">{game.details.summary}</p></details>:<><p>توضیحات اصلی هنوز دریافت نشده است.</p>
      <button disabled={busy||!data.hasBgg} onClick={()=>void run(async()=>{
       const message=await post<string>('bgg/batch',{id:game.id});
       select(await request<Entry>('bgg/world?id='+game.id));return message;
      })}>اولویت دریافت برای این بازی</button></>}
     <button disabled={busy||!data.hasAi||!game.details?.summary} onClick={()=>void run(async()=>{
      edit(await post<Copy>('bgg/generate',{id:game.id}));return 'پیشنهاد فارسی آماده است. قبل از انتشار آن را بررسی کنید.';
     })}>ترجمه و تهیهٔ پیش‌نویس با هوش مصنوعی</button>
     <form onSubmit={e=>{e.preventDefault();void run(async()=>{await post('bgg/publish',{id:game.id,copy});select({...game,copy});return 'متن فارسی منتشر شد.'})}}>
      {(Object.keys(labels) as (keyof Copy)[]).map(k=><label key={k}>{labels[k]} · {fa(copy[k].length)} از {fa(limits[k])}
       <textarea required minLength={2} maxLength={limits[k]} rows={k==='body'?7:2} value={copy[k]} onChange={e=>edit({...copy,[k]:e.target.value})}/></label>)}
      <strong>{copy.seoTitle}</strong><p>{copy.description}</p>
      {canPublish?<button className="primary" disabled={busy}>تأیید و انتشار در صفحهٔ بازی</button>:<p>برای انتشار به مجوز نشر بازی نیاز دارید.</p>}
      {canPublish&&game.copy&&<button type="button" disabled={busy} onClick={()=>void run(async()=>{if(!window.confirm('متن منتشرشده از صفحه حذف می‌شود. ادامه می‌دهید؟'))return '';await post('bgg/publish',{id:game.id,copy:null});select({...game,copy:null});return 'متن از انتشار خارج شد.'})}>خروج از انتشار</button>}
     </form></>}
   </section>}
  </div>}
  <footer><ErrorBox error={error||metrics.error}/><span role="status">{busy?'در حال اجرا…':message}</span></footer>
 </div>;
}
