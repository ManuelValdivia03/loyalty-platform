import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile,readdir } from 'node:fs/promises';
import { randomBytes,randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { PGlite } from '@electric-sql/pglite';
import { createApp } from '../../app.js';
import { tokenHash } from '../auth/auth.store.js';
import { businessInput,businessSlug } from './business.store.js';

test('perfiles: validación, categorías y slug estable',()=>{
  assert.deepEqual(businessInput({name:' Café bonito ',category:'cafe',city:' Coatepec '}),{name:'Café bonito',category:'cafe',city:'Coatepec'});
  assert.equal(businessInput({name:'A',category:'cafe',city:'Coatepec'}),null);
  assert.equal(businessInput({name:'Café',category:'invalid',city:'Coatepec'}),null);
  assert.equal(businessSlug('Café Ñandú!', '12345678-1234-1234-1234-123456789abc'),'cafe-nandu-12345678123412341234123456789abc');
});

test('establecimientos: alta atómica, prueba de siete días, aislamiento, roles y expiración',async()=>{
  const db=new PGlite();
  const directory=new URL('../../../../database/migrations/',import.meta.url);
  for(const file of (await readdir(directory)).filter(x=>/^\d+_.+\.sql$/.test(x)).sort())await db.exec(await readFile(new URL(file,directory),'utf8'));
  async function account(email:string){
    const id=(await db.query<{id:string}>("INSERT INTO users(name,email,password_hash) VALUES ('Demo',$1,'test-only') RETURNING id",[email])).rows[0]!.id;
    const token=randomBytes(32).toString('hex');
    await db.query("INSERT INTO auth_sessions(token_hash,user_id,expires_at) VALUES ($1,$2,now()+interval '1 hour')",[tokenHash(token),id]);
    return {id,cookie:'loyalty_session='+token};
  }
  const owner=await account('owner@example.com'), employee=await account('employee@example.com'), other=await account('other@example.com');
  const server=createApp(async()=>{}, {db,secureCookies:false,allowedOrigins:['http://localhost:5173']}).listen(0,'127.0.0.1');
  try {
    await once(server,'listening');
    const address=server.address();assert.ok(address&&typeof address!=='string');
    const base='http://127.0.0.1:'+address.port+'/api/businesses';
    const call=(path:string,method='GET',cookie='',body?:unknown,key?:string,origin='http://localhost:5173')=>fetch(base+path,{method,
      headers:{Cookie:cookie,Origin:origin,...(body!==undefined?{'Content-Type':'application/json'}:{}),...(key?{'Idempotency-Key':key}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});
    const input={name:'Café de prueba',category:'cafe',city:'Coatepec',priceCents:0,status:'active',user_id:other.id,trialDays:99};
    const key=randomUUID();
    assert.equal((await call('','GET')).status,401);
    assert.equal((await call('','POST','',input,key)).status,401);
    assert.equal((await call('','POST',owner.cookie,input,key,'https://evil.example')).status,403);
    assert.equal((await call('','POST',owner.cookie,input)).status,400);
    assert.equal((await call('','POST',owner.cookie,{...input,category:'invalid'},key)).status,400);
    // Si falla la suscripción, tampoco debe persistir el negocio ni su propietario.
    await db.exec("ALTER TABLE subscriptions ADD CONSTRAINT test_fail_trial CHECK (price_cents<>29900) NOT VALID");
    assert.equal((await call('','POST',owner.cookie,input,key)).status,500);
    assert.equal((await db.query('SELECT id FROM businesses')).rows.length,0);
    assert.equal((await db.query('SELECT business_id FROM business_users')).rows.length,0);
    await db.exec("ALTER TABLE subscriptions DROP CONSTRAINT test_fail_trial");
    const created=await call('','POST',owner.cookie,input,key);
    assert.equal(created.status,201);
    const {business:b}=await created.json();
    assert.equal(b.role,'owner');assert.equal(b.canOperate,true);assert.equal(b.status,'active');
    assert.equal(b.subscription.status,'trial');assert.equal(b.subscription.priceCents,29900);assert.equal(b.subscription.currency,'MXN');
    assert.equal(b.subscription.remainingDays,7);
    assert.equal(new Date(b.subscription.endsAt).getTime()-new Date(b.subscription.startsAt).getTime(),168*60*60*1000);
    const retry=await call('','POST',owner.cookie,input,key);assert.equal(retry.status,200);
    assert.equal((await retry.json()).business.id,b.id);
    assert.equal((await db.query('SELECT id FROM subscriptions')).rows.length,1);
    const list=await call('','GET',owner.cookie);assert.equal((await list.json()).businesses.length,1);
    assert.equal(list.headers.get('cache-control'),'no-store');
    assert.deepEqual((await (await call('','GET',other.cookie)).json()).businesses,[]);
    assert.equal((await call('/'+b.id,'GET',other.cookie)).status,404);
    assert.equal((await call('/'+b.id,'PATCH',other.cookie,{name:'No',category:'beauty',city:'Xalapa'})).status,403);
    await db.query("INSERT INTO business_users(business_id,user_id,role) VALUES ($1,$2,'employee')",[b.id,employee.id]);
    const staff=await call('/'+b.id,'GET',employee.cookie);assert.equal(staff.status,200);
    assert.equal((await staff.json()).business.role,'employee');
    assert.equal((await call('/'+b.id,'PATCH',employee.cookie,input)).status,403);
    const patch=await call('/'+b.id,'PATCH',owner.cookie,{name:'Café editado',category:'beauty',city:'Xalapa',status:'suspended',priceCents:0});
    assert.equal(patch.status,200);const changed=(await patch.json()).business;
    assert.equal(changed.name,'Café editado');assert.equal(changed.category,'beauty');assert.equal(changed.slug,b.slug);
    assert.equal(changed.status,'active');assert.equal(changed.subscription.priceCents,29900);
    assert.equal(changed.subscription.endsAt,b.subscription.endsAt);
    await db.query("UPDATE subscriptions SET starts_at=now()-interval '8 days',ends_at=now()-interval '1 day' WHERE business_id=$1",[b.id]);
    const expired=(await (await call('/'+b.id,'GET',owner.cookie)).json()).business;
    assert.equal(expired.subscription.status,'expired');assert.equal(expired.subscription.remainingDays,0);assert.equal(expired.canOperate,false);
    const expiredRetry=(await (await call('','POST',owner.cookie,input,key)).json()).business;
    assert.equal(expiredRetry.id,b.id);assert.equal(expiredRetry.subscription.status,'expired');
    await db.query("UPDATE businesses SET status='suspended' WHERE id=$1",[b.id]);
    assert.equal((await call('/'+b.id,'PATCH',owner.cookie,input)).status,403);
    const suspended=(await (await call('/'+b.id,'GET',owner.cookie)).json()).business;
    assert.equal(suspended.status,'suspended');assert.equal(suspended.canOperate,false);
    const second=await call('','POST',owner.cookie,input,randomUUID());assert.equal(second.status,201);
    assert.notEqual((await second.json()).business.id,b.id);
    const another=await call('','POST',other.cookie,input,key);assert.equal(another.status,201);
    assert.equal((await db.query('SELECT id FROM businesses')).rows.length,3);
    assert.equal((await db.query('SELECT id FROM subscriptions')).rows.length,3);
  } finally {
    await new Promise<void>((resolve,reject)=>server.close(err=>err?reject(err):resolve()));
    await db.close();
  }
});
