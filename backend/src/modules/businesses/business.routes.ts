import { Router,type RequestHandler,type Response } from 'express';
import type { AuthDb,Account } from '../auth/auth.store.js';
import { businessInput,businessStore } from './business.store.js';

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const error=(res:Response,status:number,message:string)=>res.status(status).json({error:message});
type Context={account?:Account};
type Guards={requireSession:RequestHandler;safeWrite:RequestHandler;noCache:RequestHandler;createLimit:RequestHandler};

export function businessRouter(db:AuthDb,guards:Guards) {
  const router=Router();
  const store=businessStore(db);
  router.use(guards.noCache);
  router.get('/',guards.requireSession,async(_req,res:Response<unknown,Context>)=>{
    res.json({businesses:await store.list(res.locals.account!.id)});
  });
  router.post('/',guards.safeWrite,guards.requireSession,guards.createLimit,async(req,res:Response<unknown,Context>)=>{
    const input=businessInput(req.body);
    const key=req.get('Idempotency-Key');
    if(!input||!key||!uuid.test(key)){error(res,400,'Ingresa un nombre, categoría, ciudad y una clave de alta válidos.');return;}
    const result=await store.create(res.locals.account!.id,input,key);
    if(!result.business){error(res,409,'No se pudo recuperar el establecimiento creado.');return;}
    res.status(result.created?201:200).json({business:result.business});
  });
  router.get('/:businessId',guards.requireSession,async(req,res:Response<unknown,Context>)=>{
    if(typeof req.params.businessId!=='string'||!uuid.test(req.params.businessId)){error(res,404,'Establecimiento no encontrado.');return;}
    const business=await store.get(res.locals.account!.id,req.params.businessId);
    if(!business){error(res,404,'Establecimiento no encontrado.');return;}
    res.json({business});
  });
  router.patch('/:businessId',guards.safeWrite,guards.requireSession,async(req,res:Response<unknown,Context>)=>{
    if(typeof req.params.businessId!=='string'||!uuid.test(req.params.businessId)){error(res,404,'Establecimiento no encontrado.');return;}
    const input=businessInput(req.body);
    if(!input){error(res,400,'Ingresa un nombre, categoría y ciudad válidos.');return;}
    const business=await store.update(res.locals.account!.id,req.params.businessId,input);
    if(!business){error(res,403,'No tienes permisos para editar este establecimiento.');return;}
    res.json({business});
  });
  return router;
}
