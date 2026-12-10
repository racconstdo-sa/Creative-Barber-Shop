# Revisión de módulos: Creative Barber Shop

**Fecha:** 08/12/2026
**Versión revisada:** `main` @ `9938ed5`
**Entorno:** local (Docker: `web` en :5175, `api` en :8010), Chrome con sesión de administrador.

## Cómo se revisó

- Recorrí en Chrome todas las páginas públicas, la cuenta del cliente, el panel del barbero y las 19 pestañas del admin. En Notificaciones también abrí sus subpestañas (Reglas y WhatsApp).
- En cada pantalla miré:
  - errores de consola;
  - respuestas del API con error (4xx/5xx);
  - imágenes rotas;
  - desborde horizontal;
  - botones sin nombre;
  - campos sin etiqueta.
- Probé la reserva hasta elegir la hora, sin confirmarla. Probé en escritorio (1920 px) y en celular (390 px).
- Abrí a propósito enlaces inválidos: turno, pedido, reseña y una ruta inexistente.
- Revisé en el código cada hallazgo para ubicar la causa.
- No confirmé acciones que crean datos o mandan mensajes: reservar, pedir, cobrar, enviar campañas. Quedan como casos a probar (sección 5).

### Resultado general

- **Sin errores de consola** (solo avisos de React Router) y **ninguna llamada al API falló** en todo el recorrido.
- Ninguna página pública ni el admin se desbordan en celular, **salvo la reserva** (hallazgo C1).
- Las pantallas cargan con sus datos y los estados vacíos están bien redactados.

---

## 1. Críticos

### C1. Reserva: en el paso «Fecha y hora» la página se desborda y no se ven los horarios
- **Dónde:** `/reservar`, después de elegir servicio y barbero.
- **Qué pasa:**
  - **En celular (390 px)** la página mide **2.424 px de ancho** (2.034 px de más). Los botones de hora se estiran y el texto queda fuera de la pantalla: **el cliente no ve los horarios**.
  - **En escritorio** el contenido sigue hasta 3.063 px de ancho, la 4.ª columna de horarios queda cortada y aparece una barra de desplazamiento horizontal.
- **Causa:** la tira de 30 días (`overflow-x-auto`) no queda contenida. Ni la columna del grid ni su contenedor ponen un ancho máximo, así que se estiran al ancho de la tira.
  - `frontend/src/pages/Book.tsx:250`: `grid … lg:grid-cols-[1fr_340px]`. `1fr` crece con el contenido.
  - `frontend/src/pages/Book.tsx:251`: el `<div>` de la columna no tiene `min-w-0`.
- **Arreglo sugerido:** `lg:grid-cols-[minmax(0,1fr)_340px]` y `className="min-w-0"` en el `<div>` de la línea 251. Agregar un test que verifique que el paso 3 no desborda.
- **Impacto:** es el flujo principal del negocio. En celular, la mayoría de los clientes no podría terminar una reserva.

### C2. (Ya resuelto) CI rojo y deploy detenido desde el PR #11
- Los tests del frontend fallaban por dos motivos:
  - los merges pisaron la sección Reglas de Notificaciones;
  - el test de Reportes falla el día 7 de cada mes.
- Por eso el deploy se saltaba. **Corregido en `9938ed5`**; CI y deploy quedaron en verde.

---

## 2. Altos

### A1. El asunto del aviso de cambio de estado de un pedido sale en inglés
- **Dónde:** `backend/app/Http/Controllers/Admin/OrderController.php:178`, que arma `"Pedido {$order->code}: {$next}"`.
- **Qué pasa:** el cliente recibe en el correo el asunto «Pedido CB-P-FRXMY: **ready**» o «…: **delivered**». Se ve en Notificaciones › Registro.
- **Arreglo:** usar `MessageTemplates::orderStatus($next)`, que ya devuelve «listo para retirar», «entregado», etc.

### A2. Un pedido inexistente muestra el mensaje interno de Laravel
- **Dónde:** `/pedido/CODIGO-QUE-NO-EXISTE`.
- **Qué pasa:** la pantalla muestra «No query results for model [App\Models\Order].».
  - Es un texto técnico en inglés que además deja ver nombres internos.
  - En producción también aparece: Laravel conserva ese mensaje en los 404 aunque `APP_DEBUG=false`.
- **Arreglo:** en `bootstrap/app.php`, responder a `ModelNotFoundException` y `NotFoundHttpException` en `/api/*` con un mensaje en español, por ejemplo «No encontramos ese pedido.». También, o en lugar de eso, que el frontend muestre un texto propio cuando recibe 404.
- **Revisar igual:** `/turno/:token` y `/resena/:token` ya muestran textos propios («No encontramos ese turno…», «Este enlace no es válido.»).

---

## 3. Medios (inconsistencias)

