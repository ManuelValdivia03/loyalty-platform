# Programa y tarjetas — fase 3.4

- El propietario de un establecimiento con suscripción vigente configura un programa activo de sellos. Campos: nombre, meta de 1 a 30 sellos, recompensa, color y caducidad opcional de 1 a 3650 días.
- La primera emisión bloquea meta, recompensa y caducidad. Es posible editar nombre y color sin alterar condiciones ya prometidas. No se permite reemplazar programas con tarjetas emitidas en esta fase.
- Propietario y empleado con pertenencia activa crean clientes por nombre y correo (normalizado), una vez por establecimiento. El cliente y la tarjeta se crean en una sola sentencia atómica y la tarjeta inicia con cero sellos.
- La caducidad se configuró, pero se aplicará cuando se implemente el ciclo de sellos en la fase 3.5. Todavía no se asignan sellos ni se realizan canjes.
- Cada tarjeta tiene un UUID aleatorio para consulta web y QR; el flujo de comerciante genera un QR de inscripción y el QR de tarjeta representa su identificador, no una autorización para cambiar sellos. La web pública muestra progreso y recompensa sin datos identificativos del cliente.
- El registro público por enlace funciona en desarrollo, con aceptación básica para pruebas. Se desactiva en producción hasta implementar verificación de correo, recuperación segura, protección contra enumeración/abuso y aviso de privacidad. Los enlaces de localhost no funcionan desde otro teléfono hasta que exista un servidor accesible.
- Apple Wallet y Google Wallet aún no están integrados.

## API de comerciante (sesión + pertenencia)
| Método | Ruta |
|---|---|
| GET | /api/businesses/:businessId/program |
| PUT | /api/businesses/:businessId/program (propietario, vigente) |
| GET | /api/businesses/:businessId/customers?q=&offset= |
| POST | /api/businesses/:businessId/customers (vigente) |

## API pública
| Método | Ruta |
|---|---|
| GET | /api/public/join/:slug (solo desarrollo) |
| POST | /api/public/join/:slug (solo desarrollo; requiere consent:true) |
| GET | /api/public/cards/:token (consulta sin datos personales) |

Las solicitudes duplicadas al alta pública no recuperan tokens existentes. Como la verificación de correo aún falta, no se acepta el uso con personas reales. Las operaciones de saldo deberán validar permisos, estado de tarjeta, suscripción e idempotencia en el servidor.
