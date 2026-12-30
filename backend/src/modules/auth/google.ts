import { OAuth2Client } from 'google-auth-library';

export type GoogleClaims = {
  sub?: string; email?: string; email_verified?: boolean;
  hd?: string; name?: string; nonce?: string;
};
export type GoogleOptions = { clientId: string; verify: (token:string)=>Promise<GoogleClaims | undefined> };
export type GoogleIdentity = { sub:string; email:string; name:string; nonce:string };

export function googleOptions(clientId:string):GoogleOptions {
  const client = new OAuth2Client(clientId);
  return {
    clientId,
    async verify(token) {
      const ticket = await client.verifyIdToken({idToken:token,audience:clientId});
      return ticket.getPayload();
    }
  };
}

// Google es autoridad del correo para Gmail y Google Workspace, no para correos externos.
export function validateGoogleClaims(claims:GoogleClaims|undefined):GoogleIdentity|null {
  if (!claims || claims.email_verified !== true ||
      typeof claims.sub!=='string' || claims.sub.length<1 || claims.sub.length>255 ||
      typeof claims.email!=='string' || typeof claims.nonce!=='string' || !/^[a-f0-9]{64}$/.test(claims.nonce)) return null;
  const email=claims.email.trim().toLowerCase();
  if (email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  if (!email.endsWith('@gmail.com') && !(typeof claims.hd==='string' && claims.hd.length>0)) return null;
  const name=typeof claims.name==='string' ? claims.name.trim().slice(0,100) : '';
  return {sub:claims.sub,email,name:name||email.split('@')[0]!.slice(0,100),nonce:claims.nonce};
}
