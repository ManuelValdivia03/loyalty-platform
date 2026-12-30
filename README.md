# Loyalty Platform — Fase de configuración

Proyecto web de fidelización digital para negocios de Coatepec. Nombre provisional. Este es un **starter funcional de diagnóstico**, no un producto comercial ni emisor de tarjetas.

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

La migración crea las diez tablas iniciales y lleva un registro de migraciones. No borres el volumen de datos para reiniciar un proyecto con información real.

## 3. Iniciar

```bash
npm run dev
```

- Frontend: http://localhost:5173
- API en desarrollo: http://localhost:3000/api/health/live
- Estado de PostgreSQL desde la API: http://localhost:3000/api/health/ready

La pantalla inicial consulta ambas rutas. Si aparece "No disponible" en PostgreSQL, confirma que Docker está iniciado, el contenedor está saludable y DATABASE_URL coincide con .env.

## 4. Verificar

```bash
npm test
npm run build
```

Los tests HTTP de salud usan un comprobador de conexión simulado para validar estados 200/503, ausencia de errores privados y rutas 404. La prueba del esquema usa PGlite, un motor PostgreSQL embebido, para comprobar las tablas y restricciones. Las pruebas de conexión con PostgreSQL por TCP deberán completarse tras arrancar Docker.

## 5. Control de versiones

```bash
git init
git add .
git commit -m "chore: inicializar plataforma de fidelizacion"
```

Crear el repositorio remoto en GitHub será un paso posterior; no subas archivos .env ni certificados.

## Alcance y próximos pasos

1. Autenticación, cuentas administrativas y autorización multiempresa.
2. Administración de establecimientos y prueba de 7 días.
3. Clientes, programas de fidelidad, tarjetas y emisión de códigos.
4. Asignación de sellos y canje en transacciones atómicas; historial y caducidad.
5. Integrar Google Wallet y Apple Wallet, probar y desplegar.

La carpeta `docs/` contiene decisiones. Para producción habrá que implementar permisos, aislamiento multiempresa, gestión de sesiones, validación, respaldo, TLS, manejo de secretos y pruebas funcionales completas. No usar esta versión con datos de clientes reales.
