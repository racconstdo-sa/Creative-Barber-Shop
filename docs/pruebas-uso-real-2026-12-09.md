# Pruebas de uso real (Chrome): Creative Barber Shop

**Fecha:** 09/12/2026 · **Entorno:** local (Docker) · **Versión:** `main` después de M1–M7, subidas y A1/A2/C1.

Cada módulo se probó como lo usaría la gente, con tres roles: cliente demo, barbero (Diego) y admin. Hubo altas, cambios, bajas y cobros reales; las notificaciones se verificaron en la base. La versión de celular se revisó a 390 px y a 360 px.

## Qué se probó y resultado

| Flujo | Qué se hizo | Resultado |
|---|---|---|
| Tienda | Agregar al carrito desde la tarjeta, carrito lateral, cantidad, checkout con nota | ✅ Pedido CB-P-7YOQ3 |
| Pedido (admin) | Pasarlo a «Listo» y a «Entregado» cobrando en efectivo | ✅ Asuntos de los avisos en español («listo para retirar», «entregado») |
| Cupones | Crear NAVIDAD15, editarlo (15 % → 20 %) y usarlo en una compra | ✅ −Q33 sobre Q165 |
| Cancelar pedido | El cliente lo cancela desde Mi cuenta | ✅ Vuelve el stock; el cupón vuelve a 0 usos |
| Reserva | Servicio → barbero → hora → datos → confirmación | ✅ CB-1GULKN; avisos al cliente, al barbero y al equipo |
| Reprogramar | Desde Mi cuenta, a otro día y hora | ✅ Avisos de reprogramación con la fecha anterior y la nueva |
| Panel del barbero | Servicio sin cita con el código de socio, cobro en efectivo y propina | ✅ +200 puntos, un solo mensaje de puntos |
| Canje | El cliente canjea un premio (900 pts) y el barbero lo aplica con el código | ✅ |
| Servicios | Crear, editar (precio, categoría, orden), ocultar y eliminar | ✅ (ver arreglos) |
| Productos y compras | Crear un producto con foto y cargar una compra con foto de la factura | ✅ Foto 352 KB → 64 KB; factura 1,3 MB → 433 KB |
| Galería | Subir, editar, ocultar y borrar | ✅ |
| Premios | Crear, editar y archivar | ✅ (ver arreglos) |
| Equipo | Bloqueo de un día completo y borrarlo | ✅ Ese día la reserva no ofrece horarios |
| Marca / Contenido | Cambiar el lema; aviso del sitio con datos | ✅ (ver arreglos) |
| Notificaciones | Cambiar una regla y editar un mensaje | ✅ |
| Reseñas | Reseña de 2★ desde el enlace y publicarla | ✅ Llega el aviso «Reseña baja» |
| Usuarios | Dar y quitar un permiso | ✅ Aparece y desaparece como destinataria de los avisos |
| Caja | Cuadre del día y cierre con diferencia de −Q10 | ✅ |
| Bitácora | Revisar lo registrado | ✅ Todo en español |
| Celular | Todas las páginas a 390 y 360 px, más reserva, cuenta, carrito, admin y panel | ✅ Sin desbordes (ver arreglos) |

## Problemas encontrados y arreglados

1. **Carrito:** al entrar directo a `/carrito` o recargar con la sesión iniciada, los datos del cliente quedaban vacíos. Ahora se completan cuando llega la sesión, sin pisar lo que ya se escribió.
2. **Aviso del sitio:** no reemplazaba los datos (`{short_name}`, `{price_from}`) aunque Contenido dice que se pueden usar.
3. **Admin para barberos:** un barbero con solo el permiso de panel veía el botón «Administración» y entraba a un admin vacío con errores de «No tenés permiso». Ahora el admin se ofrece solo a quien tiene alguna sección.
4. **Historial de Mi cuenta:** las citas canceladas o con falta se veían como cortes hechos. Ahora dicen «Cancelado» o «No asistió», con el precio tachado.
5. **Servicios:** un servicio oculto decía «archivado», y el botón «Archivar» en realidad eliminaba. Ahora la etiqueta dice «oculto» y el botón dice «Eliminar»; si el servicio tiene citas, queda oculto.
6. **Premios:** «Ocultar» y «Archivar» hacían lo mismo, y «Archivar» seguía visible en un premio ya archivado. Ahora queda «Archivar» mientras está publicado y «Publicar» para volver a mostrarlo.
7. **Bitácora:** el tipo de registro salía crudo («CASH_CLOSING #1»). Ahora dice «Cierre de caja #1», etc.
8. **Celular:**
   - **Zoom en iPhone:** al tocar un campo Safari hacía zoom (letra menor a 16 px), en checkout, buscadores y el panel del barbero. Ahora los campos tienen 16 px en pantallas chicas.
   - **Etiquetas:** las de 9 px pasan a 10 px en el teléfono.
   - **La «×» del aviso:** medía 7×17 px; ahora tiene 40×40.

## Observaciones (sin cambio, para decidir)

- **Caja:** se puede cerrar varias veces el mismo día y cada cierre queda en el historial. Sirve para recontar, pero puede confundir los reportes.
- **Servicios nuevos:** arrancan con orden 0 y aparecen primeros en la carta; los productos nuevos van al final.
- **Pedido cancelado:** cuando el cliente cancela, no le llega aviso al equipo. Si ya lo habían preparado, conviene sumarlo como regla.
- **Productos existentes en producción:** tienen punto de reorden 0, así que el aviso de stock bajo solo salta al agotarse. Conviene cargarles un mínimo desde Tienda.
- **Pestañas en celular:** las de Mi cuenta y las del admin se deslizan de lado sin ninguna pista visual de que hay más.
- **Página de reseña:** el agradecimiento se repite («¡Gracias, Cliente!» y «¡Gracias! Tu opinión…»).
- **Panel del barbero en celular:** el cuadro para validar el QR queda debajo de la agenda; con muchos turnos hay que bajar para escanear.
- **Compras:** el campo de la factura es el selector nativo del navegador («Choose file»), distinto al resto del panel.
