# Lista de precios de Emmsa → catálogo de Tuval

Emmsa manda su lista en PDF (muy pesada). Este lector la convierte en un CSV para **Catálogo → Importar desde CSV**, más las fotos y los logos de marca.

```bash
pip install pdfplumber pillow
python3 -I scripts/emmsa/leer_emmsa.py salida/ parte1.pdf parte2.pdf …
```

Sale `salida/emmsa.csv`, `salida/fotos/` y `salida/logos/`. En el importador se elige el CSV y, en «Elegir fotos y logos», todas las imágenes de las dos carpetas (máx. 9 MB por tanda).

- **Costo:** el precio de la lista ya es el precio para Tuval (antes de IVA). Se guarda como costo de Emmsa; el precio de venta sale de los márgenes de cada lista.
- **CMP:** cantidad mínima de pedido de Emmsa. **Vigencia:** fecha de la lista.
- **Unidad:** "PRECIO/MT" = por metro; si no, por pieza.
- **Foto:** cada recuadro del PDF es una familia; su foto se usa para todas las medidas. Una foto puesta a mano no se reemplaza.
- **Marca:** del título ("… - CRESCO") o del logo del recuadro. Los logos reconocidos están en `marcas_logos.json` (clave del logo → marca); si aparece una marca nueva, se agrega ahí.
- **Medidas con tipografía rara:** algunas celdas usan otro mapa de caracteres. Las equivalencias verificadas están en `CIDS`; lo que no se reconoce sale con «revisar = medida» en el CSV.

- **Código de descuento:** la insignia redonda (A, A2, C1, G…) está dibujada, no es texto. Se reconoce comparando con plantillas ya identificadas (`insignias_descuento.json`); si sale una nueva, el renglón queda con «revisar = descuento» y su imagen en `salida/insignias/` para agregarla.
- **Correcciones verificadas a mano:** `correcciones.json` (medidas y títulos que el PDF trae con tipografía rota), revisadas contra la imagen del PDF.
- **Tandas:** con miles de fotos, se suben en tandas de ~8 MB de imágenes (CSV de la tanda + sus imágenes). Volver a subir es seguro: no duplica productos ni reemplaza fotos.
- **Subtítulos de tabla:** cuando un recuadro trae varias tablas con subtítulo (p. ej. «ACCESORIOS» → «Solenoide», «Conector eléctrico»), el subtítulo entra al nombre; si el recuadro sólo tiene uno, queda como nota.
- **Medidas agrupadas:** cada recuadro (y subtítulo) es una familia (`productos.familia`); la tienda muestra la familia en una sola tarjeta con selector de medida.

## Después de importar: clasificar

Correr `scripts/emmsa/clasificar.sql` sobre la base (SQL Editor de Supabase). Asigna categoría por sección del PDF y por palabras del nombre (riego, equipos, herramienta y consumibles, tubería, conexiones, válvulas), limpia nombres de cementos E-Z Weld y deja 0 en «por clasificar». Imprime una tabla antes → después. Es seguro correrlo varias veces.

## Descuentos de Emmsa

La lista trae precio de lista; nuestro costo real lleva el descuento de la **carta de descuentos** por código (A, A2, C1, M…).
`descuentos_proveedor` guarda código → %, `productos_proveedor.precio_lista` el precio de la lista y `costo` = lista × (1 − descuento).
Con una carta nueva: actualizar los % en `descuentos_proveedor` (no se guardan en el repositorio), correr `descuentos_aplicar.sql` y luego recalcular precios. Después de cada carga de lista (`carga_sql.py`) también hay que correrlo.
