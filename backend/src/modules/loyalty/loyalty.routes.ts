import { Router,type RequestHandler,type Response } from 'express';
import type { AuthDb,Account } from '../auth/auth.store.js';
import {deviceToken,freshDevice,setDevice} from '../nfc/device.js';
import {tokenHash} from '../auth/auth.store.js';
import { businessStore } from '../businesses/business.store.js';
import { loyaltyStore,programInput,customerInput } from './loyalty.store.js';

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const slugPattern=/^[a-z0-9]+(-[a-z0-9]+)*$/;
const error=(res:Response,status:number,message:string)=>res.status(status).json({error:message});
type Context={account?:Account};
type Guards={requireSession:RequestHandler;safeWrite:RequestHandler;noCache:RequestHandler;enrollmentLimit:RequestHandler};

export function loyaltyRouters(db:AuthDb,guards:Guards,allowPublicEnrollment:boolean){
  const merchant=Router(), customer=Router();
  const store=loyaltyStore(db), businesses=businessStore(db);
  merchant.use(guards.noCache);
  async function member(businessId:unknown,res:Response<unknown,Context>){
    if(typeof businessId!=='string'||!uuid.test(businessId)){error(res,404,'Establecimiento no encontrado.');return;}
    const b=await businesses.get(res.locals.account!.id,businessId);
    if(!b||b.status==='suspended'){error(res,404,'Establecimiento no disponible.');return;}
    return b;
  }
  merchant.get('/:businessId/program',guards.requireSession,async(req,res:Response<unknown,Context>)=>{
    const b=await member(req.params.businessId,res);if(!b)return;
    res.json({program:await store.program(b.id),canOperate:b.canOperate,publicEnrollment:allowPublicEnrollment});
  });
  merchant.put('/:businessId/program',guards.safeWrite,guards.requireSession,async(req,res:Response<unknown,Context>)=>{
    const b=await member(req.params.businessId,res);if(!b)return;
    if(b.role!=='owner'||!b.canOperate){error(res,403,'Se requiere propietario y suscripción vigente.');return;}
    const input=programInput(req.body);
    if(!input){error(res,400,'Revisa el nombre, recompensa, meta, caducidad y color.');return;}
    const program=await store.saveProgram(b.id,res.locals.account!.id,input);
    if(!program){error(res,409,'Las condiciones de recompensa y caducidad no se pueden cambiar una vez emitidas tarjetas, o el establecimiento ya no está disponible.');return;}
    res.json({program});
  });
  merchant.get('/:businessId/customers',guards.requireSession,async(req,res:Response<unknown,Context>)=>{
    const b=await member(req.params.businessId,res);if(!b)return;
    const search=typeof req.query.q==='string'?req.query.q.trim().slice(0,100):'';
    const offset=typeof req.query.offset==='string'?Number(req.query.offset):0;
    if(!Number.isInteger(offset)||offset<0||offset>1000000){error(res,400,'Página inválida.');return;}
    const rows=await store.customers(b.id,res.locals.account!.id,search,offset);
    res.json({customers:rows.slice(0,50),hasMore:rows.length>50});
  });
  merchant.post('/:businessId/customers',guards.safeWrite,guards.requireSession,guards.enrollmentLimit,async(req,res:Response<unknown,Context>)=>{
    const b=await member(req.params.businessId,res);if(!b)return;
    if(!b.canOperate){error(res,403,'Se requiere suscripción vigente.');return;}
    if(!await store.program(b.id)){error(res,409,'Configura el programa de sellos primero.');return;}
    const input=customerInput(req.body);
    if(!input){error(res,400,'Revisa el nombre y el correo.');return;}
    const card=await store.register(b.id,input,res.locals.account!.id);
    if(!card){error(res,409,'No se creó una tarjeta nueva. Busca el cliente existente o revisa la vigencia del servicio.');return;}
    res.status(201).json({card});
  });
  customer.use(guards.noCache);
  customer.get('/join/:slug',async(req,res)=>{
    if(!allowPublicEnrollment){error(res,503,'Inscripción pública temporalmente no disponible.');return;}
    const slug=req.params.slug;
    if(typeof slug!=='string'||slug.length>100||!slugPattern.test(slug)){error(res,404,'Programa no disponible.');return;}
    const p=await store.publicProgram(slug);
    if(!p){error(res,404,'Programa no disponible.');return;}
    res.json({program:{businessName:p.businessName,name:p.name,requiredStamps:p.requiredStamps,rewardDescription:p.rewardDescription,expiryDays:p.expiryDays,primaryColor:p.primaryColor}});
  });
  customer.post('/join/:slug',guards.safeWrite,guards.enrollmentLimit,async(req,res)=>{
    if(!allowPublicEnrollment){error(res,503,'Inscripción pública temporalmente no disponible.');return;}
    const slug=req.params.slug;
    if(typeof slug!=='string'||slug.length>100||!slugPattern.test(slug)){error(res,404,'Programa no disponible.');return;}
    const p=await store.publicProgram(slug);
    if(!p){error(res,404,'Programa no disponible.');return;}
    const input=customerInput(req.body);
    if(!input||req.body?.consent!==true){error(res,400,'Ingresa nombre, correo y acepta el uso de estos datos para el programa.');return;}
    const device=deviceToken(req)??freshDevice();
    const card=await store.register(p.businessId,input,null,tokenHash(device));
    // Nunca se devuelve una tarjeta existente. En producción se exigirá verificar el correo antes de emitir; el alta pública es local por ahora.
    if(!card){error(res,409,'No se pudo emitir una tarjeta nueva. Consulta al establecimiento.');return;}
    setDevice(res,device,false);
    res.status(201).json({qrToken:card.qrToken});
  });
  customer.get('/cards/:token',async(req,res)=>{
    const token=req.params.token;
    if(typeof token!=='string'||!uuid.test(token)){error(res,404,'Tarjeta no encontrada.');return;}
    const card=await store.publicCard(token);
    if(!card){error(res,404,'Tarjeta no encontrada.');return;}
    res.json({card,demoPairing:allowPublicEnrollment});
  });
  return {merchant,customer};
}