### M1. El umbral de «stock bajo» es distinto en cada lugar
- **Resumen** usa un número fijo, `≤ 5` (`backend/app/Http/Controllers/Admin/DashboardController.php:68`).
- **Tienda** (`low_stock`) y los **avisos al equipo** usan el **punto de reorden de cada producto**.
- Los productos de ejemplo tienen punto de reorden **0** («Mín. 0»). Por eso el aviso al equipo solo sale cuando el producto se agota, mientras que el Resumen alerta desde 5.
- **Sugerencia:** que el Resumen use `stock <= reorder_point`, y darles a los productos un punto de reorden razonable (o uno por defecto).

### M2. Tres formatos distintos de variables en los textos editables
| Módulo | Formato |
|---|---|
| Notificaciones › Mensajes | `{nombre}`, `{codigo}` |
| Campañas | `{{first_name}}` |
| Contenido / Marca | `{{name}}`, `{{price_from}}` |

Confunde a quien administra: si escribe un dato con el formato equivocado, se manda tal cual. **Sugerencia:** unificar en `{dato}` en español y aceptar el formato viejo para no romper lo que ya está guardado.

### M3. La Bitácora muestra claves internas en vez de textos
`auditActionLabels` (`frontend/src/pages/admin/AuditTab.tsx:9`) tiene **23 traducciones**, pero el backend registra **unas 50 acciones**. Por ejemplo, en pantalla aparece `INVENTORY.ADJUSTED` al lado de «Estado de pedido». Faltan, entre otras:
- `appointment.paid`, `appointment.walk_in`, `appointment.service_adjusted`, `appointment.extras_added`
- `cash.closed`, `closure.created`, `closure.deleted`
- `coupon.created`, `coupon.updated`, `coupon.archived`, `campaign.sent`
- `package.created`, `package.updated`, `package.sold`, `gift_card.sold`
- `purchase.created`, `product.restored`, `redemption.used`, `waitlist.cancelled`
- `service_category.created`, `service_category.updated`, `service_category.deleted`
- `user.permissions_updated`, `role.permissions_updated`, `user.barber_linked`
- `notification_rules.updated`, `notification_templates.updated`, `whatsapp.logout`

### M4. El Registro de notificaciones muestra el tipo crudo
En Notificaciones › Registro cada fila dice `order.status_changed`, `appointment.rescheduled`, etc. Los nombres legibles ya existen («Pedido cambió de estado», «Cita reprogramada»…): los devuelve `/admin/notification-templates` y `/admin/notification-rules`. **Sugerencia:** mostrar esos nombres y dejar la clave como dato secundario.

### M5. Reportes: los «ingresos estimados» cuentan pedidos que todavía no se cobraron
`ReportController.php:187` suma los pedidos en estado `ready` («listo para retirar») además de los `delivered`. Un pedido listo todavía no se pagó y puede cancelarse. Hay dos opciones:
- contar solo los entregados;
- mostrarlos separados, como «por cobrar».

### M6. Todas las páginas tienen el mismo título
Servicios, Tienda, Contacto, Reservar, Cuenta, Admin, 404… todas dicen «Creative Barber Shop · Corte limpio, actitud.». El título se fija una sola vez en `frontend/src/context/SettingsContext.tsx:69`. Esto afecta:
- el SEO;
- las pestañas del navegador;
- el historial;
- lo que se ve al compartir un enlace.

**Sugerencia:** un título por página, por ejemplo «Reservar · Creative Barber Shop».

### M7. Accesibilidad: campos sin etiqueta asociada
- **Equipo › Bloqueos y ausencias:** el select de barbero y la fecha. El texto «BARBERO» y «FECHA» se ve, pero no está asociado al campo.
- **Reportes:** las fechas «Desde» y «Hasta».

Un lector de pantalla los anuncia sin nombre. **Arreglo:** envolver cada campo en `<label>` o agregarle `aria-label`.

---

## 4. Bajos y observaciones

| # | Dónde | Observación |
|---|---|---|
| B1 | Cuenta (usuario admin) | Al admin se le muestra la tarjeta de puntos («Te faltan 600 pts para Perfilado de barba»). Para el equipo sobra o confunde. |
| B2 | Panel del día (admin sin barbero vinculado) | El título es «Agenda de Admin» y la agenda queda vacía. Convendría avisar «Tu usuario no tiene un barbero vinculado» o mostrar el día de todo el studio. |
| B3 | Consola (desarrollo) | Avisos de React Router v7 (`v7_startTransition`, `v7_relativeSplatPath`). Se resuelven activando los *future flags*. |
| B4 | Desarrollo | En local cada pedido al API sale dos veces por `StrictMode`. Es normal y no pasa en producción. |
| B5 | Entorno de desarrollo | Después de reinstalar dependencias (`npm ci`) dentro del contenedor, la app quedó **en blanco**: Vite respondía 504 «Outdated Optimize Dep» y `#root` vacío. Se arregla con `docker compose restart web`. Conviene anotarlo en el README. |
| B6 | Notificaciones › Registro (local) | 12 avisos «Pendientes» por correo, porque en local no hay correo configurado (`MAIL_MAILER=log`). No es un error, pero el Registro podría explicar el motivo (`skip_reason`) en vez de decir solo «Pendiente». |
| B7 | Notificaciones › WhatsApp (local) | Queda en «Esperando escaneo» con el QR. Es esperable en local. |

