import type postgres from "postgres";
import { sql } from "@/lib/db";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- sql o transacción
type Tx = postgres.Sql<any> | postgres.TransactionSql<any>;

/**
 * Recalcula precios (sin IVA) de las listas con margen: precio = costo ÷ (1 − margen).
 * Margen de la categoría en esa lista, o el margen base de la lista. Costo = costo promedio del inventario
 * o, si no hay, el menor costo de proveedor. Los precios marcados "fijo" no se tocan.
 */
export async function recalcularPrecios(tx: Tx = sql, productos?: string[]) {
  const r = await tx`
    insert into precios (lista_id, producto_id, precio, actualizado_en)
    select l.id, p.id, round(k.costo / (1 - coalesce(m.margen, l.margen_base)), 2), now()
    from productos p
    cross join listas_precio l
    left join margenes_lista m on m.lista_id = l.id and m.categoria_id = p.categoria_id
    cross join lateral (select coalesce(p.costo_promedio, (select min(costo) from productos_proveedor pp where pp.producto_id = p.id and pp.costo > 0)) costo) k
    where l.activa and p.activo and k.costo > 0 and coalesce(m.margen, l.margen_base) is not null
      ${productos?.length ? tx`and p.id = any(${productos}::uuid[])` : tx``}
    on conflict (lista_id, producto_id) do update set precio = excluded.precio, actualizado_en = now()
    where not precios.fijo and precios.precio is distinct from excluded.precio`;
  return r.count;
}

/** Precio sin IVA para la lista del cliente; si no tiene precio en esa lista, el de Público. */
export async function preciosParaLista(productos: string[], listaId: string | null, tx: Tx = sql) {
  const filas = await tx<{ id: string; precio: number | null }[]>`
    select p.id, coalesce(
      ${listaId ? tx`(select precio from precios where producto_id = p.id and lista_id = ${listaId})` : tx`null`},
      (select precio from precios where producto_id = p.id and lista_id = (select id from listas_precio where nombre = 'Público')))::float precio
    from productos p where p.id = any(${productos}::uuid[])`;
  return new Map(filas.map((f) => [f.id, f.precio]));
}

export type NivelVolumen = {
  puntos: number; desde: number; subtotal: number; manual: boolean;
  siguiente: { desde: number; puntos: number } | null;
};

/**
 * Precios de la lista del cliente con descuento por volumen. El monto (sin IVA) del pedido a precio de lista decide el nivel;
 * a cada producto se le bajan esos puntos de margen: precio = costo ÷ (1 − max(margen − puntos, piso)).
 * Solo aplica a precios de la lista del cliente (no al respaldo de Público) que no sean fijos ni tengan costo desconocido.
 */
export async function preciosConVolumen(lineas: { id: string; cantidad: number }[], listaId: string | null, tx: Tx = sql) {
  const ids = [...new Set(lineas.map((l) => l.id))];
  const precios = await preciosParaLista(ids, listaId, tx);
  if (!listaId || !ids.length) return { precios, nivel: null as NivelVolumen | null };
  const [l] = await tx<{ v1: number | null; p1: number | null; v2: number | null; p2: number | null; manual: number | null; piso: number | null }[]>`
    select vol1_desde::float v1, vol1_puntos::float p1, vol2_desde::float v2, vol2_puntos::float p2, manual_desde::float manual, margen_piso::float piso
    from listas_precio where id = ${listaId}`;
  if (!l || l.v1 == null || !l.p1) return { precios, nivel: null };
  const subtotal = Math.round(lineas.reduce((s, x) => s + (precios.get(x.id) ?? 0) * x.cantidad, 0) * 100) / 100;
  const n2 = l.v2 != null && l.p2 != null && subtotal >= l.v2;
  const puntos = n2 ? l.p2! : subtotal >= l.v1 ? l.p1 : 0;
  const siguiente = puntos === 0 ? { desde: l.v1, puntos: l.p1 } : !n2 && l.v2 != null && l.p2 != null ? { desde: l.v2, puntos: l.p2 } : null;
  const nivel: NivelVolumen = { puntos, desde: n2 ? l.v2! : puntos ? l.v1 : 0, subtotal, manual: l.manual != null && subtotal >= l.manual, siguiente };
  if (!puntos) return { precios, nivel };
  const filas = await tx<{ id: string; precio: number }[]>`
    select p.id, round(k.costo / (1 - greatest(coalesce(m.margen, li.margen_base) - ${puntos}, ${l.piso ?? 0})), 2)::float precio
    from productos p
    join listas_precio li on li.id = ${listaId}
    join precios pr on pr.producto_id = p.id and pr.lista_id = li.id and not pr.fijo
    left join margenes_lista m on m.lista_id = li.id and m.categoria_id = p.categoria_id
    cross join lateral (select coalesce(p.costo_promedio, (select min(costo) from productos_proveedor pp where pp.producto_id = p.id and pp.costo > 0)) costo) k
    where p.id = any(${ids}::uuid[]) and k.costo > 0 and coalesce(m.margen, li.margen_base) is not null`;
  for (const f of filas) { const antes = precios.get(f.id); if (antes != null && f.precio < antes) precios.set(f.id, f.precio); }
  return { precios, nivel };
}
