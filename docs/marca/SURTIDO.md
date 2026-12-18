# Tuval: módulo de surtido en sucursal (ruta del bodeguero)

> **Para Claude Code / desarrolladores:** este módulo complementa `BRAND.md`, `ANIMACIONES.md` y `APP.md`. Los datos entre corchetes (`[META_MIN]`, etc.) todavía no existen: déjalos como campos configurables y no inventes valores.

## 0. Objetivo

Que el pedido pase de **pagado a entregado** lo más rápido posible, sin errores. Cuando llega un pedido, la app le da al bodeguero **la lista ya ordenada en el orden en que va a caminar la bodega**, y él confirma cada pieza escaneándola.

## 1. Contexto físico de la sucursal (formato 200 m²)

- **Frente (~50 m²):** showroom con una pieza por familia y su QR, mostrador, zona de entrega y una pared de autoservicio con consumibles (pegamento, teflón, cinta, lija).
- **Bodega (~150 m²):** racks altos para conexiones, válvulas y equipos; racks de brazos para tubo.
- **Andén de tubo** junto a la **puerta lateral de carga**: el tubo se carga directo al vehículo del cliente sin pasar por la tienda.
- **Despacho de piezas chicas** hacia el mostrador.

## 2. Usuarios

| Usuario | Qué hace en este módulo |
|---|---|
| Bodeguero | Recibe pedidos, sigue la ruta, escanea, marca faltantes, entrega. |
| Mostrador / caja | Captura pedidos, ve el estatus, entrega al cliente. |
| Encargado de sucursal | Da de alta ubicaciones, reacomoda por rotación y revisa tiempos. |
| Cliente | Ve el anillo de estatus en su app o en la pantalla de la sucursal. |

## 3. Datos que necesita

**Ubicación (`location`)**
- `codigo`: formato `PASILLO-RACK-NIVEL`, por ejemplo `A-03-2`.
- `zona`: `bodega`, `anden_tubo` o `autoservicio`.
- `secuencia`: número entero con el orden de recorrido. **La ruta se calcula a partir de este campo.**
- `activo`: sí/no.

**SKU ↔ ubicación**
- Cada SKU tiene **una ubicación principal fija** y, opcionalmente, ubicaciones de reserva.
- `peso_clase`: `pesado`, `normal` o `tubo`. Sirve para ordenar la ruta.
- `rotacion_clase`: `A`, `B` o `C`. Se calcula con las ventas de los últimos `[DIAS_ROTACION]` días.

**Pedido de surtido (`pick_task`)**
- Pedido(s) incluidos, partidas, bodeguero asignado, hora de inicio y de fin, y estado.

## 4. Cómo se arma la ruta

La sucursal es chica, así que **no se necesita un algoritmo de rutas**: basta con ordenar bien.

1. Agrupar las partidas por zona en este orden: `autoservicio` (si aplica) → `bodega` → `anden_tubo`.
2. Dentro de `bodega`: primero `pesado`, luego `normal`, cada grupo ordenado por `secuencia` ascendente. La secuencia sigue un recorrido en «S» por los pasillos, así que ordenar por secuencia ya es la ruta óptima en la práctica.
3. El **tubo va al final**, en el andén junto a la puerta lateral, para que no estorbe en el carrito.
4. Si un SKU no tiene ubicación, va al final de la lista con la etiqueta «Sin ubicación» y se avisa al encargado.

**Varios pedidos en una vuelta (batch):** si llegan 2 o más pedidos con menos de `[VENTANA_BATCH_SEG]` segundos de diferencia y no se pasan de `[MAX_PARTIDAS_BATCH]` partidas, se combinan en un solo recorrido. Cada pedido usa su propia caja o carrito, identificado con un número o color. En cada parada, la app indica a qué caja va cada pieza.

## 5. Flujo del bodeguero

1. **Llega el pedido.** Notificación con el número de partidas y su prioridad (por ejemplo, «Cliente esperando en mostrador»).
2. **Aceptar.** Arranca el cronómetro y el estatus del cliente pasa a **Recibido**.
3. **Ruta en pantalla.** Una parada por pantalla, con la ubicación grande (`A-03-2`), la foto del producto, el nombre, la cantidad y, si es batch, la caja destino.
4. **Escanear** el código de la pieza o de la ubicación. Si no coincide, la app lo avisa con texto, sin sonido estridente ni rojo intermitente.
5. **Faltante:** botón «No está». Pide confirmar la cantidad encontrada, sugiere la ubicación de reserva si existe y avisa al mostrador para ofrecer al cliente un sustituto o un envío posterior.
6. **Cerrar.** Al terminar la última parada, el estatus del cliente pasa a **Surtido** y el mostrador o el andén reciben el aviso «Listo para entregar».
7. **Entregar.** Al entregar se escanea o confirma el pedido y el estatus pasa a **Entregado**.

Cada escaneo **descuenta el inventario en ese momento**.

## 6. Conexión con el estatus del cliente

Usa el mismo anillo de `ANIMACIONES.md` (sección 3, Estatus del pedido):

