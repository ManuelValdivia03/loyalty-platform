import {parseTagKeys} from '../modules/nfc/sdm.js';
import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';

dotenv.config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)) });

const port = Number(process.env.PORT ?? '3000');
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT debe ser un puerto válido.');
}

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('Falta DATABASE_URL. Copia .env.example a .env y revisa la configuración.');
}

const production = process.env.NODE_ENV === 'production';
const configuredOrigin = process.env.APP_ORIGIN;
if (production && (!configuredOrigin || !configuredOrigin.startsWith('https://'))) {
  throw new Error('En producción APP_ORIGIN debe ser un origen HTTPS.');
}
if (configuredOrigin && new URL(configuredOrigin).origin !== configuredOrigin) {
  throw new Error('APP_ORIGIN debe ser un origen sin ruta ni barra final.');
}
const allowedOrigins = configuredOrigin ? [configuredOrigin] : ['http://localhost:5173','http://127.0.0.1:5173'];
const googleClientId = process.env.GOOGLE_CLIENT_ID?.trim() || undefined;
if (googleClientId && !/^[0-9]+-[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(googleClientId)) {
  throw new Error('GOOGLE_CLIENT_ID debe ser el ID de un cliente OAuth de Google.');
}
let nfcKeys;
try{nfcKeys=parseTagKeys(process.env.NFC_TAG_KEYS);}catch{throw new Error('NFC_TAG_KEYS inválido: utiliza claves únicas y no predeterminadas.');}
export const env = { port, databaseUrl, production, allowedOrigins, googleClientId,nfcKeys };
