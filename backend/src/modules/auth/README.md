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
Verificación del correo, recuperación y cambio de contraseña, administración de usuarios, límite distribuido de intentos, configuración controlada del proxy, auditoría y pruebas contra PostgreSQL real. El límite actual es por IP y por proceso; no confiar en cabeceras de proxy no verificadas. La inscripción no crea un establecimiento ni inicia la prueba de 7 días. No implementar operaciones de negocio sin validar pertenencia y rol.
