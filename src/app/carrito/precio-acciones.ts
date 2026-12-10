"use server";

import { clientePorCodigoPrecio, listaDeCuenta } from "@/lib/clientes";
import { preciosConVolumen, preciosParaLista } from "@/lib/precios";
import { cuentaActual } from "@/lib/sesion";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type PrecioCliente = { lista?: string; publico?: number; tuyo?: number; puntos?: number; error?: string };

/**
 * Carrito: precio con la lista del cliente (plomero, constructora) — por su código y celular, o porque la cuenta ya está ligada.
 * Solo informa el ahorro; el pedido vuelve a calcular todo en el servidor.
 */
export async function precioCliente(lineasIn: { id: string; cantidad: number }[], codigo?: string, telefono?: string): Promise<PrecioCliente> {
  const lineas = (Array.isArray(lineasIn) ? lineasIn : []).filter((l) => UUID.test(String(l?.id)) && Number(l.cantidad) > 0).slice(0, 200)
    .map((l) => ({ id: String(l.id), cantidad: Math.min(Math.floor(Number(l.cantidad)), 10000) }));
  let lista: { listaId: string; lista: string } | null = null;
  if (codigo?.trim()) {
    lista = await clientePorCodigoPrecio(String(codigo), String(telefono ?? ""));
    if (!lista) return { error: "El código no coincide con el celular registrado. Revisa los dos o pregunta en Tuval." };
  } else {
    const cuenta = await cuentaActual();
    lista = cuenta ? await listaDeCuenta(cuenta.id) : null;
    if (!lista) return {};
  }
  if (lineas.length === 0) return { lista: lista.lista };
  const ids = lineas.map((l) => l.id);
  const [publico, { precios, nivel }] = await Promise.all([preciosParaLista(ids, null), preciosConVolumen(lineas, lista.listaId)]);
  const suma = (m: Map<string, number | null>) => Math.round(lineas.reduce((s, l) => s + (m.get(l.id) ?? 0) * l.cantidad, 0) * 100) / 100;
  return { lista: lista.lista, publico: suma(publico), tuyo: suma(precios), puntos: nivel?.puntos ?? 0 };
}
