import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {previewDatabase,previewMidtrans} from '../scripts/preview-db.mjs';
import worker from '../dist/server/index.js';

test('admin sessions, reusable vouchers, settlement, reporting, and parallel photo downloads', {timeout:10000}, async context=>{
  const database = previewDatabase();
  const midtrans = previewMidtrans();
  context.mock.method(globalThis,'fetch',midtrans.fetch);
  const uploads = [];
  let failUpload = false;
  const uploadStarted = Promise.withResolvers();
  const finishUpload = Promise.withResolvers();
  const albumAdapter = {
    async upload(publicId,file) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      uploads.push({publicId,bytes});
      if (bytes[3]===227) {
        uploadStarted.resolve();
        await finishUpload.promise;
      }
      if (failUpload) throw Error('Fixture upload failure');
    },
    download(publicId,until) { return 'https://api.cloudinary.com/test/download?format=jpg&public_id='+publicId+'&expiry='+until; }
  };
  const env = {DB:database,PHOTO_ALBUMS:albumAdapter,ADMIN_USERNAME:'operator',ADMIN_PASSWORD:'fixture-password-123',MIDTRANS_SANDBOX_SERVER_KEY:'SB-fixture-server-key'};
  const origin = 'https://photobox.test';
  let cashierCookie;
  const call = async (path, body, options={})=>{
    const headers = new Headers({'Origin':origin,'Content-Type':'application/json'});
    if (options.cashier && cashierCookie) headers.set('Cookie',cashierCookie);
    const response = await worker.fetch(new Request(origin+'/api/'+path,{
      method:body===undefined?'GET':'POST',headers,body:body===undefined?undefined:JSON.stringify(body)
    }),env);
    return {status:response.status,payload:await response.json(),cookie:response.headers.get('Set-Cookie')};
  };
  const newId = ()=>randomBytes(32).toString('hex');
  assert.deepEqual((await call('shop')).payload,{price:35000,countdown:3,mode:'sandbox',ready:true,photoAlbum:true});
  assert.equal((await call('cashier/login',{username:'operator',password:'wrong'})).status,401);
  const login = await call('cashier/login',{username:'operator',password:'fixture-password-123'});
  assert.equal(login.status,200);
  assert.match(login.cookie,/HttpOnly; SameSite=Strict; Secure/);
  cashierCookie = login.cookie.split(';')[0];
  assert.equal((await call('cashier/voucher',{})).status,401);
  assert.equal((await call('cashier/voucher',{code:'! invalid'},{cashier:true})).status,400);
  const {payload:voucher} = await call('cashier/voucher',{code:'obor2026'},{cashier:true});
  assert.equal(voucher.code,'OBOR2026');
  assert.equal((await call('cashier/voucher',{code:'OBOR2026'},{cashier:true})).status,409);
  const createdPromos = await Promise.all(Array.from({length:5},()=>call('cashier/voucher',{},{cashier:true})));
  assert.equal(createdPromos.filter(item=>item.status===201).length,4);
  assert.equal(createdPromos.filter(item=>item.status===409).length,1);
  const toReplace = createdPromos.find(item=>item.status===201).payload.code;
  assert.equal((await call('cashier/voucher/revoke',{code:toReplace},{cashier:true})).status,200);
  assert.equal((await call('quote',{code:toReplace})).status,409);
  const custom = await call('cashier/voucher',{code:'poseindah123'},{cashier:true});
  assert.equal(custom.status,201);
  assert.equal((await call('quote',{code:'poseindah123'})).payload.total,30000);
  const quote = await call('quote',{code:voucher.code.slice(0,4)+'-'+voucher.code.slice(4)});
  assert.deepEqual(quote.payload,{baseAmount:35000,discount:5000,total:30000});
  const trialId = newId();
  await database.prepare(`INSERT INTO orders (id,reference,base_amount,discount,total,mode,status,created_at,is_trial)
    VALUES (?,?,35000,0,35000,'sandbox','pending',?,1)`).bind(trialId,trialId,Date.now()).run();
  assert.equal((await call('order/start',{id:trialId})).status,410);
  assert.equal((await call('order/status',{id:trialId})).status,410);
  assert.equal((await call('order/simulate',{id:trialId})).status,404);
  assert.equal((await call('cashier/config',{mode:'trial',countdown:3},{cashier:true})).status,400);
  env.MIDTRANS_SANDBOX_SERVER_KEY = '';
  assert.equal((await call('shop')).payload.ready,false);
  assert.equal((await call('order/start',{id:newId()})).status,503);
  assert.equal(midtrans.transactions.size,0);
  env.MIDTRANS_SANDBOX_SERVER_KEY = 'SB-fixture-server-key';
  const fullPriceId = newId();
  assert.equal((await call('order/start',{id:fullPriceId})).payload.total,35000);
  assert.equal((await call('order/cancel',{id:fullPriceId})).payload.status,'canceled');

  const sandboxVoucher = voucher;
  const id = newId();
  const created = await call('order/start',{id,code:sandboxVoucher.code});
  assert.equal((await call('order/simulate',{id})).status,404);
  assert.equal(created.status,200);
  assert.equal(created.payload.status,'pending');
  assert.equal(created.payload.total,30000);
  assert.equal(await database.prepare('SELECT promo_code FROM orders WHERE id=?').bind(id).first('promo_code'),voucher.code);
  assert.match(created.payload.qr,/api\.sandbox\.midtrans\.com/);
  const midtransExpiry = midtrans.transactions.get(created.payload.reference).expiry_time;
  assert.equal(created.payload.expiresAt,Date.parse(midtransExpiry.replace(' ','T')+'+07:00'));
  assert(created.payload.expiresAt-created.payload.serverNow>14*60000);
  await database.prepare('UPDATE orders SET qr_expires_at=NULL, provider_checked_at=0 WHERE id=?').bind(id).run();
  assert.equal((await call('order/status',{id})).payload.expiresAt,created.payload.expiresAt);
  assert.equal((await call('order/start',{id:newId(),code:sandboxVoucher.code})).status,200);
  assert.equal((await call('order/complete',{id})).status,409);
  const transaction = midtrans.transactions.get(created.payload.reference);
  transaction.transaction_status = 'settlement';
  transaction.gross_amount = '24000.00';
  await database.prepare('UPDATE orders SET provider_checked_at=0 WHERE id=?').bind(id).run();
  assert.equal((await call('order/status',{id})).status,502);
  assert.equal((await call('order/complete',{id})).status,409);
  transaction.gross_amount = '30000.00';
  await database.prepare('UPDATE orders SET provider_checked_at=0 WHERE id=?').bind(id).run();
  assert.equal((await call('order/status',{id})).payload.status,'paid');
  assert.equal((await call('order/complete',{id})).payload.status,'completed');
  assert.equal((await call('order/complete',{id})).payload.status,'completed');
  assert.equal((await call('quote',{code:voucher.code})).status,200);

  const album = (session,marker=224,requestOrigin=origin,variant='current') => {
    const photoBytes = Uint8Array.of(255,216,255,marker,255,217);
    const headers = new Headers({Origin:requestOrigin,'X-Photo-Session':session});
    let body = photoBytes;
    if (variant === 'current') headers.set('Content-Type','image/jpeg');
    else {
      body = new FormData();
      body.set('pose-1',new Blob(['unused'],{type:'image/jpeg'}),'pose-1.jpg');
      if (variant==='legacy') body.set('lembar-cetak',new Blob([photoBytes],{type:'image/jpeg'}),'lembar-cetak.jpg');
    }
    return worker.fetch(new Request(origin+'/api/photo/album',{method:'POST',headers,body}),env);
  };
  assert.equal((await album(newId())).status,403);
  assert.equal((await album(trialId)).status,403);
  assert.equal((await album(id,224,'https://other.test')).status,403);
  assert.equal((await album(id,224,origin,'missing')).status,400);
  const [first,second] = await Promise.all([album(id),album(id)]);
  const published = [first,second].find(response=>response.status===200);
  assert(published);
  const {url,expiresAt}=await published.json();
  assert.match(url,/^https:\/\/api\.cloudinary\.com/);
  assert(expiresAt>Date.now());
  assert(!url.includes(id));
  assert.equal(new URL(url).searchParams.get('format'),'jpg');
  assert.equal((await album(id)).status,200);
  assert.equal(uploads.length,1);
  assert.deepEqual(uploads[0].bytes,Uint8Array.of(255,216,255,224,255,217));
  failUpload = true;
  assert.equal((await album(id,225)).status,502);
  failUpload = false;
  assert.equal((await album(id,225)).status,200);
  assert.equal((await album(id,226,origin,'legacy')).status,200);
  assert.deepEqual(uploads.at(-1).bytes,Uint8Array.of(255,216,255,226,255,217));
  for (const slot of [1,2,3]) {
    await database.prepare(`INSERT INTO photo_albums (album_key,order_id,slot,status,updated_at)
      VALUES (?,?,?,'ready',?)`).bind('legacy-'+slot,id,slot,Date.now()).run();
  }
  const slowRequest = album(id,227);
  await uploadStarted.promise;
  try {
    assert.equal((await album(id,227)).status,409);
    const another = await album(id,228);
    assert.equal(another.status,200);
    const previous = await album(id);
    assert.equal(previous.status,200);
    assert.equal((await previous.json()).url,url);
  } finally {
    finishUpload.resolve();
  }
  const finished = await slowRequest;
  assert.equal(finished.status,200);
  assert.notEqual((await finished.json()).url,url);
  assert.equal(uploads.filter(upload=>upload.bytes[3]===227).length,1);
  const saved=await database.prepare("SELECT COUNT(*) AS count FROM photo_albums WHERE order_id=? AND status='ready'").bind(id).first('count');
  assert.equal(saved,8);
  env.PHOTO_ALBUMS = null;
  assert.equal((await album(id)).status,503);
  assert.equal((await call('shop')).payload.photoAlbum,false);
  env.PHOTO_ALBUMS = albumAdapter;

  const downloadOnlyId = newId();
  await database.prepare(`INSERT INTO orders (id,reference,base_amount,discount,total,mode,status,created_at)
    VALUES (?,?,35000,0,35000,'sandbox','expired',?)`).bind(downloadOnlyId,downloadOnlyId,Date.now()-48*3600000).run();
  assert.equal((await album(downloadOnlyId)).status,403);
  env.PAYMENT_MODE = 'sandbox';
  const unpaidDownload = await album(downloadOnlyId);
  assert.equal(unpaidDownload.status,200);
  assert((await unpaidDownload.json()).expiresAt > Date.now()+23*3600000);
  assert.equal((await album(trialId)).status,200);
  assert.equal((await album(newId())).status,403);
  assert.equal((await call('order/complete',{id:downloadOnlyId})).status,409);
  const expired = await database.prepare('SELECT status,paid_at FROM orders WHERE id=?').bind(downloadOnlyId).first();
  assert.equal(expired.status,'expired');
  assert.equal(expired.paid_at,null);
  env.PAYMENT_MODE = undefined;

  env.PAYMENT_MODE = 'sandbox';
  env.PHOTOBOX_ACCESS_CODES = 'kodeuji,contohakses';
  assert.equal((await call('shop')).payload.passwordAccess,true);
  assert.equal((await call('order/start',{id:newId()})).status,409);
  assert.equal((await call('order/access',{id:newId(),password:'salah'})).status,403);
  for (let i=0;i<2;i++) {
    const codeId=newId();
    const opened=await call('order/access',{id:codeId,password:'KodeUji'});
    assert.equal(opened.status,200);
    assert.equal(opened.payload.total,0);
    assert.equal(opened.payload.mode,'trial');
    assert.equal((await call('order/status',{id:codeId})).status,200);
    assert.equal((await album(codeId)).status,200);
    assert.equal((await call('order/complete',{id:codeId})).payload.status,'completed');
    assert.equal((await call('order/status',{id:codeId})).status,410);
  }
  env.PAYMENT_MODE = 'production';
  assert.equal((await call('order/access',{id:newId(),password:'kodeuji'})).status,404);
  env.PAYMENT_MODE = undefined;
  env.PHOTOBOX_ACCESS_CODES = undefined;

  const ledger = await call('cashier/dashboard',undefined,{cashier:true});
  assert.equal(ledger.payload.metrics.revenue,30000);
  assert.equal(ledger.payload.metrics.total,1);
  assert.equal(ledger.payload.pending,1);
  assert(ledger.payload.latest.some(order=>order.mode==='sandbox' && order.status==='completed'));
  assert.equal(ledger.payload.promos.length,5);
  assert(ledger.payload.latest.every(order=>order.mode==='sandbox'));
  const time = Date.now();
  const day = 86400000;
  const offset = 8 * 3600000;
  const local = new Date(time+offset);
  const today = Date.UTC(local.getUTCFullYear(),local.getUTCMonth(),local.getUTCDate())-offset;
  const week = today - (local.getUTCDay()+6)%7 * day;
  const month = Date.UTC(local.getUTCFullYear(),local.getUTCMonth(),1)-offset;
  const businessPayments = [time,today-1,week-1,month-1];
  for (const at of businessPayments) {
    const orderId = newId();
    await database.prepare(`INSERT INTO orders (id,reference,base_amount,discount,total,mode,status,created_at,paid_at)
      VALUES (?,?,35000,0,35000,'production','paid',?,?)`).bind(orderId,orderId,at,at).run();
  }
  assert.equal((await call('cashier/dashboard',undefined,{cashier:true})).payload.metrics.revenue,30000);
  env.PAYMENT_MODE = 'production';
  const productionLedger = (await call('cashier/dashboard',undefined,{cashier:true})).payload;
  assert(productionLedger.latest.every(order=>order.mode==='production'));
  assert.equal(productionLedger.pending,0);
  assert.deepEqual(productionLedger.metrics,{
    total:4,revenue:140000,today:1,week:businessPayments.filter(at=>at>=week).length,
    month:businessPayments.filter(at=>at>=month).length
  });

  env.PAYMENT_MODE = 'sandbox';
  const next = sandboxVoucher;
  const canceledId = newId();
  assert.equal((await call('order/start',{id:canceledId,code:next.code})).payload.status,'pending');
  assert.equal((await call('order/cancel',{id:canceledId})).payload.status,'canceled');
  assert.equal((await call('order/start',{id:newId(),code:next.code})).payload.total,30000);
  await database.prepare("UPDATE promo_codes SET revoked_at=?, active_slot=NULL WHERE code=?").bind(Date.now(),voucher.code).run();
  await database.prepare("INSERT INTO promo_codes (code,active_slot,created_at) VALUES ('TEST',1,?)").bind(Date.now()).run();
  assert.equal((await call('quote',{code:'test'})).payload.total,30000);
  env.PAYMENT_MODE = 'sandbox';
  assert.equal((await call('cashier/config',{mode:'production',countdown:5},{cashier:true})).status,409);
  assert.equal((await call('cashier/config',{countdown:5},{cashier:true})).status,200);
  assert.equal((await call('shop')).payload.countdown,5);
  env.PAYMENT_MODE = 'production';
  assert.equal((await call('shop')).payload.mode,'production');
  assert.equal((await call('shop')).payload.ready,false);
  assert.equal((await call('quote',{code:'TEST'})).status,404);
  assert.equal((await call('order/status',{id})).status,410);
  env.ADMIN_PASSWORD = 'rotated-fixture-password-456';
  assert.equal((await call('cashier/dashboard',undefined,{cashier:true})).status,401);
});
