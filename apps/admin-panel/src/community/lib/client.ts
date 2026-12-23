'use client';
import { request } from '../transport';
export * from '../transport';
export const post=<T=unknown>(path:string,body:unknown,method='POST')=>request<T>(path,{method,body:JSON.stringify(body)});
export type Me={user:{id:string;displayName:string};roles:string[];permissions:string[]};
export const can=(me:Me|null,p:string)=>!!me&&(me.roles.some(r=>['admin','super_admin'].includes(r))||me.permissions.includes(p));
export const fa=(value:number|string|null|undefined)=>value===null||value===undefined?'—':typeof value==='number'?value.toLocaleString('fa-IR'):value;
export const date=(value:string)=>new Date(value).toLocaleString('fa-IR',{timeZone:'Asia/Tehran',dateStyle:'medium',timeStyle:'short'});
