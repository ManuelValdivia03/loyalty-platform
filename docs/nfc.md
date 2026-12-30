# Kit NFC (fase 3.5)

## Prueba local
1. Ejecuta las migraciones y abre el panel del establecimiento.
2. Configura meta, recompensa, sellos por toque e intervalo entre visitas (0 minutos para la prueba).
3. Abre el QR de inscripción en el navegador del cliente y regístralo con datos ficticios. No hace falta iniciar sesión del comerciante en ese navegador.
4. En Kit NFC, prepara el kit de prueba. Genera una lectura de sello y abre su enlace en el mismo navegador del cliente. Confirma el sello. Cada lectura se consume una sola vez y vence en cinco minutos.
5. Repite hasta completar la meta. La tarjeta conserva su saldo hasta el canje. Genera una lectura de canje y confirma al entregar la recompensa: el saldo vuelve a cero.

La demo se deshabilita con NODE_ENV=production. La vinculación de tarjetas antiguas mediante enlace también es exclusivamente de desarrollo. La inscripción pública todavía requiere verificación de correo y aviso de privacidad antes de habilitarse en producción. El panel no es necesario para cada visita con chips físicos.

## Etiquetas reales (pendiente de prueba física)
Un NTAG 424 DNA por función, con URL NDEF `https://dominio/tap/<uuid>?picc=<32 hex>&mac=<16 hex>`, SDS/SDM con PICCData cifrado, UID y contador, AES CMAC y SDMMACInputOffset igual a SDMMACOffset. Configurar offsets de bytes según NDEF real, claves únicas privadas por etiqueta, y proteger escritura/configuración. Ver AN12196 de NXP, sección Secure Dynamic Messaging: https://www.nxp.com/docs/en/application-note/AN12196.pdf. Nunca usar claves de fábrica en producción.

Crear UUID y claves aleatorias de 16 bytes distintas y definir en .env (no subir al repositorio):
`NFC_TAG_KEYS={"<uuid>":{"metaRead":"<32 hex>","fileRead":"<32 hex>"}}`.
Después de programar físicamente el chip con una herramienta compatible, registrar UID y función:
`npm run nfc:provision -w backend -- <businessId> <uuid> stamp <uid-14-hex>`
o `redeem`.

El backend verifica el MAC, UID y contador creciente antes de cambiar el saldo. Un chip autentica la lectura, no la venta: el personal custodia ambas etiquetas, muestra la de sello solo tras cobrar y la de canje solo al entregar el premio. Sin POS; el personal no necesita ingresar al panel. Una URL auténtica no consumida podría compartirse antes de su uso; no equivale a acreditación irrefutable de presencia o pago. Probar compatibilidad de teléfonos, configuración de chips, gestión de claves, revocación/reemplazo y recuperación del navegador antes de producción.

La tarjeta consultable es web. Los cambios de saldo encolan sincronización para pases activos existentes; no hay emisión ni worker funcional de Google/Apple Wallet todavía. No se ha verificado ningún chip físico.
