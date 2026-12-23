'use client';
import {useEffect,useState} from 'react';
import {useAuth} from '@/context/AuthContext';

type Policy={productModel:string;fallbackEndpoint:string;fallbackModel:string;hasFallback:boolean;dailyLimit:number;monthlyLimit:number;rate:number};
const url='/v1/community/admin/ai/policy';

export function PolicyForm(){
 const {api}=useAuth();
 const [data,setData]=useState<Policy|null>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [saved,setSaved]=useState(false);
 useEffect(()=>{
   let active=true;
   api.request<Policy>(url).then(value=>{if(active)setData(value);}).catch(()=>{if(active)setError('دریافت سیاست مصرف انجام نشد.');});
   return ()=>{active=false;};
 },[api]);
 if(!data)return <p role="status">{error||'در حال دریافت تنظیمات…'}</p>;
 return <form className="card my-5 grid gap-4" onChange={()=>setSaved(false)} onSubmit={async event=>{
  event.preventDefault();
  const form=event.currentTarget,fields=new FormData(form);
  setBusy(true);setError('');setSaved(false);
  try{
   await api.request(url,{method:'POST',body:JSON.stringify({...Object.fromEntries(fields),dailyLimit:Number(fields.get('dailyLimit')),
     monthlyLimit:Number(fields.get('monthlyLimit')),rate:Number(fields.get('rate')),clearFallback:fields.has('clearFallback')})});
   form.querySelector<HTMLInputElement>('[name=fallbackKey]')!.value='';
   form.querySelector<HTMLInputElement>('[name=clearFallback]')!.checked=false;
   setData(await api.request<Policy>(url));setSaved(true);
  }catch(e){setError(e instanceof Error?e.message:'ذخیره انجام نشد.');}finally{setBusy(false);}
 }}>
  <h2>مدل فروشگاه و سقف مصرف مشترک</h2>
  <p>مدل اصلی در فرم اتصال سرویس‌ها تعیین می‌شود. برای ساخت محصول می‌توانید مدل دیگری از همان سرویس انتخاب کنید.</p>
  <div className="grid gap-3 sm:grid-cols-2">
   <label className="field">مدل محصول<input dir="ltr" name="productModel" defaultValue={data.productModel} placeholder="مدل پیش‌فرض"/></label>
   <label className="field">هزینهٔ تقریبی هر میلیون توکن (دلار)<input dir="ltr" name="rate" type="number" step="0.00001" min={0} required max={100000} defaultValue={data.rate}/></label>
   <label className="field">تعداد درخواست روزانه<input dir="ltr" name="dailyLimit" type="number" min={0} max={10000000} required defaultValue={data.dailyLimit}/></label>
   <label className="field">تعداد درخواست ماهانه<input dir="ltr" name="monthlyLimit" type="number" min={0} max={10000000} required defaultValue={data.monthlyLimit}/></label>
  </div>
  <p>صفر یعنی بدون سقف یا بدون برآورد هزینه. هر تلاش یک درخواست محسوب می‌شود. هزینه از توکن گزارش‌شده و نرخ زمان اجرا برآورد می‌شود.</p>
  <details><summary className="cursor-pointer">سرویس پشتیبان اختیاری · {data.hasFallback?'فعال':'غیرفعال'}</summary>
   <p>با تنظیم کلید دوم، هنگام قطع ارتباط، محدودیت درخواست یا خطای سرور، متن به سرویس دوم هم فرستاده می‌شود.</p>
   <div className="grid gap-3 sm:grid-cols-2">
    <label className="field">نشانی پایه<input name="fallbackEndpoint" dir="ltr" type="url" defaultValue={data.fallbackEndpoint}/></label>
    <label className="field">مدل<input name="fallbackModel" dir="ltr" defaultValue={data.fallbackModel}/></label>
    <label className="field">کلید پشتیبان<input name="fallbackKey" dir="ltr" type="password" autoComplete="new-password"/></label>
    <label><input type="checkbox" name="clearFallback"/> حذف کلید پشتیبان</label>
   </div>
  </details>
  {error&&<p role="alert">{error}</p>}
  <div className="actions"><button disabled={busy} className="primary">ذخیرهٔ مدل و سقف مصرف</button>{saved&&<span role="status">ذخیره شد</span>}</div>
 </form>;
}
