import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync,existsSync,unlinkSync} from 'node:fs';
import {PrismaClient} from '@prisma/client';
import pg from 'pg';
import {resolve,basename,sep} from 'node:path';
import {releaseOrderStock} from './lib/inventory-cleanup.mjs';
const env=Object.fromEntries(readFileSync('apps/backend/.env','utf8').split(/\r?\n/).flatMap(l=>{const m=l.match(/^([A-Z_]+)=(.*)$/);return m?[[m[1],m[2].replace(/^['"]|['"]$/g,'')]]:[]}));
assert.ok(['localhost','127.0.0.1'].includes(new URL(env.DATABASE_URL).hostname));
const prisma=new PrismaClient({datasources:{db:{url:env.DATABASE_URL}}});
const db=new pg.Client({connectionString:env.DATABASE_URL});
let token,userId,testProductId,testCouponId,uploadedPath;const orders=[];
async function api(path,data){const r=await fetch('http://localhost:3000'+path,{method:data?'POST':'GET',headers:{...(token?{Authorization:`Bearer ${token}`} :{}),'Content-Type':'application/json'},...(data?{body:JSON.stringify(data)}:{})});const b=await r.json();return b;}
async function order(data){const b=await api('/api/orders',data);if(b.data?.id)orders.push(b.data.id);assert.ok(b.success,JSON.stringify(b));return b.data;}
try{
 await db.connect();
 const phone='0999'+String(Date.now()).slice(-7);
 const auth=await api('/api/auth/register',{phone,password:'Test-'+randomUUID(),displayName:'Disposable checkout test'});
 assert.ok(auth.success);token=auth.data.accessToken;userId=auth.data.user.id;
 const catalog=await api('/api/games');assert.ok(catalog.success&&!catalog.demo);
 const product=catalog.data.find(p=>p.inStock&&!p.isComingSoon&&p.priceToman>0);
 const address=await api('/api/me/addresses',{title:'Test only',recipientName:'Test recipient',phone,province:'Tehran',city:'Tehran',postalCode:'1234567890',fullAddress:'TEST DO NOT SHIP',isDefault:true});assert.ok(address.success);
 const shipping=await api('/api/shipping/methods/public?productId='+product.id);assert.ok(shipping.data.length);
 const method=shipping.data[0];
 const invalid=await api('/api/coupons/validate',{code:randomUUID(),items:[{productId:product.id,quantity:1}]});assert.ok(!invalid.data?.valid);
 const publisherId=product.vendorId||product.vendor?.id;
 const fixture=await prisma.product.create({data:{slug:'checkout-test-'+randomUUID(),publisherId,titleFa:'Disposable checkout test',status:'active',priceToman:100000n,originalPriceToman:120000n,installmentSupported:true,payload:{editions:[{id:'paid',name:'Special',priceModifierToman:50000,inStock:true},{id:'soldout',name:'Unavailable',inStock:false}]}}});testProductId=fixture.id;
 const customer=await prisma.customer.findUniqueOrThrow({where:{userId}});
 await prisma.wallet.upsert({where:{customerId:customer.id},create:{customerId:customer.id,balanceToman:10000000n},update:{balanceToman:10000000n}});
 const base={items:[{productId:fixture.id,editionId:'paid',quantity:1,shippingMethodId:method.id}],addressId:address.data.id,customerNotes:'TEST DO NOT FULFIL'};
 const refused=await api('/api/orders',{...base,items:[{...base.items[0],editionId:'soldout'}],paymentMethod:'wallet'});assert.ok(!refused.success);
 const coupon=await prisma.coupon.create({data:{code:('TEST-'+randomUUID()).toUpperCase(),kind:'percentage',value:10}});testCouponId=coupon.id;
 const quoted=await api('/api/coupons/validate',{code:coupon.code,items:base.items});assert.ok(quoted.data?.valid,JSON.stringify(quoted));assert.equal(Number(quoted.data.discountToman),15000);
 const cash=await order({...base,couponCode:coupon.code,paymentMethod:'wallet'});
 assert.equal(Number((await prisma.order.findUniqueOrThrow({where:{id:cash.id}})).discountToman),15000);

 const line=await prisma.orderItem.findFirstOrThrow({where:{orderId:cash.id}});
 assert.equal(line.unitPriceToman,150000n);assert.equal(line.originalUnitPriceToman,170000n);assert.equal(line.editionName,'Special');
 assert.equal((await prisma.order.findUniqueOrThrow({where:{id:cash.id}})).customerNotes,base.customerNotes);
 assert.equal((await prisma.payment.findFirstOrThrow({where:{orderId:cash.id}})).status,'succeeded');
 const plan=await prisma.paymentPlan.findFirst({where:{isActive:true,installmentCount:{gt:1}}});assert.ok(plan);
 await prisma.productPaymentPlan.create({data:{productId:fixture.id,paymentPlanId:plan.id}});
 const inst=await order({...base,items:[{...base.items[0],installmentPlanId:plan.id}],paymentMethod:'card_to_card',walletFirstInstallment:true});
 const schedule=await prisma.paymentInstallment.findMany({where:{orderId:inst.id},orderBy:{installmentNumber:'asc'}});
 assert.ok(schedule.length>1);assert.equal(schedule[0].status,'paid');assert.ok(schedule.slice(1).every(i=>i.status!=='paid'));
 const pixel=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aVocAAAAASUVORK5CYII=','base64');
 const uploaded=await fetch('http://localhost:3000/api/uploads/receipts',{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'image/png','X-File-Name':'disposable-test.png'},body:pixel}).then(r=>r.json());
 assert.ok(uploaded.success);uploadedPath=uploaded.data.path||new URL(uploaded.data.url,'http://localhost:3000').pathname.split('/').pop();
 const card=await order({...base,paymentMethod:'card_to_card',receiptImageUrl:uploaded.data.url});
 assert.equal(card.paymentStatus,'receipt_uploaded');
 assert.notEqual((await prisma.payment.findFirstOrThrow({where:{orderId:card.id}})).status,'succeeded');
 const tracking=await api('/api/orders');assert.ok(tracking.data.some(o=>o.id===inst.id));
 console.log('PASS: auth, catalog, address, shipping, valid coupon on edition, receipt under review, coupon refusal, authoritative edition price and original price, edition snapshot, notes, full wallet, wallet first installment, future installment schedule, order tracking.');
}finally{
 for(const orderId of orders){await releaseOrderStock(db,orderId);await prisma.shipment.deleteMany({where:{orderId}});await prisma.orderEvent.deleteMany({where:{orderId}});await prisma.paymentInstallment.deleteMany({where:{orderId}});await prisma.payment.deleteMany({where:{orderId}});await prisma.orderItem.deleteMany({where:{orderId}});await prisma.order.delete({where:{id:orderId}});}
 if(testCouponId)await prisma.coupon.delete({where:{id:testCouponId}});
 if(testProductId)await prisma.product.delete({where:{id:testProductId}});
 if(userId)await prisma.user.delete({where:{id:userId}});
 if(uploadedPath){const root=resolve('apps/backend',env.UPLOAD_DIR||'uploads');const target=resolve(root,basename(uploadedPath));assert.ok(target.startsWith(root+sep));if(existsSync(target))unlinkSync(target);}
 await prisma.$disconnect();await db.end();console.log('Cleaned up disposable account, orders, stock and product.');
}



