import type postgres from "postgres";
import { sql } from "@/lib/db";
import { ordenarParadas, pesoEfectivo, type PesoClase, type UbicacionRuta } from "@/lib/surtido-ruta";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- sql o transacción
type Tx = postgres.Sql<any> | postgres.TransactionSql<any>;

/** Parámetros del módulo; null = no definido por Dirección (esa función queda apagada). */
export type ParamSurtido = {
  meta_min: number | null;
  ventana_batch_seg: number | null;
  max_partidas_batch: number | null;
  dias_rotacion: number | null;
  periodo_reacomodo_dias: number | null;
};

export const CLAVES_SURTIDO: { clave: string; campo: keyof ParamSurtido }[] = [
  { clave: "surtido_meta_min", campo: "meta_min" },
  { clave: "surtido_ventana_batch_seg", campo: "ventana_batch_seg" },
  { clave: "surtido_max_partidas_batch", campo: "max_partidas_batch" },
  { clave: "surtido_dias_rotacion", campo: "dias_rotacion" },
  { clave: "surtido_periodo_reacomodo_dias", campo: "periodo_reacomodo_dias" },
];

export async function parametrosSurtido(tx: Tx = sql): Promise<ParamSurtido> {
  const f = await tx<{ clave: string; valor: number | null }[]>`
    select clave, valor::float valor from parametros_operacion where clave like 'surtido\\_%'`;
  const p: ParamSurtido = { meta_min: null, ventana_batch_seg: null, max_partidas_batch: null, dias_rotacion: null, periodo_reacomodo_dias: null };
  for (const { clave, campo } of CLAVES_SURTIDO) {
    const v = f.find((x) => x.clave === clave)?.valor;
    p[campo] = v != null && v > 0 ? v : null;
  }
  return p;
}

export type Parada = {
  partida: string;
  pedido: string;
  folio: string;
  caja: number | null;
  producto: string;
  sku: string;
  nombre: string;
  unidad: string;
  imagen_url: string | null;
  cantidad: number;
  surtida: number;
  faltante: number;
  existencia: number;
  peso: PesoClase;
  ubicacion: (UbicacionRuta & { activo: boolean }) | null;
  reservas: { id: string; codigo: string }[];
  desempate: string;
};

/** Paradas de un recorrido, ya en el orden en que se camina la bodega. */
export async function paradasDeTarea(tareaId: string, tx: Tx = sql): Promise<Parada[]> {
  const filas = await tx<(Omit<Parada, "ubicacion" | "peso" | "desempate"> & {
    peso_clase: string | null; categoria_id: string | null;
    u_id: string | null; u_codigo: string | null; u_pasillo: string | null; u_anaquel: string | null; u_nivel: string | null; u_zona: string | null; u_secuencia: number | null; u_activo: boolean | null;
  })[]>`
    select pp.id partida, p.id pedido, p.folio, p.caja_surtido caja, pr.id producto, pr.sku, pr.nombre, coalesce(pr.unidad, 'pieza') unidad, pr.imagen_url,
           pp.cantidad::float cantidad, pp.cantidad_surtida::float surtida, pp.cantidad_faltante::float faltante,
           coalesce(e.cantidad, 0)::float existencia, pr.peso_clase, pr.categoria_id,
           u.id u_id, u.codigo u_codigo, u.pasillo u_pasillo, u.anaquel u_anaquel, u.nivel u_nivel, u.zona u_zona, u.orden u_secuencia, u.activo u_activo,
           coalesce((select json_agg(json_build_object('id', ur.id, 'codigo', ur.codigo) order by ur.orden nulls last, ur.codigo)
                     from ubicaciones_reserva r join ubicaciones ur on ur.id = r.ubicacion_id
                     where r.producto_id = pr.id and ur.almacen_id = p.almacen_surtido and ur.activo), '[]') reservas
    from pedidos p
    join pedido_partidas pp on pp.pedido_id = p.id
    join productos pr on pr.id = pp.producto_id
    left join existencias e on e.producto_id = pr.id and e.almacen_id = p.almacen_surtido
    left join ubicaciones u on u.id = e.ubicacion_id
    where p.tarea_surtido_id = ${tareaId}`;
  return ordenarParadas(filas.map((f) => ({
    partida: f.partida, pedido: f.pedido, folio: f.folio, caja: f.caja, producto: f.producto, sku: f.sku, nombre: f.nombre, unidad: f.unidad,
    imagen_url: f.imagen_url, cantidad: f.cantidad, surtida: f.surtida, faltante: f.faltante, existencia: f.existencia, reservas: f.reservas,
    peso: pesoEfectivo(f.peso_clase, f.unidad, f.categoria_id),
    ubicacion: f.u_id ? { id: f.u_id, codigo: f.u_codigo!, pasillo: f.u_pasillo, anaquel: f.u_anaquel, nivel: f.u_nivel, zona: (f.u_zona ?? "bodega") as UbicacionRuta["zona"], secuencia: f.u_secuencia, activo: f.u_activo ?? true } : null,
    desempate: `${f.nombre}|${f.caja ?? 0}`,
  })));
}

/**
 * Pedidos que entran en la misma vuelta que `pedidoId` (batch, sección 4):
 * llegaron con menos de `ventana` segundos de diferencia, siguen sin recorrido y no se pasan de `max` partidas en total.
 * Sin parámetros definidos, solo el propio pedido.
 */
export async function pedidosParaVuelta(tx: Tx, pedidoId: string, p: ParamSurtido): Promise<string[]> {
  if (p.ventana_batch_seg == null || p.max_partidas_batch == null) return [pedidoId];
  const candidatos = await tx<{ id: string; partidas: number; propio: boolean }[]>`
    with base as (select surtir_en_sucursal_desde desde, almacen_surtido from pedidos where id = ${pedidoId})
    select p.id, (select count(*)::int from pedido_partidas where pedido_id = p.id) partidas, p.id = ${pedidoId} propio
    from pedidos p, base b
    where p.surtir_en_sucursal_desde is not null and p.estado = 'recibido' and p.tarea_surtido_id is null and p.almacen_surtido = b.almacen_surtido
      and abs(extract(epoch from p.surtir_en_sucursal_desde - b.desde)) < ${p.ventana_batch_seg}
    order by (p.id = ${pedidoId}) desc, p.surtir_en_sucursal_desde`;
  const elegidos: string[] = [];
  let total = 0;
  for (const c of candidatos) {
    if (!c.propio && total + c.partidas > p.max_partidas_batch) continue;
    elegidos.push(c.id);
    total += c.partidas;
  }
  return elegidos.length ? elegidos : [pedidoId];
}

/** Recorrido en curso del bodeguero (para regresarlo a donde iba). */
export async function tareaEnCurso(usuarioId: string): Promise<string | null> {
  const [t] = await sql<{ id: string }[]>`select id from tareas_surtido where bodeguero_id = ${usuarioId} and estado = 'en_curso' order by aceptada_en desc limit 1`;
  return t?.id ?? null;
}
