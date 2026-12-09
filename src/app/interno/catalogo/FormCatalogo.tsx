"use client";

import { ElegirArchivo } from "@/components/ElegirArchivo";
import { startTransition, useActionState, useRef, useState } from "react";
import { clasesBoton, campo, etiqueta } from "@/components/ui";
import { CATEGORIAS } from "@/lib/categorias";
import { formatoMoneda } from "@/lib/catalogo-formato";
import { importarCatalogo, revisarCatalogo, type ResultadoImportacion } from "./acciones";

const nombreCat = (id: string) => CATEGORIAS.find((c) => c.id === id)?.nombre ?? "Por clasificar";

export function FormCatalogo() {
  const [vista, revisar, revisando] = useActionState<ResultadoImportacion, FormData>(revisarCatalogo, {});
  const [res, importar, importando] = useActionState<ResultadoImportacion, FormData>(importarCatalogo, {});
  const form = useRef<HTMLFormElement>(null);
  // El archivo se guarda aparte: React limpia el formulario después de cada acción.
  const [archivo, setArchivo] = useState<File | null>(null);
  const [imagenes, setImagenes] = useState<File[]>([]);
  const enviar = (accion: (fd: FormData) => void) => {
    const fd = new FormData(form.current!);
    if (archivo) fd.set("archivo", archivo);
    fd.delete("imagenes");
    imagenes.forEach((f) => fd.append("imagenes", f));
    startTransition(() => accion(fd));
  };
  const pesoMb = imagenes.reduce((s, f) => s + f.size, 0) / 1024 / 1024;

  return (
    <form ref={form} onSubmit={(e) => e.preventDefault()} className="space-y-4">
      <div>
        <ElegirArchivo accept=".csv,text/csv" texto="Elegir archivo CSV" onArchivo={setArchivo} />
        {archivo && <p className="mt-1 text-[13px]">Archivo: {archivo.name}</p>}
        <p className="mt-1.5 text-[13px] text-secundario">Columnas reconocidas: sku/código, nombre, categoría, unidad, marca, modelo, proveedor, sku_proveedor, costo, precio, existencia, cmp, vigencia, imagen, marca_logo, atributos (JSON).</p>
      </div>
      <div>
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-niebla px-4 py-2 text-[14px] font-semibold text-azul">
          Elegir fotos y logos (opcional)
          <input type="file" accept="image/png,image/jpeg,image/webp" multiple className="sr-only"
            onChange={(e) => setImagenes(Array.from(e.target.files ?? []))} />
        </label>
        {imagenes.length > 0 && <p className={`mt-1 text-[13px] ${pesoMb > 9 ? "font-semibold text-red-700" : ""}`}>{imagenes.length} imágenes · {pesoMb.toFixed(1)} MB{pesoMb > 9 ? " — súbelas en dos tandas (máx. 9 MB)" : ""}</p>}
        <p className="mt-1 text-[13px] text-secundario">Las columnas «imagen» y «marca_logo» del CSV dicen qué archivo va con cada producto. Una foto puesta a mano no se reemplaza.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className={etiqueta} htmlFor="origen">Origen</label>
          <input id="origen" name="origen" defaultValue="puraqua-prueba" className={campo} />
        </div>
        <div>
          <label className={etiqueta} htmlFor="almacen">Existencias en el almacén</label>
          <input id="almacen" name="almacen" defaultValue="PurAqua (prueba)" className={campo} />
        </div>
      </div>
      <button type="button" onClick={() => enviar(revisar)} disabled={revisando || !archivo} className={clasesBoton("secundario", "normal")}>{revisando ? "Revisando…" : "Revisar sin guardar"}</button>

      {vista.error && <p role="alert" className="font-semibold text-red-700">{vista.error}</p>}
      {vista.vista && (
        <div className="aparecer space-y-3 rounded-[20px] bg-niebla p-4">
          <p className="font-semibold">{vista.vista.total} productos · {vista.vista.conCosto} con costo · {vista.vista.conPrecio} con precio · {vista.vista.conFoto} con foto</p>
          {Object.keys(vista.vista.porMarca).length > 0 && (
            <p className="text-[13px] text-secundario">Marcas: {Object.entries(vista.vista.porMarca).sort((a, b) => b[1] - a[1]).map(([m, n]) => `${m} (${n})`).join(" · ")}</p>
          )}
          {vista.vista.fotosFaltantes.length > 0 && (
            <p className="text-[13px] font-semibold text-amber-800">Faltan {vista.vista.fotosFaltantes.length} imágenes que pide el CSV (elige la carpeta de fotos completa).</p>
          )}
          <div className="flex flex-wrap gap-2 text-[13px]">
            {Object.entries(vista.vista.porCategoria).sort((a, b) => b[1] - a[1]).map(([c, n]) => (
              <span key={c} className="rounded-full bg-white px-3 py-1">{nombreCat(c)}: {n}</span>
            ))}
          </div>
          <ul className="divide-y divide-linea text-[14px]">
            {vista.vista.ejemplos.map((p) => (
              <li key={p.sku} className="flex justify-between gap-3 py-2">
                <span>{p.nombre} <span className="text-secundario">· {nombreCat(p.categoria)} · {p.sku}</span></span>
                <span className="shrink-0">{p.precio != null ? formatoMoneda(p.precio) : "sin precio"}</span>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => enviar(importar)} disabled={importando || !archivo} className={clasesBoton("principal", "normal")}>
            {importando ? "Importando…" : `Importar ${vista.vista.total} productos`}
          </button>
        </div>
      )}
      {res.error && <p role="alert" className="font-semibold text-red-700">{res.error}</p>}
      {res.importados != null && (
        <p className="aparecer rounded-[20px] bg-piedra p-4 font-semibold">
          Listo: {res.importados} productos importados{res.fotos ? `, ${res.fotos} con foto nueva` : ""}{res.logos ? `, ${res.logos} logos de marca` : ""}.{" "}
          {res.conPrecios ? `${res.conPrecios} precios calculados con los márgenes.` : "Sin precio de venta todavía: pon los márgenes en Precios y se calculan solos."}
        </p>
      )}
    </form>
  );
}
