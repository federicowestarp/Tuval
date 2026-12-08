"use client";

import type React from "react";

/** Control segmentado (estilo iOS) que funciona como radio dentro de un formulario. */
export function Segmentado({
  name, valor, onCambio, opciones,
}: { name: string; valor: string; onCambio: (v: string) => void; opciones: { id: string; texto: string; nota?: string; deshabilitada?: boolean }[] }) {
  // Con más de 3 opciones, en celular se acomodan en dos renglones (4 → 2×2, 5+ → 3 columnas); desde sm, todas en uno.
  const n = opciones.length;
  const movil = n <= 3 ? n : n === 4 ? 2 : 3;
  return (
    <div
      role="radiogroup"
      className="grid grid-cols-[repeat(var(--cm),minmax(0,1fr))] gap-1 rounded-2xl bg-niebla p-1 sm:grid-cols-[repeat(var(--cn),minmax(0,1fr))]"
      style={{ "--cm": movil, "--cn": n } as React.CSSProperties}
    >
      {opciones.map((o) => (
        <label
          key={o.id}
          className={`flex min-h-12 min-w-0 cursor-pointer flex-col items-center justify-center rounded-xl px-2 py-2 text-center text-[15px] font-semibold transition ${
            o.deshabilitada ? "cursor-not-allowed text-secundario/60" : valor === o.id ? "bg-white text-azul shadow-sm" : "text-secundario"
          }`}
        >
          <input type="radio" name={name} value={o.id} checked={valor === o.id} disabled={o.deshabilitada} onChange={() => onCambio(o.id)} className="sr-only" />
          {o.texto}
          {o.nota && <span className="text-[11px] font-medium">{o.nota}</span>}
        </label>
      ))}
    </div>
  );
}
