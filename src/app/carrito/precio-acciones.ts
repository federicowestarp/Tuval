"use server";

import { clientePorCodigoPrecio, listaDeCuenta } from "@/lib/clientes";
import { preciosConVolumen, preciosParaLista } from "@/lib/precios";
import { cuentaActual } from "@/lib/sesion";
import { sql } from "@/lib/db";
import { totalesVenta } from "@/lib/totales";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Totales CON IVA (cada producto con su tasa: 16 % o 0 %). */
export type PrecioCliente = { lista?: string; publico?: number; tuyo?: number; puntos?: number; sinPrecio?: number; error?: string };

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
  }
  const ids = lineas.map((l) => l.id);
  const tasas = new Map((ids.length ? await sql<{ id: string; tasa: number }[]>`select id, tasa_iva::float tasa from productos where id = any(${ids}::uuid[])` : []).map((t) => [t.id, t.tasa]));
  const suma = (m: Map<string, number | null>) => totalesVenta(lineas.map((l) => ({ precio: m.get(l.id) ?? 0, cantidad: l.cantidad, tasa_iva: tasas.get(l.id) }))).total;
  if (!lista) {
    // Sin lista especial: total a precio público (para el botón "Enviar pedido").
    if (lineas.length === 0) return {};
    const publico = await preciosParaLista(ids, null);
    return { publico: suma(publico), sinPrecio: lineas.filter((l) => publico.get(l.id) == null).length };
  }
  if (lineas.length === 0) return { lista: lista.lista };
  const [publico, { precios, nivel }] = await Promise.all([preciosParaLista(ids, null), preciosConVolumen(lineas, lista.listaId)]);
  return { lista: lista.lista, publico: suma(publico), tuyo: suma(precios), puntos: nivel?.puntos ?? 0, sinPrecio: lineas.filter((l) => precios.get(l.id) == null).length };
}
