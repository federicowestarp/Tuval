"use client";

import { useEffect } from "react";

/**
 * Botones de las páginas de impresión: Imprimir y Volver. Estas páginas no tienen menú; en la app instalada en el
 * celular (sin barra del navegador) Volver es la única salida. Regresa en el historial; si la página se abrió sola
 * (pestaña nueva o liga directa) intenta cerrarla y, si el navegador no lo permite, va a `volver`.
 */
export function Imprimir({ volver = "/interno" }: { volver?: string }) {
  useEffect(() => {
    const t = setTimeout(() => window.print(), 300);
    return () => clearTimeout(t);
  }, []);
  function regresar() {
    if (window.history.length > 1) return window.history.back();
    window.close();
    setTimeout(() => window.location.assign(volver), 200);
  }
  return (
    <div className="mt-4 grid grid-cols-2 gap-2 print:hidden">
      <button type="button" onClick={regresar} className="rounded border border-black py-2">‹ Volver</button>
      <button type="button" onClick={() => window.print()} className="rounded border border-black bg-black py-2 font-semibold text-white">Imprimir</button>
    </div>
  );
}
