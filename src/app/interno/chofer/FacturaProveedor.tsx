"use client";

import { useActionState, useRef, useState } from "react";
import { IconoCamara } from "@/components/Iconos";
import { formatoMoneda } from "@/lib/catalogo-formato";
import { reducirFoto } from "@/lib/reducir-foto";
import { subirFactura, type EstadoFactura } from "./acciones";

/**
 * En la bodega del proveedor: el chofer toma foto de la factura impresa (o sube el XML/PDF) y el sistema la concilia
 * contra la orden de compra. Con foto, muestra lo que se leyó para que el chofer lo compare con el papel.
 */
export function FacturaProveedor({ pedidoId, ocId, folio }: { pedidoId: string; ocId?: string; folio: string }) {
  const [estado, accion, enviando] = useActionState<EstadoFactura, FormData>(subirFactura, {});
  const archivo = useRef<HTMLInputElement>(null);
  const [elegido, setElegido] = useState<string | null>(null);
  const [preparando, setPreparando] = useState(false);

  async function poner(f: File | undefined, esFoto: boolean) {
    if (!f || !archivo.current) return;
    setPreparando(true);
    // Las fotos se reducen en el teléfono: suben rápido con datos móviles y la IA las lee igual.
    const listo = esFoto && f.type.startsWith("image/") ? await reducirFoto(f, 2000, 0.85) : f;
    const dt = new DataTransfer();
    dt.items.add(listo);
    archivo.current.files = dt.files;
    setElegido(esFoto ? "Foto lista" : f.name);
    setPreparando(false);
  }

  return (
    <form action={accion} className="space-y-2 rounded-xl bg-niebla px-3 py-2 text-[14px]">
      <input type="hidden" name="pedido_id" value={pedidoId} />
      {ocId && <input type="hidden" name="oc_id" value={ocId} />}
      <input ref={archivo} type="file" name="factura" className="hidden" tabIndex={-1} />
      <p className="font-semibold">{folio}</p>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-full border-2 border-azul bg-white py-2 font-semibold text-azul">
          <IconoCamara className="h-5 w-5" />
          {preparando ? "Preparando…" : elegido === "Foto lista" ? "Otra foto" : "Foto de la factura"}
          <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => poner(e.target.files?.[0], true)} />
        </label>
        <label className="flex cursor-pointer items-center rounded-full px-3 text-[13px] font-semibold text-secundario underline">
          XML o PDF
          <input type="file" accept=".xml,text/xml,application/xml,application/pdf" className="sr-only" onChange={(e) => poner(e.target.files?.[0], false)} />
        </label>
      </div>
      {elegido && <p className="text-[12px] text-secundario">{elegido} ✓</p>}
      <button disabled={enviando || preparando || !elegido} className="w-full rounded-full bg-azul py-2 font-semibold text-white disabled:opacity-50">
        {enviando ? "Leyendo y cuadrando…" : "Cuadrar contra la orden"}
      </button>
      {estado.mensaje && <p className="font-semibold text-emerald-700">{estado.mensaje}</p>}
      {estado.error && <p className="font-semibold text-red-700">{estado.error}</p>}
      {estado.leida && (
        <details className="rounded-lg bg-white px-3 py-2 text-[13px]" open={!!estado.error}>
          <summary className="cursor-pointer font-semibold">Lo que se leyó{estado.leida.folio ? ` · factura ${estado.leida.folio}` : ""} · total {formatoMoneda(estado.leida.total)}</summary>
          <ul className="mt-1 divide-y divide-linea">
            {estado.leida.renglones.map((r, i) => (
              <li key={i} className="flex gap-2 py-1">
                <span className="w-10 shrink-0 text-right font-semibold tabular-nums">{r.cantidad}</span>
                <span className="min-w-0 flex-1 break-words">{r.descripcion}</span>
                <span className="shrink-0 tabular-nums text-secundario">{formatoMoneda(r.valorUnitario)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </form>
  );
}
