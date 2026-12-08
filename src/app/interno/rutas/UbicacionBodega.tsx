"use client";

import { useActionState } from "react";
import { guardarUbicacion, type EstadoUbicacion } from "./acciones";

/** Ubicación de una bodega: acepta la liga de Google Maps (corta o larga), "lat, lng" o la dirección, y dice si se guardó. */
export function UbicacionBodega({ id, nombre }: { id: string; nombre: string }) {
  const [e, accion, guardando] = useActionState<EstadoUbicacion, FormData>(guardarUbicacion, {});
  return (
    <form action={accion} className="mt-2">
      <input type="hidden" name="almacen" value={id} />
      <div className="flex gap-2">
        <input name="ubicacion" placeholder={`Ubicación de ${nombre}`} className="h-10 min-w-0 flex-1 rounded-full border border-linea bg-white px-4" />
        <button disabled={guardando} className="shrink-0 rounded-full bg-azul px-4 font-semibold text-white disabled:opacity-50">{guardando ? "Buscando…" : "Guardar"}</button>
      </div>
      {e.error && <p role="alert" className="mt-1 px-2 text-[13px] font-semibold text-red-700">{e.error}</p>}
      {e.ok && <p className="mt-1 px-2 text-[13px] font-semibold text-emerald-700">{e.ok}</p>}
    </form>
  );
}
