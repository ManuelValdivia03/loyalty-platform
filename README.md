# Loyalty Platform — Fase 3.4: programas y tarjetas digitales

Proyecto web de fidelización digital para negocios de Coatepec. Nombre provisional. Versión de desarrollo con autenticación, permisos, registro de establecimientos y tarjetas web; todavía no es un producto comercial ni emisor de tarjetas.

## Requisitos

- Node.js 22.12 o superior (se recomienda una versión LTS compatible).
- npm.
- Docker Desktop con Docker Compose v2.
- VS Code y Git.

## 1. Configuración local

Abre esta carpeta en VS Code. En PowerShell:

```powershell
Copy-Item .env.example .env
npm ci
```

En Linux, macOS o Git Bash, reemplaza el primer comando por `cp .env.example .env`.
Las credenciales del ejemplo son exclusivamente locales. No publiques .env. Si cambias el puerto, usuario, base o contraseña de PostgreSQL, ajusta DATABASE_URL en consonancia.

## 2. Base de datos

```bash
docker compose up -d --wait
docker compose ps
npm run db:migrate
```

Las migraciones crean las diez tablas iniciales, las sesiones y los desafíos desechables de Google, y agregan perfiles de establecimientos; se registra cada migración aplicada. No borres el volumen de datos para reiniciar un proyecto con información real.

## 3. Iniciar

```bash
npm run dev
```

- Frontend: http://localhost:5173
- API en desarrollo: http://localhost:3000/api/health/live
- Estado de PostgreSQL desde la API: http://localhost:3000/api/health/ready

La pantalla inicial permite registrar una cuenta de comerciante e iniciar sesión. El enlace «Estado del sistema» conserva el diagnóstico de conectividad.

## 4. Verificar

```bash
npm test
npm run build
```

Los tests HTTP de salud usan un comprobador de conexión simulado para validar estados 200/503, ausencia de errores privados y rutas 404. La prueba del esquema usa PGlite, un motor PostgreSQL embebido, para comprobar las tablas y restricciones. Las pruebas de autenticación también usan PGlite y realizan solicitudes HTTP reales. Las de acceso con Google sustituyen la verificación externa por un verificador de prueba para probar identidad, nonce, vinculación y rechazo de accesos no válidos. Falta la prueba de Google real con un OAuth Client ID configurado. Las pruebas de conexión con PostgreSQL por TCP deberán completarse tras arrancar Docker.

## Acceso con Google (opcional)

1. En [Google Auth Platform](https://console.cloud.google.com/auth/overview) crea o selecciona un proyecto de desarrollo.
2. Configura la marca (nombre provisional Loyalty Platform, correo de soporte) y audiencia **Externa**. Agrega tu cuenta de pruebas si Google lo solicita.
3. En **Clientes** crea un cliente OAuth de tipo **Aplicación web**. Añade como orígenes JavaScript autorizados `http://localhost` y `http://localhost:5173`. No hace falta configurar URI de redirección para el botón emergente.
4. Copia únicamente el identificador (termina en `.apps.googleusercontent.com`) a tu archivo raíz `.env`:

   ```dotenv
   GOOGLE_CLIENT_ID=TU_CLIENT_ID.apps.googleusercontent.com
   ```

   No se necesita el client secret. No subas credenciales a GitHub.
5. Ejecuta `npm ci`, `npm run db:migrate` y `npm run dev`. Abre http://localhost:5173.

Si no se configura el ID, la plataforma funciona con contraseña. Una cuenta nueva que usa Google no necesita contraseña local. Si ya tienes una cuenta con ese correo, inicia sesión con contraseña y elige «Vincular Google». No se vincula automáticamente por correo. Por ahora se aceptan únicamente cuentas Gmail o Google Workspace verificadas, porque Google es autoridad de esos correos.

Documentación oficial: [Configuración](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid) y [Verificar tokens](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token).

## 5. Actualizar desde GitHub

Detén el proceso de desarrollo con Ctrl+C. Conserva tu archivo .env y los datos de Docker.

```bash
git pull origin main
npm ci
npm run db:migrate
npm run dev
```

Prueba de aceptación:
1. Abre http://localhost:5173.
2. Selecciona «Regístrate»; ingresa nombre, un correo de prueba y una contraseña de al menos 12 caracteres.
3. Inicia sesión. Aparece tu cuenta y la sección de establecimientos (vacía hasta la fase 3.3).
4. Recarga la página. La sesión debe mantenerse.
5. Cierra sesión y comprueba que vuelve al formulario.
6. Vuelve a iniciar sesión, selecciona «Nuevo establecimiento», registra nombre, giro y ciudad. Comprueba que la prueba está activa por siete días, con precio posterior de $299 MXN/mes; edita datos y recarga para verificar persistencia.
6. Comprueba las rutas de salud desde «Estado del sistema».

### Probar la fidelización

1. En tu establecimiento elige «Gestionar fidelización» y crea el programa con meta, recompensa, caducidad opcional y color.
2. En «Clientes» registra un nombre y correo ficticios. Abre la tarjeta y verifica que muestra cero sellos y el QR.
3. En «Programa de sellos» copia el enlace de inscripción o abre su QR. Prueba con otro correo ficticio. Un correo repetido no emite una tarjeta nueva ni devuelve el enlace anterior.
4. La meta, recompensa y caducidad quedan protegidas al emitir tarjetas. Los cambios de nombre y color se permiten.
5. El enlace de localhost solo es accesible desde el propio equipo. En producción el registro público se desactiva hasta completar verificación de correo, recuperación y protección de datos.

La asignación y canje de sellos, expiración efectiva del ciclo y Apple/Google Wallet se desarrollarán después.

No utilices información real de clientes. No subas archivos .env, certificados ni claves.

## Alcance y próximos pasos

1. Autenticación y permisos multiempresa básicos (implementados en desarrollo).
2. Registro y edición de establecimientos y prueba de 7 días (implementados en desarrollo; renovación manual pendiente).
3. Clientes, programas de fidelidad, tarjetas web y QR (implementados en desarrollo).
4. Asignación de sellos y canje en transacciones atómicas; historial y caducidad.
5. Integrar Google Wallet y Apple Wallet, probar y desplegar.

La carpeta `docs/` contiene decisiones. Para producción faltan verificación de correo para cuentas tradicionales, recuperación de contraseña, límites distribuidos, administración segura de cuentas, respaldo, TLS, manejo de secretos y pruebas funcionales completas. Las futuras rutas comerciales deberán aplicar los controles de pertenencia y rol en el servidor. No usar esta versión con datos de clientes reales.

### Kit NFC · fase 3.5

Prueba local de inscripción, sellado, canje y reinicio, sin POS. Consulta [la guía NFC](docs/nfc.md) para probar el flujo y conocer los requisitos pendientes de hardware y Wallet.
