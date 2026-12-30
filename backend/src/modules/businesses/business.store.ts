import { randomUUID } from 'node:crypto';
import type { AuthDb } from '../auth/auth.store.js';

export const categories=['cafe','barbershop','beauty','clinic','other'] as const;
export type Category=typeof categories[number];
export type BusinessInput={name:string;category:Category;city:string};
export type Subscription={status:'trial'|'active'|'expired'|'cancelled'|'pending';priceCents:number;currency:string;startsAt:string;endsAt:string;remainingDays:number};
export type Business={id:string;name:string;slug:string;category:Category;city:string;status:'pending'|'active'|'suspended';role:'owner'|'employee';subscription:Subscription|null;canOperate:boolean};
export const priceCents=29900;
export const trialHours=168;

export function businessInput(value:unknown):BusinessInput|null {
  if(!value||typeof value!=='object'||Array.isArray(value))return null;
  const {name,city,category}=value as Record<string,unknown>;
  const valid=(s:unknown):s is string=>typeof s==='string'&&s.trim().length>=2&&s.trim().length<=100&&!/[\p{Cc}\p{Cf}]/u.test(s);
  if(!valid(name)||!valid(city)||typeof category!=='string'||!categories.includes(category as Category))return null;
  return {name:name.trim(),city:city.trim(),category:category as Category};
}
export function businessSlug(name:string,id:string) {
  const base=name.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,55).replace(/-$/,'')||'negocio';
  return base+'-'+id.replace(/-/g,'');
}

const selectBusiness=`SELECT b.id,b.name,b.slug,b.category,b.city,b.status,bu.role,
  CASE WHEN s.id IS NULL THEN NULL ELSE jsonb_build_object(
    'status',CASE WHEN s.status IN ('trial','active') AND s.ends_at <= now() THEN 'expired'
      WHEN s.status IN ('trial','active') AND s.starts_at > now() THEN 'pending' ELSE s.status END,
    'priceCents',s.price_cents,'currency',s.currency,'startsAt',s.starts_at,'endsAt',s.ends_at,
    'remainingDays',CASE WHEN s.status IN ('trial','active') AND s.starts_at<=now() AND s.ends_at>now()
      THEN ceil(extract(epoch FROM (s.ends_at-now()))/86400)::int ELSE 0 END) END AS subscription,
  COALESCE(b.status='active' AND s.status IN ('trial','active') AND s.starts_at<=now() AND s.ends_at>now(),false) AS "canOperate"
  FROM businesses b JOIN business_users bu ON bu.business_id=b.id
  LEFT JOIN LATERAL (SELECT * FROM subscriptions WHERE business_id=b.id
    ORDER BY (status IN ('trial','active')) DESC,created_at DESC,id DESC LIMIT 1) s ON true
  WHERE bu.user_id=$1 AND bu.is_active`;

export function businessStore(db:AuthDb) {
  async function get(userId:string,id:string) {
    return (await db.query<Business>(selectBusiness+' AND b.id=$2',[userId,id])).rows[0];
  }
  return {
    get,
    async list(userId:string) {
      return (await db.query<Business>(selectBusiness+' ORDER BY b.created_at DESC,b.id',[userId])).rows;
    },
    async create(userId:string,input:BusinessInput,key:string) {
      const id=randomUUID();
      // Una sola sentencia atómica: si falla propietario o suscripción, se revierte el alta.
      const r=await db.query<{id:string}>(`WITH created AS (
        INSERT INTO businesses(id,name,slug,status,category,city,created_by_user_id,creation_key)
        VALUES ($1,$2,$3,'active',$4,$5,$6,$7)
        ON CONFLICT (created_by_user_id,creation_key) DO NOTHING RETURNING id
      ), owner AS (
        INSERT INTO business_users(business_id,user_id,role)
        SELECT id,$6,'owner' FROM created RETURNING business_id
      ), trial AS (
        INSERT INTO subscriptions(business_id,status,price_cents,currency,starts_at,ends_at)
        SELECT id,'trial',$8,'MXN',now(),now()+($9::int * interval '1 hour') FROM created RETURNING business_id
      )
      SELECT created.id FROM created JOIN owner ON owner.business_id=created.id JOIN trial ON trial.business_id=created.id`,
      [id,input.name,businessSlug(input.name,id),input.category,input.city,userId,key,priceCents,trialHours]);
      if(r.rows[0])return {business:await get(userId,r.rows[0].id),created:true};
      // Reintentar la misma clave no crea otro establecimiento ni otra prueba.
      const previous=(await db.query<{id:string}>('SELECT id FROM businesses WHERE created_by_user_id=$1 AND creation_key=$2',[userId,key])).rows[0];
      return {business:previous?await get(userId,previous.id):undefined,created:false};
    },
    async update(userId:string,id:string,input:BusinessInput) {
      const r=await db.query<{id:string}>(`UPDATE businesses b SET name=$3,category=$4,city=$5
        WHERE b.id=$2 AND b.status<>'suspended' AND EXISTS (
          SELECT 1 FROM business_users bu WHERE bu.business_id=b.id AND bu.user_id=$1 AND bu.is_active AND bu.role='owner'
        ) RETURNING b.id`,[userId,id,input.name,input.category,input.city]);
      return r.rows[0]?await get(userId,id):undefined;
    }
  };
}
