import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

test('esquema inicial: tablas y restricciones multiempresa', async () => {
  const db = new PGlite();
  try {
    const sql = await readFile(new URL('../../../database/migrations/001_initial.sql', import.meta.url), 'utf8');
    await db.exec(sql);
    const tables = await db.query<{table_name:string}>("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'");
    assert.equal(tables.rows.length, 10);

    const insertBusiness = async (name: string, slug: string) => {
      const r = await db.query<{id:string}>('INSERT INTO businesses(name,slug) VALUES ($1,$2) RETURNING id',[name,slug]);
      return r.rows[0]!.id;
    };
    const a = await insertBusiness('Demo A','demo-a');
    const b = await insertBusiness('Demo B','demo-b');
    const c = (await db.query<{id:string}>("INSERT INTO customers(business_id,name,email) VALUES ($1,'Cliente Demo','demo@example.com') RETURNING id",[a])).rows[0]!.id;
    await db.query("INSERT INTO customers(business_id,name,email) VALUES ($1,'Cliente Demo','demo@example.com')",[b]);
    await assert.rejects(db.query("INSERT INTO customers(business_id,name,email) VALUES ($1,'Duplicado','demo@example.com')",[a]));

    const p = (await db.query<{id:string}>("INSERT INTO loyalty_programs(business_id,name,required_stamps,reward_description) VALUES ($1,'Sellos',10,'Premio demo') RETURNING id",[a])).rows[0]!.id;
    const p2 = (await db.query<{id:string}>("INSERT INTO loyalty_programs(business_id,name,required_stamps,reward_description) VALUES ($1,'Sellos',5,'Premio demo') RETURNING id",[b])).rows[0]!.id;
    await assert.rejects(db.query("INSERT INTO loyalty_programs(business_id,name,required_stamps,reward_description) VALUES ($1,'Duplicado',5,'Premio')",[a]));

    const card = (await db.query<{id:string}>('INSERT INTO loyalty_cards(business_id,program_id,customer_id) VALUES ($1,$2,$3) RETURNING id',[a,p,c])).rows[0]!.id;
    await assert.rejects(db.query('INSERT INTO loyalty_cards(business_id,program_id,customer_id) VALUES ($1,$2,$3)',[a,p,c]));
    await assert.rejects(db.query('INSERT INTO loyalty_cards(business_id,program_id,customer_id) VALUES ($1,$2,$3)',[b,p2,c]));
    await assert.rejects(db.query('UPDATE loyalty_cards SET stamp_count=-1 WHERE id=$1',[card]));

    const sub = await db.query<{price_cents:number}>("INSERT INTO subscriptions(business_id,status,starts_at,ends_at) VALUES ($1,'trial',now(),now()+interval '7 days') RETURNING price_cents",[a]);
    assert.equal(sub.rows[0]!.price_cents,29900);
  } finally { await db.close(); }
});
