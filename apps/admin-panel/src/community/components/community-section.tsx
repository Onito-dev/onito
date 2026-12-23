'use client';
import Link from '../community-link';
import {can,type Me} from '@/community/lib/client';
import {ErrorBox} from './ui';
import {availableSections,nav} from './community-nav';
import { Dashboard,Audit,Shelf,Scoring,Sessions,Inventory } from './sections';
import { Documents,DocumentEditor } from './documents';
import { Music } from './music';
import { BggIntegration } from './bgg';
import { GameImport } from './game-import';
import { Rewards } from './rewards-manager';
import { CreatorsAdmin } from './creators';
import { ChannelStudio } from './channel-studio';

export function CommunitySection({segments,game,edition,me,unified=false}:{unified?:boolean;segments:string[];game?:string;edition?:string;me:Me}){
 const section=segments[0]||'';
 const current=nav.find(item=>item.id===section),allowed=current&&availableSections(me).includes(current);
 return <>{!current?<div className="empty"><h1>صفحه پیدا نشد</h1><Link href="/">بازگشت به نمای کلی</Link></div>:!allowed?<ErrorBox error="مجوز دسترسی به این بخش را ندارید."/>
 :section==='bgg'?<BggIntegration unified={unified} canPublish={can(me,'community.games.publish')} canImport={can(me,'community.games.write')}/>
 :section==='games'&&segments[1]==='import'?(can(me,'community.games.write')?<GameImport me={me}/>:<ErrorBox error="مجوز ورود بازی را ندارید."/>)
 :section==='games'||section==='articles'?segments[1]?<DocumentEditor key={`${section}/${segments[1]}`} kind={section==='games'?'game':'article'} id={segments[1]} me={me}/>:<Documents key={section} kind={section==='games'?'game':'article'} me={me}/>
 :section==='music'?<Music/>
 :section==='studio'?<ChannelStudio key={me.user.id} displayName={me.user.displayName || ''} initialGame={game} initialEdition={edition}/>
 :section==='creators'?<CreatorsAdmin/>
 :section==='rewards'?<Rewards key={me.user.id}/>
 :section==='sessions'?<Sessions me={me}/>
 :section==='scoring'?<Scoring me={me}/>
 :section==='shelf'?<Shelf/>
 :section==='audit'?<Audit/>
 :section==='inventory'?<Inventory/>:<Dashboard me={me}/>}</>;
}
