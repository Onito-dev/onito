'use client';
import Link from 'next/link';
import {useEffect,useState} from 'react';
import {useAuth} from '@/context/AuthContext';
import type {TorobStatus} from '@onito/shared-types';
import {fa,date} from './lib/client';

export function StoreAutomation(){
 const {api}=useAuth();
 const [status,setStatus]=useState<TorobStatus|null>(null);
 const [message,setMessage]=useState('');
 const [busy,setBusy]=useState(false);
 useEffect(()=>{
   let active=true;
   api.torob.status().then(value=>{if(active)setStatus(value);}).catch(()=>{if(active)setMessage('وضعیت اتصال ترب دریافت نشد.');});
   return ()=>{active=false;};
 },[api]);
 return <section className="card my-5 grid gap-3">
  <h2>همگام‌سازی فروشگاه با ترب</h2>
  {status&&<>
    <p>{!status.settings.enabled?'اتصال غیرفعال است':status.settings.autoSync?'ارسال خودکار تغییرات فعال است':'ارسال خودکار غیرفعال است'}
      {' · '}{fa(status.pendingJobs)} در صف · {fa(status.failedJobs)} خطا</p>
    <p>آخرین بررسی · {status.lastScanAt?date(status.lastScanAt):'—'}</p>
   </>}
  <div className="actions">
    <Link href="/torob" className="button">تنظیمات اتصال و ارسال خودکار</Link>
    {status?.settings.enabled&&<button disabled={busy} onClick={async()=>{
      setBusy(true);setMessage('');
      try{
        const result=await api.torob.sync();
        setMessage(fa(result.queued)+' مورد در صف قرار گرفت.');
        setStatus(await api.torob.status().catch(()=>status));
      }catch(e){setMessage(e instanceof Error?e.message:'درخواست انجام نشد.');}finally{setBusy(false);}
    }}>همگام‌سازی دستی ترب</button>}
  </div>
  {message&&<p role="status">{message}</p>}
 </section>;
}
