# Decisiones del producto
- Proyecto provisional: Loyalty Platform.
- Mercado: Coatepec, Veracruz, México.
- Precio de lanzamiento: $299 MXN por establecimiento/mes.
- Prueba gratuita: siete días.
- Sellos exclusivamente. El comerciante define cuántos asigna.
- Registro del cliente: nombre y correo electrónico.
- El saldo se reinicia al canjear; se registran operaciones en el historial.
- Caducidad configurable por establecimiento.
- Apple Wallet y Google Wallet: integración posterior al núcleo.
- Cobro manual, no se procesan pagos en esta versión.

## Etapa actual
Inicio del repositorio, diagnóstico de conectividad, Docker Compose para PostgreSQL y primera migración SQL. No hay autenticación de usuarios ni funciones de fidelización, emisión de pases ni paneles comerciales todavía.

## Decisiones técnicas propuestas
- Monolito modular, API REST, una base de datos compartida.
- Clientes separados por establecimiento; el mismo correo puede inscribirse en negocios distintos.
- IDs UUID; códigos de tarjeta aleatorios que identifican pero no autorizan operaciones.
- Un programa activo por establecimiento.
- Tokens, sesiones, roles de empleados, controles de acceso multiempresa, verificación de correo, expiración efectiva, límites e idempotencia se implementarán y probarán antes de manejar datos reales.
- La membresía de Apple y la aprobación de Google se gestionarán cuando proceda.
- La semántica exacta de caducidad, cambios de programa y recuperación de tarjeta se definirá antes de desarrollar sellos.
