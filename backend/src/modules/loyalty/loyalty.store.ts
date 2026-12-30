import type { AuthDb } from '../auth/auth.store.js';

export type ProgramInput={name:string;requiredStamps:number;rewardDescription:string;expiryDays:number|null;primaryColor:string;stampsPerTap:number;minStampMinutes:number};
export type Program=ProgramInput&{id:string;rulesLocked:boolean};
export type CustomerInput={name:string;email:string};
export type CustomerCard=CustomerInput&{id:string;cardId:string|null;qrToken:string|null;stampCount:number|null;createdAt:string};

const text=(v:unknown,max:number):v is string=>typeof v==='string'&&v.trim().length>=2&&v.trim().length<=max&&!/[\p{Cc}\p{Cf}]/u.test(v);
export function programInput(v:unknown):ProgramInput|null{
  if(!v||typeof v!=='object'||Array.isArray(v))return null;
  const {name,requiredStamps,rewardDescription,expiryDays,primaryColor,stampsPerTap=1,minStampMinutes=60}=v as Record<string,unknown>;
  if(!text(name,100)||!text(rewardDescription,250)||typeof requiredStamps!=='number'||!Number.isInteger(requiredStamps)||requiredStamps<1||requiredStamps>30||
    !(expiryDays===null||(typeof expiryDays==='number'&&Number.isInteger(expiryDays)&&expiryDays>=1&&expiryDays<=3650))||
    typeof stampsPerTap!=='number'||!Number.isInteger(stampsPerTap)||stampsPerTap<1||stampsPerTap>requiredStamps||typeof minStampMinutes!=='number'||!Number.isInteger(minStampMinutes)||minStampMinutes<0||minStampMinutes>1440||typeof primaryColor!=='string'||!/^#[a-f0-9]{6}$/i.test(primaryColor))return null;
  return {name:name.trim(),requiredStamps,rewardDescription:rewardDescription.trim(),expiryDays,primaryColor,stampsPerTap,minStampMinutes};
}
export function customerInput(v:unknown):CustomerInput|null{
  if(!v||typeof v!=='object'||Array.isArray(v))return null;
  const {name,email}=v as Record<string,unknown>;
  if(!text(name,100)||typeof email!=='string')return null;
  const normalized=email.trim().toLowerCase();
  if(normalized.length>254||!/^\S+@[^\s@]+\.[^\s@]+$/.test(normalized)||normalized.split('@').length!==2)return null;
  return {name:name.trim(),email:normalized};
}
// La vigencia se calcula siempre con el reloj de la base; no se concede por estado nominal.
const active=`b.status='active' AND EXISTS(SELECT 1 FROM subscriptions s WHERE s.business_id=b.id
  AND s.status IN ('trial','active') AND s.starts_at<=now() AND s.ends_at>now())`;
const columns=`p.id,p.name,p.required_stamps AS "requiredStamps",p.reward_description AS "rewardDescription",
  p.expiry_days AS "expiryDays",p.primary_color AS "primaryColor",p.rules_locked AS "rulesLocked",p.stamps_per_tap AS "stampsPerTap",p.min_stamp_minutes AS "minStampMinutes"`;

export function loyaltyStore(db:AuthDb){
  return {
    async program(businessId:string){
      return (await db.query<Program>(`SELECT ${columns} FROM loyalty_programs p WHERE p.business_id=$1 AND p.is_active`,[businessId])).rows[0]??null;
    },
    async saveProgram(businessId:string,userId:string,input:ProgramInput){
      return (await db.query<Program>(`INSERT INTO loyalty_programs AS p (business_id,name,required_stamps,reward_description,expiry_days,primary_color,stamps_per_tap,min_stamp_minutes)
        SELECT b.id,$3,$4,$5,$6,$7,$8,$9 FROM businesses b WHERE b.id=$1 AND ${active}
          AND EXISTS(SELECT 1 FROM business_users bu WHERE bu.business_id=b.id AND bu.user_id=$2 AND bu.is_active AND bu.role='owner')
        ON CONFLICT (business_id) WHERE is_active DO UPDATE SET name=EXCLUDED.name,required_stamps=EXCLUDED.required_stamps,
          reward_description=EXCLUDED.reward_description,expiry_days=EXCLUDED.expiry_days,primary_color=EXCLUDED.primary_color,stamps_per_tap=EXCLUDED.stamps_per_tap,min_stamp_minutes=EXCLUDED.min_stamp_minutes
        WHERE NOT p.rules_locked OR (p.required_stamps=EXCLUDED.required_stamps AND p.reward_description=EXCLUDED.reward_description
          AND p.expiry_days IS NOT DISTINCT FROM EXCLUDED.expiry_days)
        RETURNING ${columns}`,[businessId,userId,input.name,input.requiredStamps,input.rewardDescription,input.expiryDays,input.primaryColor,input.stampsPerTap,input.minStampMinutes])).rows[0];
    },
    async publicProgram(slug:string){
      return (await db.query<Program&{businessId:string;businessName:string}>(`SELECT ${columns},b.id AS "businessId",b.name AS "businessName"
        FROM businesses b JOIN loyalty_programs p ON p.business_id=b.id AND p.is_active WHERE b.slug=$1 AND ${active}`,[slug])).rows[0];
    },
    async register(businessId:string,input:CustomerInput,userId:string|null,deviceHash:string|null=null){
      // El UPDATE bloquea la fila del programa frente a cambios de reglas concurrentes.
      // Cliente y tarjeta se crean juntos; nunca se devuelve una tarjeta previa por correo.
      return (await db.query<{qrToken:string;cardId:string}>(`WITH eligible AS (
        UPDATE loyalty_programs p SET rules_locked=true FROM businesses b
        WHERE b.id=$1 AND p.business_id=b.id AND p.is_active AND ${active}
          AND ($4::uuid IS NULL OR EXISTS(SELECT 1 FROM business_users bu WHERE bu.business_id=b.id AND bu.user_id=$4 AND bu.is_active))
          AND NOT EXISTS(SELECT 1 FROM customers c WHERE c.business_id=b.id AND c.email=$3)
        RETURNING p.id,p.business_id
      ), registered AS (
        INSERT INTO customers(business_id,name,email) SELECT business_id,$2,$3 FROM eligible
        ON CONFLICT(business_id,email) DO NOTHING RETURNING id,business_id
      ), issued AS (
        INSERT INTO loyalty_cards(business_id,program_id,customer_id)
        SELECT r.business_id,e.id,r.id FROM registered r JOIN eligible e ON e.business_id=r.business_id
        RETURNING id,qr_token,business_id
      ), linked AS (INSERT INTO customer_device_cards(device_hash,business_id,card_id) SELECT $5,business_id,id FROM issued WHERE $5::char(64) IS NOT NULL ON CONFLICT(device_hash,business_id) DO UPDATE SET card_id=EXCLUDED.card_id,expires_at=now()+interval '180 days' RETURNING card_id) SELECT id AS "cardId",qr_token AS "qrToken" FROM issued`,[businessId,input.name,input.email,userId,deviceHash])).rows[0];
    },
    async customers(businessId:string,userId:string,search:string,offset:number){
      return (await db.query<CustomerCard>(`SELECT c.id,c.name,c.email,c.created_at AS "createdAt",card.id AS "cardId",
        card.qr_token AS "qrToken",card.stamp_count AS "stampCount"
        FROM customers c JOIN business_users bu ON bu.business_id=c.business_id AND bu.user_id=$2 AND bu.is_active
        JOIN businesses b ON b.id=c.business_id AND b.status<>'suspended'
        LEFT JOIN LATERAL(SELECT id,qr_token,stamp_count FROM loyalty_cards WHERE business_id=c.business_id AND customer_id=c.id
          AND status='active' ORDER BY created_at DESC,id DESC LIMIT 1) card ON true
        WHERE c.business_id=$1 AND ($3='' OR position(lower($3) IN lower(c.name))>0 OR position(lower($3) IN c.email)>0)
        ORDER BY c.created_at DESC,c.id DESC LIMIT 51 OFFSET $4`,[businessId,userId,search,offset])).rows;
    },
    async publicCard(token:string){
      return (await db.query(`SELECT b.name AS "businessName",p.name AS "programName",p.required_stamps AS "requiredStamps",
        p.reward_description AS "rewardDescription",p.primary_color AS "primaryColor",CASE WHEN c.cycle_expires_at<=now() THEN 0 ELSE c.stamp_count END AS "stampCount",
        c.cycle_expires_at AS "cycleExpiresAt",(${active} AND p.is_active) AS "canOperate"
        FROM loyalty_cards c JOIN businesses b ON b.id=c.business_id
        JOIN loyalty_programs p ON p.id=c.program_id AND p.business_id=b.id
        WHERE c.qr_token=$1 AND c.status='active'`,[token])).rows[0];
    }
  };
}
