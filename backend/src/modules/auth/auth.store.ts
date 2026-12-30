import { createHash, randomBytes } from 'node:crypto';
import type { QueryResultRow } from 'pg';
import type { GoogleIdentity } from './google.js';

export interface AuthDb {
  query<T extends QueryResultRow>(sql: string, values?: unknown[]): Promise<{rows: T[]}>;
}
export type Account = { id: string; name: string; email: string; is_platform_admin: boolean; google_sub: string | null; email_verified_at: Date | string | null };
type Credentials = Account & { password_hash: string | null; is_active: boolean };
export type Membership = { business_id: string; name: string; role: 'owner' | 'employee'; status: 'pending' | 'active' };

export const sessionMs = 12 * 60 * 60 * 1000;
export const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');
export const validToken = (token: string) => /^[a-f0-9]{64}$/.test(token);
export function publicAccount(row: Account) {
  return { id: row.id, name: row.name, email: row.email, isPlatformAdmin: row.is_platform_admin, googleLinked: Boolean(row.google_sub), emailVerified: Boolean(row.email_verified_at) };
}

export function authStore(db: AuthDb) {
  return {
    async register(name: string, email: string, hash: string) {
      await db.query('INSERT INTO users(name,email,password_hash) VALUES ($1,$2,$3) ON CONFLICT (email) DO NOTHING', [name,email,hash]);
    },
    async credentials(email: string) {
      return (await db.query<Credentials>('SELECT id,name,email,password_hash,is_platform_admin,is_active,google_sub,email_verified_at FROM users WHERE email=$1', [email])).rows[0];
    },
    async googleAccount(identity: GoogleIdentity) {
      // No se fusiona por correo. ON CONFLICT sin objetivo protege ambas restricciones
      // únicas (correo, sub) incluso si llegan dos altas simultáneas.
      await db.query(`INSERT INTO users(name,email,google_sub,email_verified_at)
        VALUES ($1,$2,$3,now()) ON CONFLICT DO NOTHING`, [identity.name,identity.email,identity.sub]);
      return (await db.query<Account & {is_active:boolean}>(`SELECT id,name,email,is_platform_admin,google_sub,email_verified_at,is_active
        FROM users WHERE google_sub=$1`,[identity.sub])).rows[0];
    },
    async linkGoogle(userId:string, identity:GoogleIdentity) {
      // Solo vincular a la cuenta autenticada con el mismo correo y sin reemplazar
      // otra identidad. Una violación única implica que el sub pertenece a otra cuenta.
      try {
        const result=await db.query<Account>(`UPDATE users SET google_sub=$2,email_verified_at=now()
          WHERE id=$1 AND is_active AND email=$3 AND (google_sub IS NULL OR google_sub=$2)
          RETURNING id,name,email,is_platform_admin,google_sub,email_verified_at`,[userId,identity.sub,identity.email]);
        return result.rows[0];
      } catch(err) {
        if (typeof err==='object' && err!==null && 'code' in err && err.code==='23505') return undefined;
        throw err;
      }
    },
    async googleChallenge(sessionToken: string|null,oldToken:string) {
      const token=randomBytes(32).toString('hex'),nonce=randomBytes(32).toString('hex');
      await db.query('DELETE FROM google_auth_challenges WHERE expires_at<=now()');
      if (validToken(oldToken)) await db.query('DELETE FROM google_auth_challenges WHERE token_hash=$1',[tokenHash(oldToken)]);
      await db.query("INSERT INTO google_auth_challenges(token_hash,nonce_hash,session_hash,expires_at) VALUES ($1,$2,$3,now()+interval '10 minutes')",
        [tokenHash(token),tokenHash(nonce),sessionToken?tokenHash(sessionToken):null]);
      return {token,nonce};
    },
    async consumeGoogleChallenge(token:string,nonce:string,sessionToken:string|null) {
      if (!validToken(token)||!validToken(nonce)) return false;
      const r=await db.query(`DELETE FROM google_auth_challenges WHERE token_hash=$1 AND nonce_hash=$2 AND expires_at>now()
        AND session_hash IS NOT DISTINCT FROM $3::char(64) RETURNING token_hash`,
        [tokenHash(token),tokenHash(nonce),sessionToken?tokenHash(sessionToken):null]);
      return r.rows.length===1;
    },
    async createSession(userId: string) {
      const token = randomBytes(32).toString('hex');
      // Mantiene acotada la tabla; el índice de expiración permite eliminar sesiones vencidas.
      await db.query('DELETE FROM auth_sessions WHERE expires_at <= now()');
      await db.query("INSERT INTO auth_sessions(token_hash,user_id,expires_at) VALUES ($1,$2,now() + interval '12 hours')", [tokenHash(token),userId]);
      return token;
    },
    async account(token: string): Promise<Account | undefined> {
      if (!validToken(token)) return undefined;
      return (await db.query<Account>(`SELECT u.id,u.name,u.email,u.is_platform_admin,u.google_sub,u.email_verified_at
        FROM auth_sessions s JOIN users u ON u.id=s.user_id
        WHERE s.token_hash=$1 AND s.expires_at>now() AND u.is_active`, [tokenHash(token)])).rows[0];
    },
    async revoke(token: string) {
      if (validToken(token)) await db.query('DELETE FROM auth_sessions WHERE token_hash=$1', [tokenHash(token)]);
    },
    async memberships(userId: string) {
      return (await db.query<Membership>(`SELECT b.id AS business_id,b.name,bu.role,b.status
        FROM business_users bu JOIN businesses b ON b.id=bu.business_id
        WHERE bu.user_id=$1 AND bu.is_active AND b.status <> 'suspended' ORDER BY b.name,b.id`, [userId])).rows;
    },
    async membership(userId: string, businessId: string) {
      return (await db.query<Membership>(`SELECT b.id AS business_id,b.name,bu.role,b.status
        FROM business_users bu JOIN businesses b ON b.id=bu.business_id
        WHERE bu.user_id=$1 AND bu.business_id=$2 AND bu.is_active AND b.status <> 'suspended'`, [userId,businessId])).rows[0];
    },
  };
}
export type AuthStore = ReturnType<typeof authStore>;
