# Establecimientos — fase 3.3

## API
Todas las rutas requieren sesión. Las escrituras requieren JSON y origen autorizado.

| Método | Ruta | Permiso |
|---|---|---|
| GET | /api/businesses | Listar establecimientos con pertenencia activa |
| POST | /api/businesses | Crear establecimiento; cabecera Idempotency-Key UUID obligatoria |
| GET | /api/businesses/:businessId | Consultar únicamente con pertenencia activa |
| PATCH | /api/businesses/:businessId | Actualizar nombre, giro y ciudad: propietario activo y negocio no suspendido |

Categorías: cafe, barbershop, beauty, clinic, other. Nombre y ciudad entre 2 y 100 caracteres. El slug se genera en servidor y se mantiene estable al editar.

## Alta y prueba
Una sentencia atómica crea el negocio activo, la pertenencia owner del usuario autenticado y una suscripción trial de 168 horas, con precio posterior de 29900 centavos MXN. No se solicitan datos de pago. Una clave de idempotencia por usuario permite repetir el alta sin crear otro negocio ni renovar la prueba; se devuelve el registro anterior si ya existía la clave.

El estado efectivo de la suscripción y canOperate se calculan con el reloj de PostgreSQL, incluso si el dato persistente aún dice trial. El propietario puede consultar la suscripción vencida y editar su perfil; un negocio suspendido es de solo lectura. No hay cobro ni renovación automática, ni se permiten cambios de rol, precio, vigencia o dueño desde esta API. Los futuros módulos de sellos y clientes deberán exigir vigencia y rol en cada operación comercial, no confiar en la interfaz.

## Pendiente
Activación y renovación manual por el administrador de plataforma, control de abuso de pruebas gratuitas por negocio real, correo verificado de cuentas tradicionales, auditoría y operaciones de fidelización. Los establecimientos creados en local son únicamente datos de prueba.
