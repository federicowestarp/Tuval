"use client";

import { useState } from "react";
import Link from "next/link";
import { useCarrito } from "@/components/carrito/CarritoProvider";
import { conIva, formatoMoneda } from "@/lib/catalogo-formato";
import { GRUPOS_KIT, type RenglonKit } from "@/lib/kits-tipos";

type Estado = { tengo: boolean; cantidad: number; medida: number };

/** Checklist de un kit: palomea lo que ya tienes, ajusta medida y cantidad, y agrega el resto al carrito de una vez. */
export function ChecklistKit({ renglones }: { renglones: RenglonKit[] }) {
  const { agregar, agregarEspecial } = useCarrito();
  const [estado, setEstado] = useState<Record<string, Estado>>(() =>
    Object.fromEntries(renglones.map((r) => [r.id, { tengo: false, cantidad: r.cantidad, medida: r.elegida }])));
  const [agregados, setAgregados] = useState(0);
  const cambiar = (id: string, c: Partial<Estado>) => { setEstado((e) => ({ ...e, [id]: { ...e[id], ...c } })); setAgregados(0); };

  const faltan = renglones.filter((r) => !estado[r.id].tengo);
  const precioDe = (r: RenglonKit) => {
    const m = r.medidas[estado[r.id].medida];
    return m?.precio != null ? conIva(m.precio, m.tasa_iva) * estado[r.id].cantidad : null;
  };
  const total = faltan.reduce((t, r) => t + (precioDe(r) ?? 0), 0);
  const sinPrecio = faltan.filter((r) => precioDe(r) == null).length;

  function agregarTodo() {
    for (const r of faltan) {
      const { cantidad, medida } = estado[r.id];
      const m = r.medidas[medida];
      if (m) agregar({ id: m.id, sku: m.sku, nombre: m.nombre, unidad: m.unidad }, cantidad);
      else agregarEspecial(r.titulo, cantidad);
    }
    setAgregados(faltan.length);
  }

  return (
    <div className="mt-6 space-y-6">
      {GRUPOS_KIT.map((g) => {
        const deGrupo = renglones.filter((r) => r.grupo === g.id);
        if (deGrupo.length === 0) return null;
        return (
          <div key={g.id}>
            <h3 className="mb-1 text-[13px] font-semibold uppercase tracking-wide text-secundario">{g.nombre}</h3>
            <ul className="divide-y divide-linea rounded-[20px] bg-white px-4 ring-1 ring-linea">
              {deGrupo.map((r) => <Renglon key={r.id} r={r} e={estado[r.id]} precio={precioDe(r)} cambiar={(c) => cambiar(r.id, c)} />)}
            </ul>
          </div>
        );
      })}

      <div className="sticky bottom-3 z-10 rounded-[20px] bg-azul p-4 text-white shadow-lg sm:flex sm:items-center sm:justify-between sm:gap-4">
        <div>
          <p className="text-[13px] text-white/75">{faltan.length} de {renglones.length} por comprar · IVA incluido</p>
          <p className="font-display text-2xl font-semibold tabular-nums">{formatoMoneda(total)}{sinPrecio > 0 && <span className="text-[14px] font-normal text-white/75"> + {sinPrecio} por cotizar</span>}</p>
        </div>
        {agregados > 0 ? (
          <Link href="/carrito" className="mt-3 flex h-12 items-center justify-center rounded-full bg-white px-6 font-semibold text-azul sm:mt-0">Listo, ver carrito ›</Link>
        ) : (
          <button type="button" disabled={faltan.length === 0} onClick={agregarTodo}
            className="mt-3 h-12 w-full rounded-full bg-cian px-6 font-semibold text-sobrecian disabled:opacity-50 sm:mt-0 sm:w-auto">
            Agregar {faltan.length} al carrito
          </button>
        )}
      </div>
      <p className="text-[13px] text-secundario">Las cantidades son una guía; ajústalas a tu obra. Lo que dice «Lo conseguimos» no está en la tienda en línea: te lo cotizamos al confirmar tu pedido.</p>
    </div>
  );
}

function Renglon({ r, e, precio, cambiar }: { r: RenglonKit; e: Estado; precio: number | null; cambiar: (c: Partial<Estado>) => void }) {
  const especial = r.medidas.length === 0;
  return (
    <li className={`flex gap-3 py-3 ${e.tengo ? "opacity-50" : ""}`}>
      <input type="checkbox" checked={e.tengo} onChange={(ev) => cambiar({ tengo: ev.target.checked })} aria-label={`Ya tengo ${r.titulo}`}
        className="mt-1 h-5 w-5 shrink-0 accent-azul" />
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-3">
          <p className={`text-[15px] font-medium leading-snug ${e.tengo ? "line-through" : ""}`}>{r.titulo}</p>
          <p className="shrink-0 text-right text-[14px] tabular-nums">
            {especial ? <span className="rounded-full bg-niebla px-2 py-0.5 text-[12px] font-semibold text-secundario">Lo conseguimos</span>
              : precio != null ? formatoMoneda(precio) : <span className="text-secundario">Por confirmar</span>}
          </p>
        </div>
        {!e.tengo && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <div className="flex h-9 items-center rounded-full ring-1 ring-linea">
              <button type="button" aria-label="Menos" onClick={() => cambiar({ cantidad: Math.max(1, e.cantidad - 1) })} className="h-9 w-9 text-lg text-azul">−</button>
              <span className="min-w-6 text-center text-[14px] font-semibold tabular-nums">{e.cantidad}</span>
              <button type="button" aria-label="Más" onClick={() => cambiar({ cantidad: e.cantidad + 1 })} className="h-9 w-9 text-lg text-azul">+</button>
            </div>
            {r.medidas.length > 1 && (
              <select aria-label="Medida" value={e.medida} onChange={(ev) => cambiar({ medida: Number(ev.target.value) })}
                className="h-9 min-w-0 max-w-full rounded-full bg-white px-3 text-[14px] font-semibold ring-1 ring-linea focus:outline-none focus:ring-2 focus:ring-azul/40">
                {r.medidas.map((m, i) => <option key={m.id} value={i}>{m.etiqueta}</option>)}
              </select>
            )}
          </div>
        )}
      </div>
    </li>
  );
}
