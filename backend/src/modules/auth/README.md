# Autenticación y permisos
- Registro de cuentas de comerciantes: nombre, correo, contraseña (12–128 caracteres). El correo se normaliza; no se asignan roles desde el registro.
- Contraseñas con scrypt y sal aleatoria individual. Nunca se devuelven hashes ni tokens en JSON.
- Sesiones de 12 horas, tokens aleatorios de 256 bits en cookie HttpOnly, SameSite=Strict y Secure en producción. Se almacena únicamente el hash SHA-256 del token. Cierre de sesión revoca el token.
- Acciones de escritura con JSON y control de origen; sin CORS abierto. En producción se requiere APP_ORIGIN HTTPS.
- Los permisos se consultan en la base en cada petición y se restringen por usuario, establecimiento activo o pendiente y rol. Un administrador de plataforma no recibe acceso implícito a los establecimientos.
- Registro repetido devuelve la misma respuesta que el nuevo sin modificar la cuenta existente.

## API
| Método | Ruta | Requisito |
|---|---|---|
| POST | /api/auth/register | Nombre, email, password; JSON |
| POST | /api/auth/login | Email, password; JSON |
| GET | /api/auth/me | Sesión válida |
| POST | /api/auth/logout | JSON; revoca la sesión |
| GET | /api/businesses/:businessId/access | Propietario o empleado activo |
| GET | /api/businesses/:businessId/owner-access | Propietario activo |

Los dos últimos endpoints son lecturas de prueba para comprobar autorización; no crean ni modifican establecimientos. El registro de comerciantes es distinto del futuro registro de consumidores (nombre y correo).

## Pendiente antes de ofrecer el producto
Verificación del correo para cuentas tradicionales, recuperación y cambio de contraseña, administración de usuarios, límite distribuido de intentos, configuración controlada del proxy, auditoría y pruebas contra PostgreSQL real. El límite actual es por IP y por proceso; no confiar en cabeceras de proxy no verificadas. La inscripción no crea un establecimiento ni inicia la prueba de 7 días. No implementar operaciones de negocio sin validar pertenencia y rol.

## Google Identity Services (fase 3.2)
- Se usa el botón oficial GIS y el paquete oficial `google-auth-library`. La API valida firma, emisor, vencimiento y audiencia del ID token mediante `verifyIdToken`. No se confía en valores de identidad enviados directamente por el navegador.
- El servidor genera un nonce y un identificador de desafío aleatorios. El nonce y el token se almacenan como hashes, con 10 minutos de vida y consumo atómico de un solo uso. La cookie HttpOnly vincula el desafío al navegador. Para vincular una cuenta existente se exige además la misma sesión local que inició el desafío.
- El identificador estable es `google_sub`. No se fusionan cuentas por correo. La vinculación explícita exige una sesión válida y el mismo correo Gmail/Workspace verificado. En caso de cambio de correo para un sub existente, se rechaza y se deberá resolver con soporte antes de permitir acceso.
- Cuentas Google nuevas almacenan `password_hash=NULL` y `email_verified_at`; un intento de login con contraseña fracasa. Cuentas vinculadas conservan la contraseña original. Google no asigna roles; no se almacenan ID tokens, refresh tokens ni secretos de Google.
- Para producción, autorizar únicamente el origen HTTPS real en el cliente OAuth y APP_ORIGIN. Si se configura CSP en el frontend, permitir los orígenes GIS requeridos de acuerdo con la documentación oficial; para ventanas emergentes revisar COOP `same-origin-allow-popups`. No ampliar CORS.
- Pruebas HTTP con PostgreSQL embebido y verificador de Google simulado. Prueba en vivo pendiente de configurar el ID público.

| Método | Ruta | Requisito |
|---|---|---|
| GET | /api/auth/google/config | Devuelve ID público o null |
| POST | /api/auth/google/challenge | JSON; nonce de login |
| POST | /api/auth/google/login | ID token de Google + desafío válido |
| POST | /api/auth/google/link/challenge | Sesión local válida |
| POST | /api/auth/google/link | Sesión local + ID token + desafío de vinculación |
