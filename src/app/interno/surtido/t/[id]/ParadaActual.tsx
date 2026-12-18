"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { EscanerQR, skuDeQr } from "@/components/interno/EscanerQR";
import { lecturaErronea, marcarNoEsta, tomarPieza } from "../../acciones";

type Props = {
  tarea: string;
  partida: string;
  sku: string;
  nombre: string;
  codigoUbicacion: string | null;
  falta: number;
  unidad: string;
  reservas: string[];
};

/**
 * Una acción principal por pantalla: escanear (la pieza o la ubicación). Si no coincide, se avisa con texto.
 * «No está»: sugiere la ubicación de reserva; si tampoco está, lo que falta queda como faltante y el mostrador recibe el aviso.
 */
export function ParadaActual({ tarea, partida, sku, nombre, codigoUbicacion, falta, unidad, reservas }: Props) {
  const [escaneando, setEscaneando] = useState(false);
  const [leido, setLeido] = useState(false);
  const [escrito, setEscrito] = useState(false);
  const [cantidad, setCantidad] = useState(String(falta));
  const [noEsta, setNoEsta] = useState(false);
  const [mensaje, setMensaje] = useState<{ ok: boolean; t: string } | null>(null);
  const [enviando, iniciar] = useTransition();
  const router = useRouter();

  const leer = (texto: string, aMano = false) => {
    setEscaneando(false);
    setEscrito(aMano);
    const s = (skuDeQr(texto) ?? texto).trim().toUpperCase();
    const esPieza = s === sku.toUpperCase();
    const esUbicacion = !!codigoUbicacion && s === codigoUbicacion.toUpperCase();
    if (!esPieza && !esUbicacion) {
      setLeido(false);
      setMensaje({ ok: false, t: `No coincide: leíste ${s}. Aquí va ${nombre}${codigoUbicacion ? ` en ${codigoUbicacion}` : ""}.` });
      navigator.vibrate?.(80);
      lecturaErronea(tarea);
      return;
    }
    setLeido(true);
    setMensaje({ ok: true, t: esPieza ? "Pieza correcta. Confirma cuántas tomas." : "Ubicación correcta. Confirma cuántas tomas." });
  };

  const tomar = () => iniciar(async () => {
    const r = await tomarPieza(partida, sku, Number(cantidad), !escrito);
    if (r.error) { setMensaje({ ok: false, t: r.error }); return; }
    setLeido(false);
    setMensaje(null);
    router.refresh();
  });

  const confirmarNoEsta = () => iniciar(async () => {
    const r = await marcarNoEsta(partida);
    if (r.error) { setMensaje({ ok: false, t: r.error }); return; }
    setNoEsta(false);
    setMensaje(null);
    router.refresh();
  });

  if (noEsta) {
    return (
      <div className="space-y-3 rounded-[20px] bg-white p-4">
        <p className="text-[18px] font-semibold">No está: faltan {falta} {unidad}</p>
        {reservas.length > 0 ? (
          <p className="rounded-2xl bg-[#E8F1FB] p-3 text-[16px]">Busca primero en reserva: <strong className="font-mono text-[20px]">{reservas.join(" · ")}</strong></p>
        ) : <p className="text-[15px] text-secundario">Este producto no tiene ubicación de reserva.</p>}
        <p className="text-[14px] text-secundario">Si encontraste algunas, regresa, escanéalas y pon cuántas tomaste. Lo que siga faltando se marca aquí y el mostrador le ofrece al cliente un sustituto o un envío posterior.</p>
        <div className="grid gap-2">
          {reservas.length > 0 && <button type="button" onClick={() => { setNoEsta(false); setEscaneando(true); }} className="min-h-12 rounded-full bg-azul text-[16px] font-semibold text-white">La encontré en reserva: escanear</button>}
          <button type="button" disabled={enviando} onClick={confirmarNoEsta} className="min-h-12 rounded-full border-2 border-tinta text-[16px] font-semibold">{enviando ? "Avisando al mostrador…" : `Confirmo: faltan ${falta} ${unidad}`}</button>
          <button type="button" onClick={() => setNoEsta(false)} className="min-h-11 text-[15px] text-azul">Regresar</button>
        </div>
        {mensaje && <p role="status" className="text-[15px] font-semibold">{mensaje.ok ? "" : "Aviso: "}{mensaje.t}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {escaneando && <EscanerQR titulo={`Escanea ${nombre} o la ubicación`} onLeer={leer} onCerrar={() => setEscaneando(false)} />}
      {leido ? (
        <form onSubmit={(e) => { e.preventDefault(); tomar(); }} className="flex gap-2">
          <input value={cantidad} onChange={(e) => setCantidad(e.target.value)} inputMode="decimal" aria-label="Cantidad que tomas" className="h-14 w-24 rounded-2xl border border-linea text-center text-[24px] font-semibold" />
          <span className="self-center text-[15px] text-secundario">{unidad}</span>
          <button disabled={enviando} className="min-h-14 flex-1 rounded-full bg-azul text-[18px] font-semibold text-white">{enviando ? "Descontando…" : "Tomé, siguiente"}</button>
        </form>
      ) : (
        <button type="button" onClick={() => { setMensaje(null); setEscaneando(true); }} className="min-h-14 w-full rounded-full bg-azul text-[18px] font-semibold text-white">Escanear</button>
      )}
      {mensaje && <p role="status" className="text-[16px] font-semibold">{mensaje.ok ? "✓ " : "Aviso: "}{mensaje.t}</p>}
      <button type="button" onClick={() => { setMensaje(null); setLeido(false); setNoEsta(true); }} className="min-h-12 w-full rounded-full border border-linea bg-white text-[16px] font-semibold">No está</button>
    </div>
  );
}
