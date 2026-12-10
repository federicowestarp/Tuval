"use client";

import { useEffect, useState } from "react";
import { useCarrito } from "@/components/carrito/CarritoProvider";
import { conIva, formatoMoneda } from "@/lib/catalogo-formato";
import { herramientaSugerida } from "./tienda-acciones";

type Sugerida = Awaited<ReturnType<typeof herramientaSugerida>>[number];

/** "¿Ya tienes con qué instalarlo?": herramienta del mismo sistema que la tubería del carrito, por artículo con selector de medida. */
export function HerramientaSugerida() {
  const { lineas } = useCarrito();
  const ids = lineas.filter((l) => !l.especial).map((l) => l.id).sort().join(",");
  const [sugeridas, setSugeridas] = useState<Sugerida[]>([]);

  useEffect(() => {
    let vigente = true;
    herramientaSugerida(ids ? ids.split(",") : []).then((r) => { if (vigente) setSugeridas(r); }).catch(() => {});
    return () => { vigente = false; };
  }, [ids]);

  if (sugeridas.length === 0) return null;
  return (
    <div className="rounded-[20px] bg-niebla p-5">
      <p className="font-semibold">¿Ya tienes con qué instalarlo?</p>
      <p className="mt-1 text-[13px] text-secundario">Herramienta para {[...new Set(sugeridas.map((s) => s.sistema))].join(" y ")}.</p>
      <ul className="mt-3 divide-y divide-linea">
        {sugeridas.map((s) => <Renglon key={s.clave} s={s} />)}
      </ul>
    </div>
  );
}

function Renglon({ s }: { s: Sugerida }) {
  const { agregar } = useCarrito();
  const inicial = Math.max(0, s.medidas.findIndex((m) => m.precio != null));
  const [i, setI] = useState(inicial);
  const m = s.medidas[i];
  return (
    <li className="py-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[15px] font-medium leading-snug">{s.titulo}</p>
          <p className="text-[13px] text-secundario">{m.precio != null ? `${formatoMoneda(conIva(m.precio))} IVA incluido` : "Precio a confirmar"}</p>
        </div>
        <button type="button" onClick={() => agregar({ id: m.id, sku: m.sku, nombre: m.nombre, unidad: m.unidad })} className="shrink-0 rounded-full bg-azul px-4 py-2 text-[14px] font-semibold text-white">Agregar</button>
      </div>
      {s.medidas.length > 1 && (
        <select aria-label="Medida" value={i} onChange={(e) => setI(Number(e.target.value))}
          className="mt-2 h-10 w-full rounded-xl bg-white px-3 text-[14px] font-semibold ring-1 ring-linea focus:outline-none focus:ring-2 focus:ring-azul/40">
          {s.medidas.map((x, j) => <option key={x.id} value={j}>{x.etiqueta}</option>)}
        </select>
      )}
    </li>
  );
}
