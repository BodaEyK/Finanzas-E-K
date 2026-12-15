# Mejoras pendientes — Finanzas E&K v2

Análisis del 14 de diciembre de 2026. Se marca `[x]` lo que ya está publicado.
Regla: antes de programar cada punto se muestra una maqueta y se espera el visto bueno.

## Prioridad alta — que los números sean confiables

- [x] **1. Ajuste de inventario.** Registrar mermas (vencido, roto), consumo propio y conteos físicos, para que el stock y la ganancia no se desvíen.
- [x] **2. Caja del negocio.** Cuánta plata debería haber en efectivo y en Yape, y cierre del día para comparar con lo que hay de verdad.
- [x] **3. Plata de la casa al negocio.** Registrar lo que la casa pone para comprar mercadería, para saber si el negocio ya recuperó lo invertido. (Incluye préstamos y la categoría Negocio conectada a las compras.)
- [x] **4. Respaldos probados.** Ensayar la restauración del respaldo y agregar los negocios a la exportación a Excel.
  - [x] Negocios en Excel (resumen y 8 hojas de detalle).
  - [x] Restauración ensayada sin diferencias (`app/scripts/restaurar.mjs`) y copia diaria.

## Prioridad media — más útil en el día a día

- [x] **5. Cobrar por WhatsApp.** Botón en cada fiado que abre WhatsApp con el mensaje listo.
- [x] **6. Reportes.** Ventas por semana, productos más rentables, mejores días y horas.
- [ ] **7. Quién anotó cada venta.** Mostrar el autor (ya se guarda).
- [ ] **8. Sugerencia de reposición.** "Compra N paquetes" según lo que se vende por semana.

## Prioridad técnica — protege la app

- [ ] **9. Pruebas automáticas** con datos inventados dentro del proyecto, corriendo en GitHub antes de publicar.
- [ ] **10. Registro de errores** del celular en la propia base de datos.
- [ ] **11. Ordenar ramas en GitHub** (`main` todavía muestra la v1).
- [ ] **12. Ordenar el código** (pantallas y estilos grandes) y optimizar cálculos repetidos.

## Ya está bien (no tocar sin motivo)

- Saldos calculados desde movimientos: dos celulares no se pisan.
- Funciona sin internet y sincroniza después.
- El servidor valida todo; el inicio de sesión bloquea intentos repetidos.
- Respaldo diario automático (30 copias); sin contraseñas en el repositorio.
