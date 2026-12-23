import { BadRequestException, Injectable } from '@nestjs/common';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { PrismaService } from '../prisma/prisma.service';

function fail(message:string):never {throw new BadRequestException(message);}
function encryptionKey(){
  const raw=process.env.COMMUNITY_SECRET_KEY || '';
  if(!/^[a-f0-9]{64}$/i.test(raw)) fail('کلید رمزگذاری سرور تنظیم نشده است.');
  return Buffer.from(raw,'hex');
}
export function seal(value:string, scope:string){
  const iv=randomBytes(12);
  const c=createCipheriv('aes-256-gcm',encryptionKey(),iv);
  c.setAAD(Buffer.from(scope));
  const body=Buffer.concat([c.update(value,'utf8'),c.final()]);
  return Buffer.concat([iv,c.getAuthTag(),body]).toString('base64');
}
export function open(value:string, scope:string){
  const data=Buffer.from(value,'base64');
  const c=createDecipheriv('aes-256-gcm',encryptionKey(),data.subarray(0,12));
  c.setAAD(Buffer.from(scope));
  c.setAuthTag(data.subarray(12,28));
  return Buffer.concat([c.update(data.subarray(28)),c.final()]).toString('utf8');
}
export function validateEndpoint(base:string){
  const allowed=(process.env.COMMUNITY_AI_BASES || 'https://api.openai.com/v1').split(',').map(s=>s.trim().replace(/\/+$/,''));
  if(!allowed.includes(base) || !/^https:\/\/[\w.-]+(:\d+)?(\/[\w.-]+)*$/.test(base)) fail('این نشانی در فهرست مجاز سرور نیست.');
}

const model=z.string().trim().max(128);
const limit=z.number().int().min(0).max(10000000);
export const aiPolicy=z.object({
  productModel:model, fallbackEndpoint:z.string().trim().max(400), fallbackModel:model,
  fallbackKey:z.string().max(4096).regex(/^[!-~]*$/).default(''), clearFallback:z.boolean(),
  dailyLimit:limit, monthlyLimit:limit, rate:z.number().min(0).max(100000)
}).strict();
type Policy={product_model:string|null;fallback_endpoint:string|null;fallback_model:string|null;fallback_secret:string|null;
 daily_limit:number;monthly_limit:number;rate:number;endpoint:string|null;model:string|null;secret:string|null};
const completion=z.object({usage:z.object({total_tokens:limit.optional()}).nullish(),
 choices:z.array(z.object({message:z.object({content:z.string().max(100000)})})).min(1)});

@Injectable()
export class CentralAiService {
 constructor(private readonly db:PrismaService){}
 private async config(){
   return (await this.db.$queryRaw<Policy[]>`SELECT product_model,fallback_endpoint,fallback_model,fallback_secret,
     daily_limit,monthly_limit,token_rate::float8 AS rate,endpoint,model,secret FROM community_world_settings WHERE id=1`)[0];
 }
 async policy(){
   const p=await this.config();
   return {productModel:p.product_model||'',fallbackEndpoint:p.fallback_endpoint||'',fallbackModel:p.fallback_model||'',
     hasFallback:!!p.fallback_secret,dailyLimit:p.daily_limit,monthlyLimit:p.monthly_limit,rate:p.rate};
 }
 async save(input:z.infer<typeof aiPolicy>){
   const base=input.fallbackEndpoint.replace(/\/+$/,'');
   if(base)validateEndpoint(base);
   if((base&&!input.fallbackModel)||(input.fallbackKey&&!base))fail('نشانی و مدل سرویس پشتیبان لازم است.');
   const key=input.fallbackKey?seal(input.fallbackKey,base):null;
   await this.db.$executeRaw`UPDATE community_world_settings SET product_model=${input.productModel},
    fallback_model=${input.fallbackModel},fallback_endpoint=${base},
    fallback_secret=CASE WHEN ${input.clearFallback} THEN NULL WHEN ${key}::text IS NOT NULL THEN ${key}
      WHEN fallback_endpoint=${base} THEN fallback_secret ELSE NULL END,
    daily_limit=${input.dailyLimit},monthly_limit=${input.monthlyLimit},token_rate=${input.rate} WHERE id=1`;
   return true;
 }
 // Reserve one outbound call under a short transaction. Never hold the lock during inference.
 private reserve(kind:string,model:string,backup:boolean){
   return this.db.$transaction(async tx=>{
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(7291030)`;
    const [row]=await tx.$queryRaw<{id:bigint}[]>`
     WITH counts AS (
      SELECT count(*) FILTER(WHERE created_at >= date_trunc('day',now(),'Asia/Tehran')) AS today,count(*) AS month
       FROM community_world_events WHERE kind IN ('ai','product_ai') AND created_at>=date_trunc('month',now(),'Asia/Tehran')
     )
     INSERT INTO community_world_events(kind,success,model,note)
     SELECT ${kind},false,${model},${backup?'در حال اجرا · پشتیبان':'در حال اجرا'}
     FROM community_world_settings,counts WHERE id=1 AND (daily_limit=0 OR today<daily_limit)
      AND (monthly_limit=0 OR month<monthly_limit) RETURNING id`;
    if(!row)fail('سقف درخواست روزانه یا ماهانهٔ هوش مصنوعی پر شده است.');
    return row.id;
   });
 }
 async complete<T>(kind:'ai'|'product_ai',system:string,prompt:string,parse:(text:string)=>T){
   const p=await this.config();
   const primary=kind==='product_ai'&&p.product_model?p.product_model:p.model;
   if(!p.endpoint||!primary||!p.secret)fail('ابتدا سرویس اصلی هوش مصنوعی را تنظیم کنید.');
   const providers=[{base:p.endpoint,model:primary,key:p.secret}];
   if(p.fallback_endpoint&&p.fallback_model&&p.fallback_secret)
     providers.push({base:p.fallback_endpoint,model:p.fallback_model,key:p.fallback_secret});
   for(const [index,provider] of providers.entries()){
     validateEndpoint(provider.base);
     const id=await this.reserve(kind,provider.model,index>0);
     let tokens=0,ok=false,retry=true,note='خطای اتصال';
     try{
       const response=await fetch(provider.base+'/chat/completions',{method:'POST',redirect:'error',signal:AbortSignal.timeout(42000),
        headers:{Authorization:'Bearer '+open(provider.key,provider.base),'Content-Type':'application/json'},
        body:JSON.stringify({model:provider.model,messages:[{role:'system',content:system},{role:'user',content:prompt}]})});
       retry=response.status===429||response.status>=500;
       if(!response.ok){note='HTTP '+response.status;throw Error();}
       note='خروجی نامعتبر';
       const result=completion.parse(await response.json());
       tokens=result.usage?.total_tokens??0;
       const output=parse(result.choices[0].message.content.trim());
       ok=true;note='موفق';
       return output;
     }catch{
       if(!retry||index===providers.length-1)fail('تولید محتوا انجام نشد · '+note);
     }finally{
       await this.db.$executeRaw`UPDATE community_world_events SET success=${ok},amount=${tokens},
        cost_usd=${tokens && p.rate ? tokens*p.rate/1000000 : null}::numeric,
        note=${note+(index?' · پشتیبان':'')} WHERE id=${id}`;
     }
   }
   return fail('سرویس هوش مصنوعی در دسترس نیست.');
 }
}
