"use server";

import { sql } from "@/lib/db";
import { requerirInterno } from "@/lib/equipo";
import { estadoCuenta, puntosDe } from "@/lib/clientes";
import { paramLealtad } from "@/lib/lealtad";
import { preciosConVolumen, type NivelVolumen } from "@/lib/precios";

export type InfoCliente = {
  id: string; nombre: string; telefono: string | null; rfc: string | null; lista: string | null; listaId: string | null;
  puntos: number; valorPunto: number; credito: { activo: boolean; disponible: number | null; vencido: number };
};

export async function infoCliente(id: string): Promise<InfoCliente | null> {
  await requerirInterno("mostrador");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [c] = await sql<{ id: string; nombre: string; telefono: string | null; rfc: string | null; lista: string | null; lista_precio_id: string | null }[]>`
    select c.id, c.nombre, c.telefono, c.rfc, l.nombre lista, c.lista_precio_id from clientes c left join listas_precio l on l.id = c.lista_precio_id where c.id = ${id}`;
  if (!c) return null;
  const [cuenta, puntos, lp] = await Promise.all([estadoCuenta(id), puntosDe(id), paramLealtad()]);
  return {
    id: c.id, nombre: c.nombre, telefono: c.telefono, rfc: c.rfc, lista: c.lista, listaId: c.lista_precio_id,
    puntos, valorPunto: lp.valor_punto ?? 1,
    credito: { activo: cuenta.activo && cuenta.limite != null, disponible: cuenta.disponible, vencido: cuenta.vencido },
  };
}

/** Precios (sin IVA) de la lista del cliente para el carrito, con el descuento por volumen que alcance el monto. */
export async function preciosDeLista(lineas: { id: string; cantidad: number }[], listaId: string | null): Promise<{ precios: Record<string, number | null>; nivel: NivelVolumen | null }> {
  await requerirInterno("mostrador");
  const ls = (lineas ?? []).filter((x) => /^[0-9a-f-]{36}$/i.test(x.id) && Number(x.cantidad) > 0).slice(0, 200).map((x) => ({ id: x.id, cantidad: Number(x.cantidad) }));
  if (!ls.length) return { precios: {}, nivel: null };
  const r = await preciosConVolumen(ls, listaId && /^[0-9a-f-]{36}$/i.test(listaId) ? listaId : null);
  return { precios: Object.fromEntries(r.precios), nivel: r.nivel };
}
