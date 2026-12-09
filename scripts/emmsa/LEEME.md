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
