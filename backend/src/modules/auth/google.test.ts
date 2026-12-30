import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { once } from 'node:events';
import { PGlite } from '@electric-sql/pglite';
import { createApp } from '../../app.js';
import { validateGoogleClaims, type GoogleClaims } from './google.js';

test('claims de Google: solo identidades verificadas y correos de autoridad de Google',()=>{
  const base={sub:'123456789',email:'EXAMPLE@gmail.com',email_verified:true,nonce:'a'.repeat(64),name:'Ejemplo'};
  assert.equal(validateGoogleClaims(base)?.email,'example@gmail.com');
  assert.ok(validateGoogleClaims({...base,email:'employee@example.org',hd:'example.org'}));
  for(const invalid of [
    {...base,email_verified:false},{...base,email:'other@example.org'},{...base,nonce:'invalid'},
    {...base,sub:''},{...base,email:'invalid@@gmail.com'},
  ]) assert.equal(validateGoogleClaims(invalid),null);
});

test('Google: alta, desafíos de un solo uso, protección de cuentas y vinculación explícita',async()=>{
  const db=new PGlite();
  for(const file of ['001_initial.sql','002_auth_sessions.sql','003_google_identity.sql']) {
    await db.exec(await readFile(new URL('../../../../database/migrations/'+file,import.meta.url),'utf8'));
  }
  // Se inyecta un verificador de prueba: no se usan credenciales reales ni se contacta Google.
  const tokens=new Map<string,GoogleClaims>();
  const clientId='123-test.apps.googleusercontent.com';
  const server=createApp(async()=>{},{
    db,secureCookies:false,allowedOrigins:['http://localhost:5173'],
    google:{clientId,verify:async token=>{const claims=tokens.get(token);if(!claims)throw new Error('invalid signature');return claims;}}
  }).listen(0,'127.0.0.1');
  try {
    await once(server,'listening');
    const address=server.address();assert.ok(address&&typeof address!=='string');
    const base='http://127.0.0.1:'+address.port+'/api/auth';
    const get=(path:string,cookie='')=>fetch(base+path,{headers:{Cookie:cookie}});
    const post=(path:string,input:unknown,cookie='',origin='http://localhost:5173')=>fetch(base+path,{method:'POST',
      headers:{Cookie:cookie,'Content-Type':'application/json',Origin:origin},body:JSON.stringify(input)});
    const cfg=await get('/google/config');assert.equal((await cfg.json()).clientId,clientId);
    assert.equal((await post('/google/challenge',{},'','https://evil.example')).status,403);
    assert.equal((await post('/google/link/challenge',{})).status,401);
    let n=0;
    async function prepare(email:string,sub:string,opts:{session?:string;claims?:Partial<GoogleClaims>}={}) {
      const route=opts.session?'/google/link/challenge':'/google/challenge';
      const ch=await post(route,{},opts.session);assert.equal(ch.status,200);
      const set=ch.headers.get('set-cookie')!;
      assert.match(set,/HttpOnly/i);assert.match(set,/SameSite=Strict/i);
      const ck=set.split(';')[0]!;
      const {nonce}=await ch.json();
      const credential='test-credential-with-length-'+(++n);
      tokens.set(credential,{email,sub,name:'Comerciante',email_verified:true,nonce,...opts.claims});
      return {credential,cookie:ck,body:{credential}};
    }
    const loginCookie=(r:Response)=>r.headers.getSetCookie().find(x=>x.startsWith('loyalty_session='))!.split(';')[0]!;
    const first=await prepare('google@gmail.com','google-sub-1');
    assert.equal((await post('/google/login',first.body)).status,401);
    assert.equal((await post('/google/login',{credential:'una-credencial-invalida-prueba'},first.cookie)).status,401);
    const r=await post('/google/login',first.body,first.cookie);assert.equal(r.status,200);
    const account=(await r.json()).user;
    assert.equal(account.emailVerified,true);assert.equal(account.googleLinked,true);assert.equal(account.isPlatformAdmin,false);
    assert.equal((await get('/me',loginCookie(r))).status,200);
    const saved=(await db.query<{password_hash:string|null;google_sub:string}>('SELECT password_hash,google_sub FROM users')).rows[0]!;
    assert.equal(saved.password_hash,null);assert.equal(saved.google_sub,'google-sub-1');
    assert.equal((await post('/google/login',first.body,first.cookie)).status,401);
    const another=await prepare('google@gmail.com','google-sub-1');
    const r2=await post('/google/login',another.body,another.cookie);assert.equal(r2.status,200);
    assert.equal((await r2.json()).user.id,account.id);
    const changed=await prepare('changed@gmail.com','google-sub-1');
    assert.equal((await post('/google/login',changed.body,changed.cookie)).status,403);
    assert.equal((await post('/login',{email:'google@gmail.com',password:'password prueba 123'})).status,401);
    const external=await prepare('outside@example.com','outside-sub');
    assert.equal((await post('/google/login',external.body,external.cookie)).status,401);
    const expired=await prepare('expire@gmail.com','expired-sub');
    await db.query("UPDATE google_auth_challenges SET expires_at=now()-interval '1 minute'");
    assert.equal((await post('/google/login',expired.body,expired.cookie)).status,401);

    const password='una contraseña tradicional 123';
    assert.equal((await post('/register',{name:'Local',email:'local@gmail.com',password})).status,201);
    const collision=await prepare('local@gmail.com','local-sub');
    assert.equal((await post('/google/login',collision.body,collision.cookie)).status,409);
    const local=await post('/login',{email:'local@gmail.com',password});assert.equal(local.status,200);
    const localSession=loginCookie(local),localUser=(await local.json()).user;
    assert.equal(localUser.googleLinked,false);
    const wrongEmail=await prepare('otro@gmail.com','another-sub',{session:localSession});
    assert.equal((await post('/google/link',wrongEmail.body,localSession+'; '+wrongEmail.cookie)).status,409);
    const link=await prepare('local@gmail.com','local-sub',{session:localSession});
    // Un desafío de vinculación no puede ser reutilizado como login.
    assert.equal((await post('/google/login',link.body,link.cookie)).status,401);
    const linked=await post('/google/link',link.body,localSession+'; '+link.cookie);
    assert.equal(linked.status,200);const linkedUser=(await linked.json()).user;
    assert.equal(linkedUser.id,localUser.id);assert.equal(linkedUser.googleLinked,true);assert.equal(linkedUser.emailVerified,true);
    assert.equal((await get('/me',localSession)).status,401);
    const googleLogin=await prepare('local@gmail.com','local-sub');
    const signed=await post('/google/login',googleLogin.body,googleLogin.cookie);
    assert.equal(signed.status,200);assert.equal((await signed.json()).user.id,localUser.id);
    assert.equal((await post('/login',{email:'local@gmail.com',password})).status,200);
    assert.equal((await db.query('SELECT id FROM users')).rows.length,2);
    await db.query('UPDATE users SET is_active=false WHERE id=$1',[localUser.id]);
    const disabled=await prepare('local@gmail.com','local-sub');
    assert.equal((await post('/google/login',disabled.body,disabled.cookie)).status,403);
  } finally {
    await new Promise<void>((resolve,reject)=>server.close(err=>err?reject(err):resolve()));
    await db.close();
  }
});
