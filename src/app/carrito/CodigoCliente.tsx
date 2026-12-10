"use client";

import { useEffect, useState, useTransition } from "react";
import { conIva, formatoMoneda } from "@/lib/catalogo-formato";
import { campo, etiqueta } from "@/components/ui";
import { precioCliente, type PrecioCliente } from "./precio-acciones";

/**
 * Plomero o constructora: su código de cliente (lo da Tuval) + su celular registrado = su lista de precios en línea.
 * Si la cuenta ya está ligada a su ficha, se aplica sola. Aquí solo se muestra el ahorro; el pedido recalcula en el servidor.
 */
export function CodigoCliente({ lineas, listaCuenta, inicial, onPrecio }: { lineas: { id: string; cantidad: number }[]; listaCuenta: string | null; inicial?: string; onPrecio?: (r: PrecioCliente | null) => void }) {
  const [abierto, setAbierto] = useState(!!inicial);
  const [codigo, setCodigo] = useState(inicial ?? "");
  const [res, setRes] = useState<PrecioCliente | null>(null);
  const [cargando, iniciar] = useTransition();
  const clave = lineas.map((l) => `${l.id}:${l.cantidad}`).join(",");

  const consultar = (cod?: string) => iniciar(async () => {
    const tel = (document.getElementById("telefono") as HTMLInputElement | null)?.value ?? "";
    const r: PrecioCliente = await precioCliente(lineas, cod, tel).catch(() => ({ error: "Sin conexión. Intenta de nuevo." }));
    setRes(r);
    onPrecio?.(r.lista ? r : null);
  });

  // Recalcula el ahorro cuando cambia el carrito (cuenta ligada o código ya aplicado).
  useEffect(() => {
    if (listaCuenta || (res?.lista && codigo)) consultar(listaCuenta ? undefined : codigo);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo cuando cambia el carrito
  }, [clave, listaCuenta]);

  const ahorro = res?.publico != null && res.tuyo != null ? Math.round((res.publico - res.tuyo) * 100) / 100 : 0;
  const resumen = res?.lista && (
    <p className="mt-2 text-[14px] text-azul">
      Precio {res.lista} aplicado{ahorro > 0 && <> · ahorras <strong>{formatoMoneda(conIva(ahorro))}</strong> con IVA en este pedido</>}
      {!!res.puntos && <> (incluye descuento por volumen)</>}.
    </p>
  );

  if (listaCuenta) {
    return <div className="mt-4 rounded-2xl bg-azul/5 p-4 text-[14px]"><p className="font-semibold">Compras con tu precio de {listaCuenta}.</p>{resumen}</div>;
  }
  if (!abierto) {
    return <button type="button" onClick={() => setAbierto(true)} className="mt-4 text-[14px] font-semibold text-azul underline">¿Eres plomero o constructora? Usa tu código de cliente</button>;
  }
  return (
    <div className="mt-4">
      <label className={etiqueta} htmlFor="codigo_cliente">Código de cliente</label>
      <div className="flex gap-2">
        <input id="codigo_cliente" name="codigo_cliente" value={codigo} onChange={(e) => { setCodigo(e.target.value.toUpperCase()); setRes(null); onPrecio?.(null); }}
          className={`${campo} uppercase`} placeholder="CL-XXXXXX" autoCapitalize="characters" autoComplete="off" />
        <button type="button" disabled={cargando || codigo.trim().length < 6} onClick={() => consultar(codigo)}
          className="shrink-0 rounded-full bg-azul px-5 text-[15px] font-semibold text-white disabled:opacity-50">{cargando ? "…" : "Aplicar"}</button>
      </div>
      <p className="mt-1 text-[13px] text-secundario">Se valida con el celular que tienes registrado en Tuval. Si no lo tienes, pídelo por WhatsApp.</p>
      {res?.error && <p role="alert" className="mt-2 text-[14px] font-semibold text-red-700">{res.error}</p>}
      {resumen}
    </div>
  );
}
