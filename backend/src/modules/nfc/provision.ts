import {pool} from '../../config/db.js';
import {env} from '../../config/env.js';
const [businessId,tagId,kind,uid]=process.argv.slice(2);
const uuid=(v:string|undefined)=>!!v&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
try{
  if(!businessId||!tagId||!uuid(businessId)||!uuid(tagId)||!uid||!/^[a-f0-9]{14}$/i.test(uid)||!['stamp','redeem'].includes(kind??'')||!env.nfcKeys[tagId])throw new Error('Argumentos o claves inválidas.');
  const r=await pool.query("INSERT INTO nfc_tags(id,business_id,kind,mode,uid_hex) SELECT $2,$1,$3,'ntag424',$4 WHERE EXISTS(SELECT 1 FROM loyalty_programs WHERE business_id=$1 AND is_active) RETURNING id",[businessId,tagId,kind,uid.toLowerCase()]);
  if(!r.rowCount)throw new Error('Programa no disponible.');
  console.log('Chip registrado en base de datos. Aún requiere configuración física y prueba de lectura.');
}catch{console.error('No se pudo registrar la etiqueta. Verifica argumentos, claves, programa y etiquetas existentes.');process.exitCode=1;}finally{await pool.end();}
