"use client";

import { useActionState, useRef, useState } from "react";
import { IconoCamara } from "@/components/Iconos";
import { formatoMoneda } from "@/lib/catalogo-formato";
import { reducirFoto } from "@/lib/reducir-foto";
import { subirFactura, type EstadoFactura } from "./acciones";

/**
 * En la bodega del proveedor. Foto de la factura impresa, en dos pasos: la IA la lee y el chofer ve el pedido con la
 * cantidad leída de cada partida, la corrige si la foto se leyó mal y cuadra contra la orden de compra.
 * El XML (o PDF) se sube y se cuadra directo.
 */
export function FacturaProveedor({ pedidoId, ocId, folio }: { pedidoId: string; ocId?: string; folio: string }) {
  const [estado, accion, enviando] = useActionState<EstadoFactura, FormData>(subirFactura, {});
  const archivo = useRef<HTMLInputElement>(null);
  const [elegido, setElegido] = useState<string | null>(null);
  const [preparando, setPreparando] = useState(false);
  const [otraFoto, setOtraFoto] = useState(false);
  const rev = estado.revisar;
  // Cantidades que escribe el chofer; se reinician con cada lectura nueva.
  const [cant, setCant] = useState<string[]>([]);
  const [revVista, setRevVista] = useState(rev);
  if (rev !== revVista) {
    setRevVista(rev);
    setCant(rev ? rev.renglones.map((r) => String(r.leido)) : []);
    setOtraFoto(false);
  }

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

  const ocultos = (
    <>
      <input type="hidden" name="pedido_id" value={pedidoId} />
      {ocId && <input type="hidden" name="oc_id" value={ocId} />}
    </>
  );

  return (
    <div className="space-y-2 rounded-xl bg-niebla px-3 py-2 text-[14px]">
      <p className="font-semibold">{folio}</p>

      {(!rev || otraFoto) && (
        <form action={accion} className="space-y-2">
          {ocultos}
          <input type="hidden" name="paso" value="leer" />
          <input ref={archivo} type="file" name="factura" className="hidden" tabIndex={-1} />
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
            {enviando ? "Leyendo la factura…" : elegido === "Foto lista" ? "Leer factura" : "Cuadrar contra la orden"}
          </button>
        </form>
      )}

      {rev && !otraFoto && (
        <form action={accion} className="space-y-2">
          {ocultos}
          <input type="hidden" name="paso" value="confirmar" />
          <input type="hidden" name="revision" value={JSON.stringify(rev)} />
          <p className="text-[13px]">
            <span className="font-semibold">Revisa contra el papel</span>
            <span className="text-secundario"> · factura {rev.folio ?? "sin folio"} · total {formatoMoneda(rev.total)}. Si una cantidad se leyó mal, corrígela.</span>
          </p>
          <div className="overflow-hidden rounded-lg bg-white">
            <div className="grid grid-cols-[minmax(0,1fr)_3.2rem_4.5rem] gap-2 border-b border-linea px-2 py-1 text-[12px] font-semibold text-secundario">
              <span>Producto</span><span className="text-right">Pedido</span><span className="text-center">Factura</span>
            </div>
            {rev.renglones.map((r, i) => {
              const n = Number((cant[i] ?? "").replace(",", "."));
              const distinto = r.pedido == null ? n > 0 : n !== r.pedido;
              return (
                <label key={i} className={`grid grid-cols-[minmax(0,1fr)_3.2rem_4.5rem] items-center gap-2 border-b border-linea px-2 py-1.5 last:border-0 ${distinto ? "bg-red-50" : ""}`}>
                  <span className="min-w-0 break-words text-[13px] leading-tight">
                    {r.pedido == null && <span className="font-semibold text-red-700">No pedido: </span>}{r.producto}
                    {r.precio != null && <span className="block text-[11px] text-secundario">{formatoMoneda(r.precio)} c/u</span>}
                  </span>
                  <span className="text-right font-semibold tabular-nums">{r.pedido ?? "—"}</span>
                  <input name={`cant_${i}`} inputMode="decimal" value={cant[i] ?? ""} onChange={(e) => setCant((c) => c.map((x, k) => (k === i ? e.target.value : x)))}
                    className={`h-9 w-full rounded-lg border px-1 text-center text-[16px] tabular-nums ${distinto ? "border-red-400 text-red-700" : "border-linea"}`} />
                </label>
              );
            })}
          </div>
          <button disabled={enviando} className="w-full rounded-full bg-azul py-2 font-semibold text-white disabled:opacity-50">
            {enviando ? "Cuadrando…" : "Cuadrar contra la orden"}
          </button>
          <button type="button" onClick={() => { setOtraFoto(true); setElegido(null); }} className="w-full text-[13px] font-semibold text-secundario underline">
            Tomar otra foto
          </button>
        </form>
      )}

      {estado.mensaje && <p className="font-semibold text-emerald-700">{estado.mensaje}</p>}
      {estado.error && <p className="font-semibold text-red-700">{estado.error}</p>}
    </div>
  );
}
