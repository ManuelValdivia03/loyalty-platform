import { createHash, randomBytes } from 'node:crypto';
import type { QueryResultRow } from 'pg';

export interface AuthDb {
  query<T extends QueryResultRow>(sql: string, values?: unknown[]): Promise<{rows: T[]}>;
}
export type Account = { id: string; name: string; email: string; is_platform_admin: boolean };
type Credentials = Account & { password_hash: string; is_active: boolean };
export type Membership = { business_id: string; name: string; role: 'owner' | 'employee'; status: 'pending' | 'active' };

export const sessionMs = 12 * 60 * 60 * 1000;
export const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');
export const validToken = (token: string) => /^[a-f0-9]{64}$/.test(token);
export function publicAccount(row: Account) {
  return { id: row.id, name: row.name, email: row.email, isPlatformAdmin: row.is_platform_admin };
}

export function authStore(db: AuthDb) {
  return {
    async register(name: string, email: string, hash: string) {
      await db.query('INSERT INTO users(name,email,password_hash) VALUES ($1,$2,$3) ON CONFLICT (email) DO NOTHING', [name,email,hash]);
    },
    async credentials(email: string) {
      return (await db.query<Credentials>('SELECT id,name,email,password_hash,is_platform_admin,is_active FROM users WHERE email=$1', [email])).rows[0];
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
      return (await db.query<Account>(`SELECT u.id,u.name,u.email,u.is_platform_admin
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