---

## 5. Casos a probar a mano (no los ejecuté porque crean datos o mandan mensajes)

1. **Reserva completa en celular** (después de arreglar C1): servicio → barbero → hora → datos → confirmación. Revisar que lleguen el mensaje al cliente, el aviso al barbero y la «Reserva nueva» al equipo.
2. **Pedido que deja stock bajo:** poner un producto con punto de reorden 3 y stock 4, comprar 1. Debe llegar «Stock bajo» una sola vez; una segunda compra no lo repite.
3. **Cambio de estado de pedido:** pasarlo a «Listo» y a «Entregado», y revisar que el asunto del correo salga en español (A1).
4. **Cancelar y reprogramar desde el enlace del turno** (sin iniciar sesión). Le tiene que llegar «Cancelación» / «Reprogramación» al equipo con la fecha anterior y la nueva.
5. **Check-in con QR y puntos:** validar un turno de un cliente con cuenta. Tiene que salir **un solo** mensaje («Sumaste X puntos…»), con premio cercano si corresponde.
6. **Cobro y cierre de caja** con diferencia de efectivo. Revisar que el cierre quede en la Bitácora con un texto legible (M3).
7. **Canje de premio** y su uso en el panel. Revisar el stock del premio.
8. **Campaña** a un grupo chico con `{{first_name}}`, para confirmar cómo se reemplaza (M2).
9. **Permisos de recepción:**
   - con un usuario recepción, ver que no aparezcan Reglas, Mensajes y WhatsApp en Notificaciones;
   - ver que no aparezcan Catálogo ni Usuarios;
   - ver que el buscador global solo devuelva lo permitido.
10. **Reseña de 1–2 estrellas:** tiene que llegar el aviso «Reseña baja».
11. **WhatsApp desvinculado:** desvincular desde el panel **no** manda aviso; una caída real sí, por correo y como mucho una vez cada 30 min.
12. **Reportes el día 7 de un mes:** «Este mes» debe quedar marcado (corregido en `9938ed5`).

---

## 6. Estado por módulo

| Módulo | Estado | Notas |
|---|---|---|
| Inicio, Servicios, Galería, Equipo, Tienda, Carrito, Contacto, Legales | ✅ | Sin errores ni desbordes (escritorio y celular). Título repetido (M6). |
| Reservar | ❌ | Paso «Fecha y hora» se desborda (C1). Pasos 1–2 bien; puntos y total correctos (+150 pts / Q150). |
| Seguimiento de pedido `/pedido/:code` | ⚠️ | Código inexistente muestra mensaje técnico (A2). |
| Turno `/turno/:token`, Reseña `/resena/:token`, 404 | ✅ | Mensajes propios y claros. |
| Mi cuenta | ✅ | Tarjeta de puntos visible para el equipo (B1). |
| Panel del día | ✅ | Admin sin barbero vinculado (B2). |
| Admin › Resumen | ⚠️ | Umbral fijo de stock (M1). |
| Admin › Caja, Citas, Pedidos, Paquetes y regalos | ✅ | |
| Admin › Clientes, Premios, Reseñas, Cupones | ✅ | |
| Admin › Campañas | ⚠️ | Formato de variables distinto (M2). |
| Admin › Servicios, Tienda, Galería, Marca y contacto, Contenido | ✅ | Contenido usa `{{…}}` (M2). |
| Admin › Equipo | ⚠️ | Campos de bloqueos sin etiqueta (M7). |
| Admin › Reportes | ⚠️ | Ingresos incluyen pedidos listos (M5); fechas sin etiqueta (M7). |
| Admin › Notificaciones (Registro, Reglas, Mensajes, WhatsApp) | ⚠️ | Funciona; tipo crudo en el registro (M4); asunto de pedido en inglés (A1). |
| Admin › Usuarios | ✅ | |
| Admin › Bitácora | ⚠️ | Acciones sin traducir (M3). |
| Buscador global (Ctrl K) | ✅ | |

## 7. Prioridad sugerida

1. **C1** (reserva en celular): bloquea el flujo principal.
2. **A1 y A2:** los ven los clientes.
3. **M1, M3, M4 y M5:** afectan los datos y la operación del admin.
4. **M2, M6 y M7**, y después los bajos.
