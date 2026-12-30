import { Router, type Request, type Response, type NextFunction } from 'express';
import { authStore, publicAccount, sessionMs, type AuthDb, type Account, type Membership } from './auth.store.js';
import { hashPassword, verifyPassword, AuthBusyError } from './password.js';

export interface AuthOptions { db: AuthDb; secureCookies: boolean; allowedOrigins: string[] }
type Context = { account?: Account; membership?: Membership };
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const error = (res: Response, status: number, message: string) => res.status(status).json({error: message});
function tokenFrom(req: Request) {
  const parts = (req.headers.cookie ?? '').split(';').map(x=>x.trim());
  const matches = parts.filter(x=>x.startsWith('loyalty_session='));
  return matches.length === 1 ? matches[0]!.slice('loyalty_session='.length) : '';
}

// Límite local por IP, con memoria acotada. No sustituye límites distribuidos en producción.
function throttle(max: number) {
  const buckets = new Map<string,{count: number; until: number}>();
  return (req: Request, res: Response, next: NextFunction) => {
    const key = req.ip ?? 'unknown', now = Date.now();
    for (const [k,v] of buckets) if (v.until <= now) buckets.delete(k);
    if (!buckets.has(key) && buckets.size >= 10000) {
      res.set('Retry-After','60'); error(res,429,'Intenta nuevamente más tarde.'); return;
    }
    const bucket = buckets.get(key) ?? {count:0,until:now+15*60*1000};
    buckets.set(key,bucket);
    if (++bucket.count > max) {
      res.set('Retry-After',String(Math.ceil((bucket.until-now)/1000)));
      error(res,429,'Demasiados intentos. Intenta nuevamente más tarde.'); return;
    }
    next();
  };
}

function form(req: Request) {
  const value = req.body;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const { email, password, name } = value;
  if (typeof email !== 'string' || typeof password !== 'string') return null;
  const normalized = email.trim().toLowerCase();
  if (normalized.length > 254 || !emailPattern.test(normalized) || password.length > 128 || password.length < 12) return null;
  return {email: normalized,password,name: typeof name === 'string' ? name.trim() : ''};
}

export function authRouters(options: AuthOptions) {
  const store = authStore(options.db);
  const auth = Router();
  const permissions = Router();
  const cookie = {httpOnly:true,secure:options.secureCookies,sameSite:'strict' as const,path:'/api'};
  function noCache(_req: Request, res: Response, next: NextFunction) {
    res.set('Cache-Control','no-store'); next();
  }
  function safeWrite(req: Request, res: Response, next: NextFunction) {
    const origin = req.get('Origin');
    if (req.get('Sec-Fetch-Site') === 'cross-site' || (origin && !options.allowedOrigins.includes(origin))) {
      error(res,403,'Origen no permitido.'); return;
    }
    if (!req.is('application/json')) {error(res,415,'Se requiere application/json.'); return;}
    next();
  }
  async function requireSession(req: Request, res: Response<unknown,Context>, next: NextFunction) {
    const account = await store.account(tokenFrom(req));
    if (!account) { error(res,401,'Inicia sesión.'); return; }
    res.locals.account = account; next();
  }
  function requireMembership(roles: Membership['role'][]) {
    return async (req: Request, res: Response<unknown,Context>, next: NextFunction) => {
      const businessId = req.params.businessId;
      if (typeof businessId !== 'string' || !uuid.test(businessId)) { error(res,404,'Establecimiento no encontrado.'); return; }
      const membership = await store.membership(res.locals.account!.id,businessId);
      if (!membership || !roles.includes(membership.role)) { error(res,403,'No tienes acceso a este establecimiento.'); return; }
      res.locals.membership = membership; next();
    };
  }

  auth.use(noCache);
  auth.post('/register',safeWrite,throttle(10),async (req,res) => {
    const input = form(req);
    if (!input || input.name.length < 2 || input.name.length > 100) { error(res,400,'Revisa el nombre, correo y contraseña (12 a 128 caracteres).'); return; }
    const hash = await hashPassword(input.password);
    // Mismo resultado para correos nuevos y existentes; jamás se modifica una cuenta existente.
    await store.register(input.name,input.email,hash);
    res.status(201).json({message:'Si el registro es válido, ya puedes iniciar sesión.'});
  });
  auth.post('/login',safeWrite,throttle(15),async (req,res) => {
    const input = form(req);
    if (!input) { error(res,400,'Revisa los datos de acceso.'); return; }
    const credentials = await store.credentials(input.email);
    const matches = await verifyPassword(input.password,credentials?.password_hash);
    if (!matches || !credentials?.is_active) { error(res,401,'Correo o contraseña incorrectos.'); return; }
    await store.revoke(tokenFrom(req));
    const token = await store.createSession(credentials.id);
    res.cookie('loyalty_session',token,{...cookie,maxAge:sessionMs});
    res.json({user:publicAccount(credentials),businesses:await store.memberships(credentials.id)});
  });
  auth.get('/me',requireSession,async (_req,res:Response<unknown,Context>) => {
    const account = res.locals.account!;
    res.json({user:publicAccount(account),businesses:await store.memberships(account.id)});
  });
  auth.post('/logout',safeWrite,async (req,res) => {
    await store.revoke(tokenFrom(req));
    res.clearCookie('loyalty_session',cookie);
    res.status(204).end();
  });
  auth.use((err: unknown,_req: Request,res: Response,next: NextFunction) => {
    if (err instanceof AuthBusyError) {res.set('Retry-After','5'); error(res,429,'Servicio ocupado. Intenta nuevamente.');return;}
    next(err);
  });

  permissions.use(noCache);
  permissions.get('/:businessId/access',requireSession,requireMembership(['owner','employee']),(_req,res:Response<unknown,Context>) => {
    res.json({membership:res.locals.membership});
  });
  // Permiso reservado para futuras operaciones de administración. Por ahora solo consulta.
  permissions.get('/:businessId/owner-access',requireSession,requireMembership(['owner']),(_req,res:Response<unknown,Context>) => {
    res.json({membership:res.locals.membership});
  });
  return {auth,permissions};
}
