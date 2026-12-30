# Loyalty Platform — Fase 3.2: autenticación

Proyecto web de fidelización digital para negocios de Coatepec. Nombre provisional. Versión de desarrollo con autenticación y permisos básicos; todavía no es un producto comercial ni emisor de tarjetas.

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

Las migraciones crean las diez tablas iniciales y la tabla de sesiones; se registra cada migración aplicada. No borres el volumen de datos para reiniciar un proyecto con información real.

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

Los tests HTTP de salud usan un comprobador de conexión simulado para validar estados 200/503, ausencia de errores privados y rutas 404. La prueba del esquema usa PGlite, un motor PostgreSQL embebido, para comprobar las tablas y restricciones. La prueba de autenticación también usa PGlite y realiza solicitudes HTTP reales. Las pruebas de conexión con PostgreSQL por TCP deberán completarse tras arrancar Docker.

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
6. Comprueba las rutas de salud desde «Estado del sistema».

No utilices información real de clientes. No subas archivos .env, certificados ni claves.

## Alcance y próximos pasos

1. Autenticación y permisos multiempresa básicos (implementados en desarrollo).
2. Administración de establecimientos y prueba de 7 días.
3. Clientes, programas de fidelidad, tarjetas y emisión de códigos.
4. Asignación de sellos y canje en transacciones atómicas; historial y caducidad.
5. Integrar Google Wallet y Apple Wallet, probar y desplegar.

La carpeta `docs/` contiene decisiones. Para producción faltan verificación de correo, recuperación de contraseña, límites distribuidos, administración segura de cuentas, respaldo, TLS, manejo de secretos y pruebas funcionales completas. Las futuras rutas comerciales deberán aplicar los controles de pertenencia y rol en el servidor. No usar esta versión con datos de clientes reales.
