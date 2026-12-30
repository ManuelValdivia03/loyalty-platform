import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {randomBytes,randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {PGlite} from '@electric-sql/pglite';
import {createApp} from '../../app.js';
import {tokenHash} from '../auth/auth.store.js';
import {programInput,customerInput} from './loyalty.store.js';

test('datos válidos para programa y cliente',()=>{
  assert.equal(programInput({name:'Programa',requiredStamps:0,rewardDescription:'Premio',expiryDays:null,primaryColor:'#112233'}),null);
  assert.equal(programInput({name:'Programa',requiredStamps:5,rewardDescription:'Premio',expiryDays:null,primaryColor:'javascript:alert(1)'}),null);
  assert.deepEqual(customerInput({name:' Andrea ',email:' ANDREA@EXAMPLE.COM '}),{name:'Andrea',email:'andrea@example.com'});
  assert.equal(customerInput({name:'Andrea',email:'a@@example.com'}),null);
});

test('fidelización: programa, emisión atómica, privacidad, aislamiento y suscripción vigente',async()=>{
  const db=new PGlite();
  const directory=new URL('../../../../database/migrations/',import.meta.url);
  for(const file of (await readdir(directory)).filter(x=>/^\d+_.+\.sql$/.test(x)).sort())await db.exec(await readFile(new URL(file,directory),'utf8'));
  async function session(email:string){
    const user=(await db.query<{id:string}>("INSERT INTO users(name,email,password_hash) VALUES ('Demo',$1,'test-only') RETURNING id",[email])).rows[0]!;
    const token=randomBytes(32).toString('hex');
    await db.query("INSERT INTO auth_sessions(token_hash,user_id,expires_at) VALUES ($1,$2,now()+interval '1 hour')",[tokenHash(token),user.id]);
    return {id:user.id,cookie:'loyalty_session='+token};
  }
  const owner=await session('owner@demo.example'),employee=await session('staff@demo.example'),other=await session('other@demo.example');
  const server=createApp(async()=>{}, {db,secureCookies:false,allowedOrigins:['http://localhost:5173']}).listen(0,'127.0.0.1');
  try{
    await once(server,'listening');const address=server.address();assert.ok(address&&typeof address!=='string');
    const base='http://127.0.0.1:'+address.port+'/api';
    const call=(path:string,method='GET',cookie='',body?:unknown,key?:string,origin='http://localhost:5173')=>fetch(base+path,{method,
      headers:{Cookie:cookie,Origin:origin,...(body!==undefined?{'Content-Type':'application/json'}:{}),...(key?{'Idempotency-Key':key}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});
    async function create(user:typeof owner,name:string){const r=await call('/businesses','POST',user.cookie,{name,category:'cafe',city:'Coatepec'},randomUUID());assert.equal(r.status,201);return (await r.json()).business;}
    const b=await create(owner,'Negocio A'),b2=await create(other,'Negocio B');
    await db.query("INSERT INTO business_users(business_id,user_id,role) VALUES ($1,$2,'employee')",[b.id,employee.id]);
    const path='/businesses/'+b.id,path2='/businesses/'+b2.id;
    const program={name:'Sellos',requiredStamps:5,rewardDescription:'Un café',expiryDays:30,primaryColor:'#285B46'};
    const client={name:'Cliente Demo',email:'cliente@example.com'};
    assert.equal((await call(path+'/program')).status,401);
    assert.equal((await call(path+'/program','PUT',other.cookie,program)).status,404);
    assert.equal((await call(path+'/program','PUT',employee.cookie,program)).status,403);
    assert.equal((await call(path+'/customers','POST',owner.cookie,client)).status,409);
    const saved=await call(path+'/program','PUT',owner.cookie,program);assert.equal(saved.status,200);
    const p=(await saved.json()).program;assert.equal(p.requiredStamps,5);assert.equal(p.rulesLocked,false);
    assert.equal((await call(path+'/program','PUT',owner.cookie,{...program,requiredStamps:7})).status,200);
    assert.equal((await call(path2+'/program','PUT',other.cookie,program)).status,200);
    const join='/public/join/'+b.slug;
    const joinData=await call(join);assert.equal(joinData.status,200);assert.equal((await joinData.json()).program.requiredStamps,7);
    assert.equal((await call(join,'POST','',client)).status,400);
    assert.equal((await call(join,'POST','',{...client,consent:true},undefined,'https://evil.example')).status,403);
    await db.exec("ALTER TABLE loyalty_cards ADD CONSTRAINT test_fail_card CHECK(stamp_count>0) NOT VALID");
    assert.equal((await call(path+'/customers','POST',owner.cookie,client)).status,500);
    assert.equal((await db.query('SELECT id FROM customers')).rows.length,0);
    assert.equal((await db.query<{rules_locked:boolean}>('SELECT rules_locked FROM loyalty_programs WHERE id=$1',[p.id])).rows[0]!.rules_locked,false);
    await db.exec('ALTER TABLE loyalty_cards DROP CONSTRAINT test_fail_card');
    const issued=await call(join,'POST','',{...client,consent:true,stampCount:100});assert.equal(issued.status,201);
    const token=(await issued.json()).qrToken;assert.match(token,/^[a-f0-9-]{36}$/);
    const publicCard=await call('/public/cards/'+token);assert.equal(publicCard.status,200);
    const data=(await publicCard.json()).card;
    assert.equal(data.stampCount,0);assert.equal(data.requiredStamps,7);
    assert.equal(data.businessName,'Negocio A');assert.equal(data.email,undefined);assert.equal(data.name,undefined);assert.equal(data.customer_id,undefined);
    assert.equal(publicCard.headers.get('cache-control'),'no-store');
    const duplicate=await call(join,'POST','',{...client,consent:true});assert.equal(duplicate.status,409);assert.equal((await duplicate.json()).qrToken,undefined);
    assert.equal((await call(path+'/program','PUT',owner.cookie,program)).status,409);
    const style=await call(path+'/program','PUT',owner.cookie,{...program,requiredStamps:7,primaryColor:'#FFCC00'});
    assert.equal(style.status,200);assert.equal((await style.json()).program.rulesLocked,true);
    const staff=await call(path+'/customers','POST',employee.cookie,{name:'Segundo',email:'s@example.com'});assert.equal(staff.status,201);
    assert.equal((await call(path2+'/customers','POST',other.cookie,client)).status,201);
    assert.equal((await call(path+'/customers','GET',other.cookie)).status,404);
    const list=await call(path+'/customers','GET',employee.cookie);assert.equal((await list.json()).customers.length,2);
    const search=await call(path+'/customers?q=cliente','GET',owner.cookie);assert.equal((await search.json()).customers.length,1);
    const otherList=await call(path2+'/customers','GET',other.cookie);assert.equal((await otherList.json()).customers.length,1);
    // Flujo NFC sin sesión de empleado: inscripción vinculada al navegador, lecturas únicas y canje.
    const cookie=issued.headers.get('set-cookie')!.split(';')[0]!;
    assert.match(cookie,/^loyalty_device=/);
    assert.equal((await call(path+'/nfc/demo','POST',other.cookie,{})).status,404);
    assert.equal((await call(path+'/nfc/demo','POST',owner.cookie,{})).status,200);
    assert.equal((await call(path2+'/nfc/demo','POST',other.cookie,{})).status,200);
    assert.equal((await call(path+'/program','PUT',owner.cookie,{...program,requiredStamps:7,stampsPerTap:3,minStampMinutes:0})).status,200);
    async function read(k:string,p=path,who=owner.cookie){
      const r=await call(p+'/nfc/demo/read','POST',who,{kind:k});assert.equal(r.status,200);return r.json();
    }
    async function tap(t:{tagId:string;token:string},device=cookie){
      const r=await call('/public/nfc/'+t.tagId,'POST',device,{demo:t.token});assert.equal(r.status,200);return (await r.json()).result;
    }
    const first=await read('stamp');
    assert.equal((await tap(first,'')).status,'not_linked');
    assert.equal((await tap(await read('stamp',path2,other.cookie))).status,'not_linked');
    assert.equal((await tap(await read('redeem'))).status,'not_ready');
    assert.equal((await tap(first)).stampCount,3);
    assert.equal((await tap(first)).status,'replayed');
    assert.equal((await tap(await read('stamp'))).stampCount,6);
    const full=await tap(await read('stamp'));assert.equal(full.stampCount,7);
    assert.equal((await tap(await read('stamp'))).status,'reward_ready');
    assert.equal((await (await call('/public/cards/'+token)).json()).card.stampCount,7);
    const redemption=await read('redeem'),redeemed=await tap(redemption);
    assert.equal(redeemed.status,'redeemed');assert.equal(redeemed.stampCount,0);assert.ok(redeemed.eventId);
    assert.equal((await tap(redemption)).status,'replayed');
    assert.equal((await tap(await read('redeem'))).status,'not_ready');
    assert.deepEqual((await db.query<{quantity:number}>('SELECT quantity FROM stamp_transactions ORDER BY created_at,id')).rows.map(x=>x.quantity),[3,3,1,-7]);
    assert.equal((await call(path+'/program','PUT',owner.cookie,{...program,requiredStamps:7,stampsPerTap:1,minStampMinutes:60})).status,200);
    assert.equal((await tap(await read('stamp'))).status,'cooldown');
    const pending=await read('stamp');
    await db.query("UPDATE subscriptions SET starts_at=now()-interval '8 days',ends_at=now()-interval '1 day' WHERE business_id=$1",[b.id]);
    assert.equal((await tap(pending)).status,'unavailable');
    assert.equal((await call(join)).status,404);
    assert.equal((await call(path+'/customers','POST',owner.cookie,{name:'Otro',email:'nuevo@example.com'})).status,403);
    assert.equal((await call(path+'/program','PUT',owner.cookie,{...program,requiredStamps:7})).status,403);
    assert.equal((await (await call('/public/cards/'+token)).json()).card.canOperate,false);
  }finally{await new Promise<void>((resolve,reject)=>server.close(err=>err?reject(err):resolve()));await db.close();}
});
