"use client";

import { useActionState, useMemo, useState } from "react";
import { guardarArticulosWeb, type ResultadoArticulos } from "./acciones";

export type Articulo = { id: string; sku: string; nombre: string; medida: string | null; precio: number | null; foto: boolean; en_web: boolean; seccion?: string | null };

const mx = (n: number) => new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(n);
const FRACC: Record<string, string> = { "¼": "1/4", "½": "1/2", "¾": "3/4", "⅛": "1/8", "⅜": "3/8" };
/** Sin acentos y con fracciones escritas: "1½" = "1 1/2", así "1/2" encuentra "½". */
const sinAcentos = (t: string) => t.replace(/(\d)([¼½¾⅛⅜])/g, "$1 $2").replace(/[¼½¾⅛⅜]/g, (c) => FRACC[c])
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Lista tipo hoja de cálculo: una fila por artículo (cada medida es un artículo) con su casilla «Publicar». */
export function TablaArticulos({ articulos, mostrarSeccion = false, seccionApagada = false }: { articulos: Articulo[]; mostrarSeccion?: boolean; seccionApagada?: boolean }) {
  const [res, guardar, guardando] = useActionState<ResultadoArticulos, FormData>(guardarArticulosWeb, {});
  const [marcados, setMarcados] = useState(() => new Set(articulos.filter((a) => a.en_web).map((a) => a.id)));
  const [filtro, setFiltro] = useState("");
  const visibles = useMemo(() => {
    const ps = sinAcentos(filtro).split(/\s+/).filter(Boolean);
    return ps.length ? articulos.filter((a) => ps.every((p) => sinAcentos(`${a.nombre} ${a.sku} ${a.medida ?? ""}`).includes(p))) : articulos;
  }, [articulos, filtro]);
  const cambios = articulos.filter((a) => a.en_web !== marcados.has(a.id)).length;
  const poner = (ids: string[], si: boolean) => setMarcados((m) => { const n = new Set(m); ids.forEach((id) => (si ? n.add(id) : n.delete(id))); return n; });

  return (
    <form action={guardar} className="space-y-3">
      {articulos.map((a) => <input key={a.id} type="hidden" name="id" value={a.id} />)}
      {[...marcados].map((id) => <input key={id} type="hidden" name="publicado" value={id} />)}
      {seccionApagada && <p className="rounded-xl bg-amber-50 px-3 py-2 text-[13px] text-amber-900">La sección está apagada: nada de esta lista se ve en tuval.mx aunque esté marcado. Enciéndela arriba para publicar lo marcado.</p>}
      <div className="flex flex-wrap items-center gap-2">
        <input value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Filtrar (ej. 1/2, cresco, roscado)…" className="h-10 min-w-0 flex-1 rounded-full border border-linea px-4 text-[14px]" />
        <button type="button" onClick={() => poner(visibles.map((a) => a.id), true)} className="h-10 rounded-full bg-niebla px-4 text-[13px] font-semibold text-azul">Marcar {filtro ? "filtrados" : "todos"}</button>
        <button type="button" onClick={() => poner(visibles.map((a) => a.id), false)} className="h-10 rounded-full bg-niebla px-4 text-[13px] font-semibold text-azul">Desmarcar {filtro ? "filtrados" : "todos"}</button>
      </div>
      <div className="max-h-[70vh] overflow-auto rounded-xl border border-linea">
        <table className="w-full min-w-[640px] border-collapse text-[13px]">
          <thead className="sticky top-0 z-10 bg-niebla text-left text-[12px] text-secundario">
            <tr>
              <th className="w-16 border-b border-linea px-2 py-2 text-center">Publicar</th>
              <th className="border-b border-linea px-2 py-2">SKU</th>
              <th className="border-b border-linea px-2 py-2">Artículo</th>
              <th className="border-b border-linea px-2 py-2">Medida</th>
              {mostrarSeccion && <th className="border-b border-linea px-2 py-2">Sección</th>}
              <th className="border-b border-linea px-2 py-2 text-right">Precio c/IVA</th>
              <th className="border-b border-linea px-2 py-2 text-center">Foto</th>
            </tr>
          </thead>
          <tbody>
            {visibles.map((a) => {
              const si = marcados.has(a.id);
              return (
                <tr key={a.id} className={`${si ? "" : "bg-gray-50 text-secundario"} ${a.en_web !== si ? "outline outline-1 -outline-offset-1 outline-azul/50" : ""}`}>
                  <td className="border-b border-linea px-2 py-1.5 text-center">
                    <input type="checkbox" checked={si} onChange={(e) => poner([a.id], e.target.checked)} aria-label={`Publicar ${a.nombre}`} className="h-4 w-4" />
                  </td>
                  <td className="whitespace-nowrap border-b border-linea px-2 py-1.5 font-mono text-[12px]">{a.sku}</td>
                  <td className="border-b border-linea px-2 py-1.5">{a.nombre}</td>
                  <td className="whitespace-nowrap border-b border-linea px-2 py-1.5">{a.medida ?? "—"}</td>
                  {mostrarSeccion && <td className="border-b border-linea px-2 py-1.5 text-[12px]">{a.seccion ?? "—"}</td>}
                  <td className="whitespace-nowrap border-b border-linea px-2 py-1.5 text-right tabular-nums">{a.precio != null ? mx(a.precio) : "sin precio"}</td>
                  <td className="border-b border-linea px-2 py-1.5 text-center">{a.foto ? "✓" : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button disabled={guardando || cambios === 0} className="h-11 rounded-full bg-azul px-5 font-semibold text-white disabled:opacity-50">
          {guardando ? "Guardando…" : cambios ? `Guardar ${cambios} cambio${cambios === 1 ? "" : "s"}` : "Sin cambios"}
        </button>
        <span className="text-[13px] text-secundario">{marcados.size} de {articulos.length} publicados{filtro ? ` · mostrando ${visibles.length}` : ""}</span>
        {res.ok && <span className="text-[13px] font-semibold text-green-700">{res.ok}</span>}
        {res.error && <span role="alert" className="text-[13px] font-semibold text-red-700">{res.error}</span>}
      </div>
    </form>
  );
}
