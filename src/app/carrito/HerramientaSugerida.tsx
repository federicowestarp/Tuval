"use client";

import { useEffect, useState } from "react";
import { useCarrito } from "@/components/carrito/CarritoProvider";
import { formatoMoneda } from "@/lib/catalogo-formato";
import { herramientaSugerida } from "./tienda-acciones";

type Sugerida = Awaited<ReturnType<typeof herramientaSugerida>>[number];

/** "¿Ya tienes con qué instalarlo?": herramienta del mismo sistema que la tubería del carrito. */
export function HerramientaSugerida() {
  const { lineas, agregar } = useCarrito();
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
        {sugeridas.map((s) => (
          <li key={s.id} className="flex items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="text-[15px] font-medium leading-snug">{s.nombre}</p>
              <p className="text-[13px] text-secundario">{s.precio != null ? `${formatoMoneda(s.precio)} más IVA` : "Precio a confirmar"}</p>
            </div>
            <button type="button" onClick={() => agregar({ id: s.id, sku: s.sku, nombre: s.nombre, unidad: s.unidad })} className="shrink-0 rounded-full bg-azul px-4 py-2 text-[14px] font-semibold text-white">Agregar</button>
          </li>
        ))}
      </ul>
    </div>
  );
}
