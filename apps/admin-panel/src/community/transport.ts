'use client';
import { OnitoApiError, type ApiClient } from '@onito/api-client';
import {allowedAdmin,communityEndpoint,adminQuery} from '@/community/lib/contract';
import {findGameCovers} from '@/community/lib/game-covers';
export {OnitoApiError as ApiError};

// Mounted only within the authenticated store layout. Credentials stay in AuthContext.
let current:ApiClient|undefined;
export function attachClient(api:ApiClient){
 current=api;
 return ()=>{if(current===api)current=undefined;};
}
async function send<T>(path:string,init:RequestInit={},binary=false):Promise<T>{
 const api=current;
 if(!api)throw Error('نشست مدیریت آماده نیست.');
 const [endpoint,raw]=path.split('?');
 if(!allowedAdmin(init.method||'GET',endpoint.split('/')))throw Error('مسیر مدیریت معتبر نیست.');
 const query=adminQuery(new URLSearchParams(raw));
 if(endpoint==='games/cover-candidates'){
   const ids=JSON.parse(String(init.body));
   if(!Array.isArray(ids)||ids.length>1000||ids.some(i=>!Number.isInteger(i)||i<=0))throw Error('شناسهٔ بازی معتبر نیست.');
   const known=findGameCovers(ids);
   const products=ids.some(id=>!known[id])?await api.request<unknown[]>('/v1/catalog/products').catch(()=>[]):[];
   return findGameCovers(ids,Array.isArray(products)?products:[]) as T;
 }
 const route=communityEndpoint(endpoint,query);
 return api.request<T>('/v1/'+route,{...init,cache:'no-store'},Object.fromEntries(query),false,binary?'blob':'json');
}
export const request=<T=unknown>(path:string,init?:RequestInit)=>send<T>(path,init);
export const download=(path:string,signal?:AbortSignal)=>send<Blob>(path,{signal},true);
