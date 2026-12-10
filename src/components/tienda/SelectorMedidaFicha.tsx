"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

/** Ficha de producto: cambia a otra medida del mismo artículo (cada medida conserva su propia liga /producto/SKU para los QR). */
export function SelectorMedidaFicha({ actual, opciones }: { actual: string; opciones: { sku: string; etiqueta: string; precio: number | null }[] }) {
  const router = useRouter();
  const [cargando, iniciar] = useTransition();
  return (
    <label className="mt-5 block">
      <span className="mb-1.5 block text-[13px] text-secundario">Medida · {opciones.length} disponibles</span>
      <select
        value={actual}
        disabled={cargando}
        onChange={(e) => { const sku = e.target.value; iniciar(() => router.replace(`/producto/${encodeURIComponent(sku)}`, { scroll: false })); }}
        className="h-12 w-full rounded-2xl bg-white px-4 text-[16px] font-semibold text-tinta ring-1 ring-linea focus:outline-none focus:ring-2 focus:ring-azul/40 disabled:opacity-60"
      >
        {opciones.map((o) => <option key={o.sku} value={o.sku}>{o.etiqueta}{o.precio == null ? " · precio a confirmar" : ""}</option>)}
      </select>
    </label>
  );
}
