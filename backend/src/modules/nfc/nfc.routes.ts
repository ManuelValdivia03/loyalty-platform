import {Router,type RequestHandler,type Response} from 'express';
import {randomBytes} from 'node:crypto';
import {tokenHash,type AuthDb,type Account} from '../auth/auth.store.js';
import {businessStore} from '../businesses/business.store.js';
import {deviceToken,freshDevice,setDevice,attachByCard} from './device.js';
import {verifySdm,type TagKeyMap} from './sdm.js';
type Guards={requireSession:RequestHandler;safeWrite:RequestHandler;noCache:RequestHandler;enrollmentLimit:RequestHandler};
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const kind=(v:unknown):v is 'stamp'|'redeem'=>v==='stamp'||v==='redeem';
type Tag={id:string;kind:'stamp'|'redeem';mode:'demo'|'ntag424';uid_hex:string|null;businessName:string};
export function nfcRouters(db:AuthDb,g:Guards,secure:boolean,keys:TagKeyMap={}){
  const merchant=Router(),customer=Router(),businesses=businessStore(db);
  merchant.use(g.noCache);customer.use(g.noCache);
  async function owner(id:unknown,res:Response<unknown,{account?:Account}>){
    const b=uuid(id)?await businesses.get(res.locals.account!.id,id):undefined;
    if(!b||b.role!=='owner'||b.status==='suspended'){res.status(404).json({error:'Establecimiento no disponible.'});return;}
    return b;
  }
  merchant.get('/:businessId/nfc',g.requireSession,async(req,res)=>{
    const b=await owner(req.params.businessId,res);if(!b)return;
    const tags=(await db.query("SELECT id,kind,mode FROM nfc_tags WHERE business_id=$1 AND is_active ORDER BY mode,kind",[b.id])).rows;
    res.json({tags,demoEnabled:!secure,canOperate:b.canOperate});
  });
  merchant.post('/:businessId/nfc/demo',g.safeWrite,g.requireSession,async(req,res)=>{
    if(secure){res.sendStatus(404);return;}
    const b=await owner(req.params.businessId,res);if(!b)return;
    if(!b.canOperate){res.sendStatus(403);return;}
    await db.query("INSERT INTO nfc_tags(business_id,kind,mode) SELECT $1,k,'demo' FROM (VALUES ('stamp'),('redeem')) AS t(k) WHERE EXISTS(SELECT 1 FROM loyalty_programs WHERE business_id=$1 AND is_active) ON CONFLICT(business_id,kind,mode) WHERE is_active DO NOTHING",[b.id]);
    const tags=(await db.query("SELECT id,kind,mode FROM nfc_tags WHERE business_id=$1 AND is_active ORDER BY mode,kind",[b.id])).rows;
    res.json({tags,demoEnabled:true,canOperate:true});
  });
  merchant.post('/:businessId/nfc/demo/read',g.safeWrite,g.requireSession,g.enrollmentLimit,async(req,res)=>{
    if(secure){res.sendStatus(404);return;}
    const b=await owner(req.params.businessId,res);if(!b)return;
    if(!b.canOperate||!kind(req.body?.kind)){res.sendStatus(403);return;}
    const t=(await db.query<{id:string}>("SELECT id FROM nfc_tags WHERE business_id=$1 AND kind=$2 AND mode='demo' AND is_active",[b.id,req.body.kind])).rows[0];
    if(!t){res.sendStatus(404);return;}
    const token=randomBytes(32).toString('hex');
    await db.query("INSERT INTO nfc_demo_reads(token_hash,tag_id,expires_at) VALUES ($1,$2,now()+interval '5 minutes')",[tokenHash(token),t.id]);
    res.json({tagId:t.id,token});
  });
  async function tag(id:unknown){
    if(!uuid(id))return;
    return (await db.query<Tag>('SELECT t.id,t.kind,t.mode,t.uid_hex,b.name AS "businessName" FROM nfc_tags t JOIN businesses b ON b.id=t.business_id WHERE t.id=$1 AND t.is_active AND b.status=\'active\'',[id])).rows[0];
  }
  customer.get('/nfc/:tagId',async(req,res)=>{
    const t=await tag(req.params.tagId);
    if(!t||(secure&&t.mode==='demo')){res.sendStatus(404);return;}
    res.json({kind:t.kind,businessName:t.businessName,mode:t.mode});
  });
  customer.post('/nfc/:tagId',g.safeWrite,g.enrollmentLimit,async(req,res)=>{
    const t=await tag(req.params.tagId);
    if(!t||(secure&&t.mode==='demo')){res.sendStatus(404);return;}
    let counter:number|null=null, demoHash:string|null=null;
    if(t.mode==='demo'){
      const token=req.body?.demo;
      if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token)){res.status(400).json({error:'Lectura inválida.'});return;}
      demoHash=tokenHash(token);
    }else{
      const k=keys[t.id];
      counter=k&&t.uid_hex?verifySdm(k,t.uid_hex,req.body?.picc,req.body?.mac):null;
      if(counter===null){res.status(400).json({error:'Lectura NFC inválida.'});return;}
    }
    const device=deviceToken(req);
    if(!device){res.json({result:{status:'not_linked'}});return;}
    const r=(await db.query<{result:unknown}>('SELECT apply_nfc_tap($1,$2,$3,$4) AS result',[t.id,tokenHash(device),counter,demoHash])).rows[0];
    res.json(r);
  });
  customer.post('/device/demo-link',g.safeWrite,g.enrollmentLimit,async(req,res)=>{
    if(secure){res.sendStatus(404);return;}
    if(!uuid(req.body?.cardToken)){res.sendStatus(400);return;}
    const device=deviceToken(req)??freshDevice();
    if(!await attachByCard(db,device,req.body.cardToken)){res.sendStatus(404);return;}
    setDevice(res,device,false);res.json({linked:true});
  });
  return {merchant,customer};
}
