import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { once } from 'node:events';
import { PGlite } from '@electric-sql/pglite';
import { createApp } from '../../app.js';
import { tokenHash } from './auth.store.js';

test('autenticación con PostgreSQL embebido: sesión, aislamiento, roles y revocación', async () => {
  const db = new PGlite();
  for (const file of ['001_initial.sql','002_auth_sessions.sql','003_google_identity.sql']) {
    await db.exec(await readFile(new URL('../../../../database/migrations/'+file,import.meta.url),'utf8'));
  }
  const server = createApp(async()=>{}, { db,secureCookies:false,allowedOrigins:['http://localhost:5173'] }).listen(0,'127.0.0.1');
  try {
    await once(server,'listening');
    const address = server.address();
    assert.ok(address && typeof address!=='string');
    const base = 'http://127.0.0.1:'+address.port+'/api';
    const password = 'contraseña de pruebas 123';
    const post = (path:string,input:unknown,cookie?:string,origin='http://localhost:5173')=>fetch(base+path,{
      method:'POST',headers:{'Content-Type':'application/json',Origin:origin,...(cookie?{Cookie:cookie}:{})},body:JSON.stringify(input)
    });
    const get = (path:string,cookie?:string)=>fetch(base+path,{headers:cookie?{Cookie:cookie}:{}});
    const register = {name:'Ana Ejemplo',email:' ANA@example.com ',password,isPlatformAdmin:true,role:'owner'};
    assert.equal((await get('/auth/me')).status,401);
    assert.equal((await post('/auth/register',{...register,password:'corta'})).status,400);
    assert.equal((await post('/auth/register',register,undefined,'https://evil.example')).status,403);
    assert.equal((await fetch(base+'/auth/register',{method:'POST',headers:{'Content-Type':'text/plain'},body:'{}'})).status,415);
    const newAccount = await post('/auth/register',register);
    assert.equal(newAccount.status,201);
    const duplicate = await post('/auth/register',{...register,password:'otra contraseña larga'});
    assert.equal(duplicate.status,201);
    assert.deepEqual(await duplicate.json(),await newAccount.json());
    const user = (await db.query<{id:string;password_hash:string;is_platform_admin:boolean;email:string}>('SELECT id,password_hash,is_platform_admin,email FROM users')).rows[0]!;
    assert.equal(user.is_platform_admin,false);
    assert.equal(user.email,'ana@example.com');
    assert.match(user.password_hash,/^scrypt:[a-f0-9]{32}:[a-f0-9]{128}$/);
    assert.notEqual(user.password_hash,password);
    const bad = await post('/auth/login',{email:'ana@example.com',password:'otra contraseña larga'});
    const missing = await post('/auth/login',{email:'missing@example.com',password});
    assert.equal(bad.status,401);assert.equal(missing.status,401);
    assert.deepEqual(await bad.json(),await missing.json());
    const login = await post('/auth/login',{email:'ana@example.com',password});
    assert.equal(login.status,200);
    const header = login.headers.get('set-cookie')!;
    assert.match(header,/HttpOnly/i);assert.match(header,/SameSite=Strict/i);assert.match(header,/Path=\/api/i);
    const cookie = header.split(';')[0]!;
    const token = cookie.split('=')[1]!;
    const saved = (await db.query<{token_hash:string}>('SELECT token_hash FROM auth_sessions')).rows[0]!;
    assert.equal(saved.token_hash,tokenHash(token));assert.notEqual(saved.token_hash,token);
    const response = await login.json();
    assert.equal(response.user.name,'Ana Ejemplo');assert.equal(response.user.isPlatformAdmin,false);
    assert.equal(response.user.password_hash,undefined);assert.deepEqual(response.businesses,[]);
    const a = (await db.query<{id:string}>("INSERT INTO businesses(name,slug,status) VALUES ('A','a','active') RETURNING id")).rows[0]!.id;
    const b = (await db.query<{id:string}>("INSERT INTO businesses(name,slug,status) VALUES ('B','b','active') RETURNING id")).rows[0]!.id;
    const c = (await db.query<{id:string}>("INSERT INTO businesses(name,slug,status) VALUES ('C','c','active') RETURNING id")).rows[0]!.id;
    await db.query("INSERT INTO business_users(business_id,user_id,role) VALUES ($1,$2,'employee'),($3,$2,'owner')",[a,user.id,c]);
    assert.equal((await get('/businesses/'+a+'/access',cookie)).status,200);
    assert.equal((await get('/businesses/'+a+'/owner-access',cookie)).status,403);
    assert.equal((await get('/businesses/'+c+'/owner-access',cookie)).status,200);
    assert.equal((await get('/businesses/'+b+'/access',cookie)).status,403);
    assert.equal((await get('/businesses/'+c+'/owner-access')).status,401);
    const me = await get('/auth/me',cookie);
    assert.equal(me.status,200);assert.equal((await me.json()).businesses.length,2);
    assert.equal(me.headers.get('cache-control'),'no-store');
    await db.query("UPDATE business_users SET is_active=false WHERE business_id=$1 AND user_id=$2",[a,user.id]);
    assert.equal((await get('/businesses/'+a+'/access',cookie)).status,403);
    await db.query("UPDATE businesses SET status='suspended' WHERE id=$1",[c]);
    assert.equal((await get('/businesses/'+c+'/access',cookie)).status,403);
    assert.equal((await post('/auth/logout',{},cookie,'https://evil.example')).status,403);
    assert.equal((await get('/auth/me',cookie)).status,200);
    assert.equal((await post('/auth/logout',{},cookie)).status,204);
    assert.equal((await get('/auth/me',cookie)).status,401);
    const login2 = await post('/auth/login',{email:'ana@example.com',password});
    const cookie2 = login2.headers.get('set-cookie')!.split(';')[0]!;
    await db.query("UPDATE auth_sessions SET created_at=now()-interval '2 days', expires_at=now()-interval '1 day'");
    assert.equal((await get('/auth/me',cookie2)).status,401);
    const login3 = await post('/auth/login',{email:'ana@example.com',password});
    const cookie3 = login3.headers.get('set-cookie')!.split(';')[0]!;
    await db.query('UPDATE users SET is_active=false WHERE id=$1',[user.id]);
    assert.equal((await get('/auth/me',cookie3)).status,401);
  } finally {
    await new Promise<void>((resolve,reject)=>server.close(err=>err?reject(err):resolve()));
    await db.close();
  }
});
