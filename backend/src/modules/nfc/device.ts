import {randomBytes} from 'node:crypto';
import type {Request,Response} from 'express';
import {tokenHash,validToken} from '../auth/auth.store.js';
import type {AuthDb} from '../auth/auth.store.js';

export function deviceToken(req:Request){
  const cookies=(req.headers.cookie??'').split(';').map(x=>x.trim()).filter(x=>x.startsWith('loyalty_device='));
  const value=cookies.length===1?cookies[0]!.slice('loyalty_device='.length):'';
  return validToken(value)?value:null;
}
export const freshDevice=()=>randomBytes(32).toString('hex');
export function setDevice(res:Response,token:string,secure:boolean){
  res.cookie('loyalty_device',token,{httpOnly:true,secure,sameSite:'lax',path:'/api/public',maxAge:180*86400000});
}
export async function attachByCard(db:AuthDb,device:string,cardToken:string){
  const result=await db.query(`INSERT INTO customer_device_cards(device_hash,business_id,card_id)
    SELECT $1,business_id,id FROM loyalty_cards WHERE qr_token=$2 AND status='active'
    ON CONFLICT(device_hash,business_id) DO UPDATE SET card_id=EXCLUDED.card_id,expires_at=now()+interval '180 days'
    RETURNING card_id`,[tokenHash(device),cardToken]);
  return result.rows.length===1;
}