| Evento del bodeguero | Paso del cliente |
|---|---|
| Acepta el pedido | Recibido (25 %) |
| Cierra la última parada | Surtido (50 %) |
| Sale a domicilio u obra | En ruta (75 %) |
| Entrega confirmada | Entregado (100 %) |

En recolección en sucursal, «En ruta» se omite o se muestra como «Listo para recoger». Esa decisión está pendiente (ver sección 10).

**Pantalla de sucursal:** muestra los pedidos activos con su anillo y su número, para que el cliente que espera vea el avance.

## 7. Acomodo por rotación

- Cada `[PERIODO_REACOMODO]`, la app genera un reporte con los SKU `A` que están lejos del despacho y los SKU `C` que ocupan lugares cercanos.
- El encargado decide si mueve los productos. Si los mueve, actualiza la ubicación en la app: **ningún producto cambia de lugar sin registrarse.**
- Regla de acomodo: lo de rotación `A` va cerca del despacho y a la altura de la cintura; lo pesado va en niveles bajos.

## 8. Indicadores

- **Tiempo de surtido:** de aceptar a cerrar. Meta: `[META_MIN]` minutos.
- **Tiempo total en mostrador:** del pago a la entrega.
- **Exactitud:** pedidos sin error de pieza o cantidad.
- **Faltantes:** partidas marcadas «No está» entre partidas surtidas, por SKU.
- **SKUs sin ubicación.**

## 9. Reglas de interfaz (de `BRAND.md`)

- Una parada y una acción principal por pantalla. Texto grande, porque el bodeguero va caminando con el carrito.
- Área táctil mínima de 44 × 44 px. Debe poder usarse con guantes y con una sola mano.
- Los estados nunca se distinguen solo por color: siempre con texto.
- Para cargar y avanzar se usa el anillo de marca; no hay otros spinners.

## 10. Decisiones pendientes (no inventar)

- Hardware: celular con cámara o lector de códigos dedicado.
- Tipo de etiqueta de ubicación y de producto (código de barras o QR).
- Valores de `[META_MIN]`, `[VENTANA_BATCH_SEG]`, `[MAX_PARTIDAS_BATCH]`, `[DIAS_ROTACION]` y `[PERIODO_REACOMODO]`.
- Cómo se muestra «En ruta» en las recolecciones en sucursal.
- Si existe prioridad para el cliente que espera en el mostrador frente a los pedidos previos de la app.
- Plano real de la bodega con la numeración de pasillos y la `secuencia`.

## 11. Fases sugeridas

1. **MVP:** alta de ubicaciones, lista ordenada por secuencia, confirmación con escaneo, estatus conectado al anillo.
2. Manejo de faltantes y ubicaciones de reserva.
3. Varios pedidos por recorrido (batch).
4. Reporte de reacomodo por rotación e indicadores.

---

## Cómo quedó implementado

| Especificación | En la app |
|---|---|
| `location` (código, zona, secuencia, activo) | `ubicaciones.codigo`, `zona`, `orden` (= secuencia), `activo`. Se editan en `/interno/plano`; «Numerar recorrido en «S»» llena la secuencia y luego se corrige a mano. |
| Ubicación principal y reserva | `existencias.ubicacion_id` (principal) y `ubicaciones_reserva`. |
| `peso_clase`, `rotacion_clase` | `productos.peso_clase` (si está vacío: tramo o tubería = tubo, lo demás normal) y `productos.rotacion_clase`. |
| `pick_task` | `tareas_surtido` (bodeguero, aceptada/cerrada, estado) y `pedidos.tarea_surtido_id` + `caja_surtido`. |
| Ruta (sección 4) | `src/lib/surtido-ruta.ts` (`ordenarParadas`), con pruebas en `tests/surtido-ruta.test.ts`. |
| Flujo del bodeguero | `/interno/surtido` (aceptar) y `/interno/surtido/t/[id]` (una parada por pantalla, «No está», cerrar). |
| Avisos al mostrador | «Listo para entregar» y faltantes por atender, arriba de `/interno/mostrador`. |
| Pantalla de sucursal | `/interno/surtido/pantalla` (solo folio y paso). |
| Reacomodo e indicadores | `/interno/surtido/reacomodo` y `/interno/surtido/indicadores`. Todo cambio de lugar queda en `cambios_ubicacion`. |
| Parámetros entre corchetes | `parametros_operacion` (`surtido_meta_min`, `surtido_ventana_batch_seg`, `surtido_max_partidas_batch`, `surtido_dias_rotacion`, `surtido_periodo_reacomodo_dias`) sin valor; se capturan en `/interno/surtido`. Vacío = función apagada. |

Criterios que sí fijó la implementación (sin ser parámetros de negocio):
- Rotación A/B/C por Pareto de salidas: A = primer 80 % de las salidas, B = hasta 95 %, C = el resto y lo que no se vendió.
- Reacomodo sin umbrales: se sugiere intercambiar el A más lejano con el C más cercano mientras el A esté más lejos; pesado fuera del nivel 1 se reporta.
- Para recoger, la pantalla y el pedido del cliente muestran «Listo para recoger» al quedar surtido (como ya lo hacía la app).
- Prioridad del cliente que espera en mostrador: no implementada (decisión pendiente); la lista va por hora de llegada.
