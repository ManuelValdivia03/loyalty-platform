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
Inicio del repositorio, diagnóstico, Docker Compose, autenticación de comerciantes y control base de acceso por establecimiento. Hay registro y edición de establecimientos y activación inicial de prueba. Hay programa de fidelización, clientes y tarjetas web. Todavía no hay sellos operativos, pases Wallet ni cobro.

## Decisiones técnicas propuestas
- Monolito modular, API REST, una base de datos compartida.
- Clientes separados por establecimiento; el mismo correo puede inscribirse en negocios distintos.
- IDs UUID; códigos de tarjeta aleatorios que identifican pero no autorizan operaciones.
- Un programa activo por establecimiento.
- Autenticación de comerciantes con contraseñas de al menos 12 caracteres, scrypt, sesiones opacas de 12 horas y autorización servidor por pertenencia y rol. No se autoasignan roles privilegiados. La verificación de correo, recuperación de contraseña, límites distribuidos, expiración de sellos e idempotencia efectiva quedan pendientes antes de manejar datos reales.
- La membresía de Apple y la aprobación de Google se gestionarán cuando proceda.
- La semántica exacta de caducidad, cambios de programa y recuperación de tarjeta se definirá antes de desarrollar sellos.

- Google Identity Services como acceso principal opcional; contraseña tradicional como alternativa. Las cuentas nuevas de Google no requieren una contraseña local. Identificador estable `sub`, verificación de tokens en servidor y desafíos de un solo uso. Vinculación explícita de cuenta local con Google solo para el mismo correo Gmail/Workspace validado. No se asignan permisos de negocio durante la autenticación.
- El producto sigue sin verificar correos de cuentas tradicionales; se completará ese flujo antes de puesta en producción.

- Fase 3.3: nombre, giro y ciudad/localidad por negocio (Coatepec como valor inicial editable). Un comerciante puede registrar varios establecimientos; adquiere rol owner en los suyos. Slug único y permanente. Alta idempotente y atómica con prueba de exactamente 168 horas, $299 MXN/mes posteriores, sin pago automático. Se calcula vigencia con la hora de la base. El registro aún no previene altas de un mismo negocio bajo nombres distintos; antes del lanzamiento se requiere control comercial de abuso.

- Fase 3.4: un programa activo por establecimiento, meta de 1–30 sellos y caducidad opcional de 1–3650 días. Meta, recompensa y caducidad no cambian después de emitir una tarjeta; nombre y color editables. Cliente por establecimiento con un correo único. Emisión atómica y QR de consulta sin nombre ni correo. El registro público es solo de desarrollo hasta verificar correo, permitir recuperación segura y completar privacidad. Alta asistida por usuario con permiso y vigencia. El QR no autoriza operaciones.
