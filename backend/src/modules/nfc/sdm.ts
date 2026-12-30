import {createCipheriv,createDecipheriv,timingSafeEqual} from 'node:crypto';

export type TagKeys={metaRead:string;fileRead:string};
export type TagKeyMap=Record<string,TagKeys>;
const hex=(v:unknown,len:number):v is string=>typeof v==='string'&&v.length===len&&/^[0-9a-f]+$/i.test(v);
function aes(key:Buffer,block:Buffer){
  const cipher=createCipheriv('aes-128-ecb',key,null);cipher.setAutoPadding(false);
  return Buffer.concat([cipher.update(block),cipher.final()]);
}
function xor(a:Buffer,b:Buffer){const r=Buffer.alloc(16);for(let i=0;i<16;i++)r[i]=a[i]!^b[i]!;return r;}
function double(a:Buffer){
  const r=Buffer.alloc(16);let carry=0;
  for(let i=15;i>=0;i--){const v=a[i]!;r[i]=((v<<1)&255)|carry;carry=v>>>7;}
  if(carry)r[15]=r[15]!^0x87;return r;
}
// NIST SP 800-38B AES-CMAC, usa la primitiva AES de Node.
export function cmac(key:Buffer,data:Buffer){
  const k1=double(aes(key,Buffer.alloc(16))),k2=double(k1);
  const complete=data.length>0&&data.length%16===0,blocks=Math.max(1,Math.ceil(data.length/16));
  let state=Buffer.alloc(16);
  for(let i=0;i<blocks-1;i++)state=aes(key,xor(state,data.subarray(i*16,i*16+16)));
  const last=Buffer.alloc(16);const rest=data.subarray((blocks-1)*16);rest.copy(last);
  if(!complete)last[rest.length]=0x80;
  return aes(key,xor(state,xor(last,complete?k1:k2)));
}
export function verifySdm(keys:TagKeys,expectedUid:string,picc:unknown,mac:unknown):number|null{
  if(!hex(keys.metaRead,32)||!hex(keys.fileRead,32)||!hex(expectedUid,14)||!hex(picc,32)||!hex(mac,16))return null;
  // Perfil NXP AN12196: PICCData cifrado, UID de 7 bytes y contador LE de 3 bytes;
  // SDMMACInputOffset == SDMMACOffset (MAC sobre mensaje vacío).
  const decipher=createDecipheriv('aes-128-cbc',Buffer.from(keys.metaRead,'hex'),Buffer.alloc(16));
  decipher.setAutoPadding(false);
  const decoded=Buffer.concat([decipher.update(Buffer.from(picc,'hex')),decipher.final()]);
  if(decoded[0]!==0xc7)return null;
  const uid=decoded.subarray(1,8),ctr=decoded.subarray(8,11);
  if(!timingSafeEqual(uid,Buffer.from(expectedUid,'hex')))return null;
  const session=cmac(Buffer.from(keys.fileRead,'hex'),Buffer.concat([Buffer.from('3cc300010080','hex'),uid,ctr]));
  const full=cmac(session,Buffer.alloc(0));
  const truncated=Buffer.from([1,3,5,7,9,11,13,15].map(i=>full[i]!));
  if(!timingSafeEqual(truncated,Buffer.from(mac,'hex')))return null;
  return ctr.readUIntLE(0,3);
}
export function parseTagKeys(raw:string|undefined):TagKeyMap{
  if(!raw?.trim())return {};
  const parsed:unknown=JSON.parse(raw);
  if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw new Error('NFC_TAG_KEYS inválido.');
  const result:TagKeyMap={};
  const usedKeys=new Set<string>();
  for(const [id,value] of Object.entries(parsed)){
    if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id)||
       !value||typeof value!=='object'||!hex(value.metaRead,32)||!hex(value.fileRead,32))throw new Error('NFC_TAG_KEYS inválido.');
    const metaRead=value.metaRead.toLowerCase(),fileRead=value.fileRead.toLowerCase();
    if(/^0+$/.test(metaRead)||/^0+$/.test(fileRead)||metaRead===fileRead||usedKeys.has(metaRead)||usedKeys.has(fileRead))throw new Error('Cada etiqueta requiere claves únicas distintas y no predeterminadas.');
    usedKeys.add(metaRead);usedKeys.add(fileRead);result[id]={metaRead,fileRead};
  }
  return result;
}
