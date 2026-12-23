'use client';
import { useState,useEffect } from 'react';
import { useAuth } from '@/context/AuthContext';
import {attachClient,can} from './lib/client';
import {CommunitySection} from './components/community-section';
import {WorldAdmin} from './components/world-admin';
import {StoreAutomation} from './store-automation';
import {PolicyForm} from './policy';
import Link from 'next/link';
import {Moon,Sun} from 'lucide-react';
import './console.css';

export function Panel(props:{segments:string[];game?:string;edition?:string}){
 const {api,me}=useAuth();
 const [mounted,setMounted]=useState(false);
 const [dark,setDark]=useState(false);
 useEffect(()=>{const detach=attachClient(api);setMounted(true);return detach;},[api]);
 if(!me||!mounted)return <p role="status">در حال آماده‌سازی…</p>;
 const user={...me,user:{...me.user,displayName:me.user.displayName||''}};
 const section=props.segments[0]||'';
 const central=section==='ai'||section==='schedule';
 return <div className="community-console">
  <div className="panel" data-theme={dark?'dark':'light'}>
   <div className="actions" style={{justifyContent:'space-between',marginBottom:16}}>
    <strong>{central?(section==='ai'?'هوش مصنوعی و اتصال سرویس‌ها':'زمان‌بندی و اجرای خودکار'):'جامعهٔ اونیتو'}</strong>
    <button className="icon-button" aria-label="تغییر روشنایی بخش" onClick={()=>setDark(!dark)}>{dark?<Sun size={18}/>:<Moon size={18}/>}</button>
   </div>
   <div className="content" key={props.segments.join('/')}>
    {section==='schedule'&&<div className="actions"><Link href="/community/bgg" className="button">اجرای دستی و صف بازی‌ها</Link>

     <Link href="/campaigns" className="button">زمان‌بندی کمپین‌ها</Link>
     <Link href="/installments" className="button">تقویم اقساط</Link></div>}
    {section==='bgg'&&can(user,'community.bgg.manage')&&<nav className="actions mb-5">
      <Link href="/community/ai" className="button">سرویس‌ها و کلیدها</Link>
      <Link href="/community/schedule" className="button">تنظیم زمان‌بندی</Link>
    </nav>}
    {central?can(user,'community.bgg.manage')?<WorldAdmin view={section} canPublish={can(user,'community.games.publish')}/>:<p role="alert">مجوز مدیریت سرویس‌ها را ندارید.</p>
     :<CommunitySection {...props} me={user} unified/>}
    {section==='schedule'&&me.roles.some(r=>r==='admin'||r==='super_admin')&&<StoreAutomation/>}
    {section==='ai'&&me.roles.some(r=>r==='admin'||r==='super_admin')&&<PolicyForm/>}
   </div>
  </div>
 </div>;
}
