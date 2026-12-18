"use server";

import { redirect } from "next/navigation";
import type postgres from "postgres";
import { sql } from "@/lib/db";
import { requerirInterno } from "@/lib/equipo";
import { mover } from "@/lib/inventario";
import { refrescar } from "@/lib/refrescar";
import { CLAVES_SURTIDO, parametrosSurtido, pedidosParaVuelta } from "@/lib/surtido";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- transacción
type Tx = postgres.TransactionSql<any>;

function refrescarSurtido(tareaId?: string | null, pedidoId?: string) {
  refrescar("/interno/surtido");
  refrescar("/interno/surtido/pantalla");
  refrescar("/interno/mostrador");
  if (tareaId) refrescar(`/interno/surtido/t/${tareaId}`);
  if (pedidoId) { refrescar(`/interno/surtido/${pedidoId}`); refrescar(`/interno/pedidos/${pedidoId}`); refrescar(`/pedido/${pedidoId}`); }
}

/**
 * Aceptar: arranca el cronómetro y crea el recorrido. Si hay parámetros de batch, se suman los pedidos que llegaron casi al mismo tiempo,
 * cada uno con su caja (1, 2, 3…). Para el cliente el pedido ya está en «Recibido».
 */
export async function aceptarPedido(fd: FormData) {
  const yo = await requerirInterno("mostrador");
  const id = String(fd.get("pedido"));
  if (!UUID.test(id)) return;
  const tarea = await sql.begin(async (tx) => {
    const [p] = await tx<{ tarea: string | null; almacen: string | null; estado: string; en_surtido: boolean }[]>`
      select tarea_surtido_id tarea, almacen_surtido almacen, estado, surtir_en_sucursal_desde is not null en_surtido from pedidos where id = ${id} for update`;
    if (!p || !p.en_surtido || !p.almacen) return null;
    if (p.tarea) return p.tarea;
    if (p.estado !== "recibido") return null;
    const pedidos = await pedidosParaVuelta(tx, id, await parametrosSurtido(tx));
    const [t] = await tx<{ id: string }[]>`insert into tareas_surtido (almacen_id, bodeguero_id) values (${p.almacen}, ${yo.id}) returning id`;
    let caja = 0;
    for (const pid of pedidos) {
      caja++;
      const [ok] = await tx`update pedidos set tarea_surtido_id = ${t.id}, caja_surtido = ${pedidos.length > 1 ? caja : null}
                            where id = ${pid} and tarea_surtido_id is null and estado = 'recibido' returning id`;
      if (ok) await tx`insert into pedido_eventos (pedido_id, estado, nota, usuario_id) values (${pid}, 'recibido', ${`Surtido iniciado por ${yo.nombre}${pedidos.length > 1 ? ` (caja ${caja} de ${pedidos.length})` : ""}`}, ${yo.id})`;
    }
    return t.id;
  });
  if (!tarea) return;
  refrescarSurtido(tarea, id);
  redirect(`/interno/surtido/t/${tarea}`);
}

/** Si ya no le queda nada por resolver, el pedido pasa a «Surtido» (listo para entregar o para ruta). */
async function cerrarPedidoSiListo(tx: Tx, pedidoId: string, usuario: string) {
  const [x] = await tx<{ pendientes: number; faltantes: number }[]>`
    select count(*) filter (where cantidad_surtida + cantidad_faltante < cantidad)::int pendientes,
           count(*) filter (where cantidad_faltante > 0)::int faltantes
    from pedido_partidas where pedido_id = ${pedidoId}`;
  if (x.pendientes > 0) return false;
  const [p] = await tx`update pedidos set estado = 'surtido' where id = ${pedidoId} and estado = 'recibido' returning id`;
  if (p) await tx`insert into pedido_eventos (pedido_id, estado, nota, usuario_id) values (${pedidoId}, 'surtido',
    ${x.faltantes ? `Surtido con ${x.faltantes} partida(s) que no estaban: el mostrador ofrece sustituto o envío posterior` : "Surtido en sucursal con escaneo de cada pieza"}, ${usuario})`;
  return true;
}

/** Se escaneó la etiqueta y coincide con la partida → se descuenta del inventario en ese momento. */
export async function tomarPieza(partidaId: string, skuLeido: string, cantidad: number, escaneado = true): Promise<{ error?: string; completo?: boolean; restante?: number }> {
  const yo = await requerirInterno("mostrador");
  if (!UUID.test(partidaId)) return { error: "Partida no válida." };
  if (!(cantidad > 0)) return { error: "Cantidad no válida." };
  const r = await sql.begin(async (tx) => {
    const [x] = await tx<{ pedido_id: string; folio: string; producto_id: string; sku: string; cantidad: number; surtida: number; faltante: number; almacen: string | null; estado: string; tarea: string | null; tarea_estado: string | null; costo: number | null }[]>`
      select pp.pedido_id, p.folio, pp.producto_id, pr.sku, pp.cantidad::float cantidad, pp.cantidad_surtida::float surtida, pp.cantidad_faltante::float faltante,
             p.almacen_surtido almacen, p.estado, p.tarea_surtido_id tarea, t.estado tarea_estado, coalesce(pr.costo_promedio, pp.costo_unitario)::float costo
      from pedido_partidas pp join pedidos p on p.id = pp.pedido_id join productos pr on pr.id = pp.producto_id
      left join tareas_surtido t on t.id = p.tarea_surtido_id
      where pp.id = ${partidaId} for update of pp`;
    if (!x || x.estado !== "recibido" || !x.almacen) return { error: "Este pedido no está en surtido." };
    if (!x.tarea || x.tarea_estado !== "en_curso") return { error: "Primero acepta el pedido." };
    if (x.sku.toUpperCase() !== skuLeido.trim().toUpperCase()) return { error: `No es esta pieza: leíste ${skuLeido} y se necesita ${x.sku}.` };
    const falta = x.cantidad - x.surtida - x.faltante;
    if (falta <= 0) return { error: "Esta partida ya está completa." };
    const q = Math.min(cantidad, falta);
    await mover(tx, { producto: x.producto_id, cantidad: q, tipo: "salida_venta", origen: x.almacen, costo: x.costo, referencia: x.folio, pedido: x.pedido_id, usuario: yo.id, escaneado, nota: escaneado ? null : "Surtido con código escrito (etiqueta sin leer)" });
    await tx`update pedido_partidas set cantidad_surtida = cantidad_surtida + ${q}, costo_unitario = coalesce(costo_unitario, ${x.costo}) where id = ${partidaId}`;
    const completo = await cerrarPedidoSiListo(tx, x.pedido_id, yo.id);
    return { completo, restante: falta - q, tarea: x.tarea, pedido: x.pedido_id };
  });
  if ("error" in r) return { error: r.error };
  refrescarSurtido(r.tarea, r.pedido);
  return { completo: r.completo, restante: r.restante };
}

/**
 * «No está»: lo que falta de la partida queda como faltante (lo que sí se encontró ya se escaneó y descontó).
 * El mostrador recibe el aviso para ofrecer al cliente un sustituto o un envío posterior.
 */
export async function marcarNoEsta(partidaId: string): Promise<{ error?: string; completo?: boolean }> {
  const yo = await requerirInterno("mostrador");
  if (!UUID.test(partidaId)) return { error: "Partida no válida." };
  const r = await sql.begin(async (tx) => {
    const [x] = await tx<{ pedido_id: string; falta: number; tarea: string | null; tarea_estado: string | null; estado: string }[]>`
      select pp.pedido_id, (pp.cantidad - pp.cantidad_surtida - pp.cantidad_faltante)::float falta, p.tarea_surtido_id tarea, t.estado tarea_estado, p.estado
      from pedido_partidas pp join pedidos p on p.id = pp.pedido_id left join tareas_surtido t on t.id = p.tarea_surtido_id
      where pp.id = ${partidaId} for update of pp`;
    if (!x || x.estado !== "recibido" || !x.tarea || x.tarea_estado !== "en_curso") return { error: "Este pedido no está en surtido." };
    if (x.falta <= 0) return { error: "Esta partida ya está resuelta." };
    await tx`update pedido_partidas set cantidad_faltante = cantidad_faltante + ${x.falta}, faltante_en = now(), faltante_por = ${yo.id} where id = ${partidaId}`;
    const completo = await cerrarPedidoSiListo(tx, x.pedido_id, yo.id);
    return { completo, tarea: x.tarea, pedido: x.pedido_id };
  });
  if ("error" in r) return { error: r.error };
  refrescarSurtido(r.tarea, r.pedido);
  return { completo: r.completo };
}

/** Lectura que no coincidió: se cuenta para revisar etiquetas y acomodo (no bloquea nada). */
export async function lecturaErronea(tareaId: string) {
  await requerirInterno("mostrador");
  if (!UUID.test(tareaId)) return;
  await sql`update tareas_surtido set lecturas_erroneas = lecturas_erroneas + 1 where id = ${tareaId} and estado = 'en_curso'`;
}

/** Cerrar la última parada: los pedidos quedan «Surtido» y el mostrador o el andén reciben «Listo para entregar». */
export async function cerrarRecorrido(fd: FormData) {
  const yo = await requerirInterno("mostrador");
  const id = String(fd.get("tarea"));
  if (!UUID.test(id)) return;
  const ok = await sql.begin(async (tx) => {
    const [t] = await tx<{ estado: string }[]>`select estado from tareas_surtido where id = ${id} for update`;
    if (!t || t.estado !== "en_curso") return false;
    const [n] = await tx<{ n: number }[]>`
      select count(*)::int n from pedido_partidas pp join pedidos p on p.id = pp.pedido_id
      where p.tarea_surtido_id = ${id} and pp.cantidad_surtida + pp.cantidad_faltante < pp.cantidad`;
    if (n.n > 0) return false;
    const pedidos = await tx<{ id: string }[]>`select id from pedidos where tarea_surtido_id = ${id}`;
    for (const p of pedidos) await cerrarPedidoSiListo(tx, p.id, yo.id);
    await tx`update tareas_surtido set estado = 'cerrada', cerrada_en = now() where id = ${id}`;
    return true;
  });
  if (!ok) return;
  refrescarSurtido(id);
  redirect(`/interno/surtido/t/${id}`);
}

/** El mostrador ya habló con el cliente del faltante (sustituto o envío posterior). */
export async function atenderFaltante(fd: FormData) {
  await requerirInterno("mostrador");
  const id = String(fd.get("partida"));
  if (!UUID.test(id)) return;
  await sql`update pedido_partidas set faltante_atendido_en = now() where id = ${id} and cantidad_faltante > 0`;
  refrescarSurtido();
}

/** Error de pieza o cantidad detectado después (en mostrador o con el cliente): cuenta para el indicador de exactitud. */
export async function reportarErrorSurtido(fd: FormData) {
  const yo = await requerirInterno("mostrador");
  const id = String(fd.get("pedido"));
  const nota = String(fd.get("nota") ?? "").trim().slice(0, 300);
  if (!UUID.test(id)) return;
  const [p] = await sql<{ estado: string }[]>`update pedidos set error_surtido_en = now(), error_surtido_nota = ${nota || null} where id = ${id} and tarea_surtido_id is not null returning estado`;
  if (p) await sql`insert into pedido_eventos (pedido_id, estado, nota, usuario_id) values (${id}, ${p.estado}, ${"Error de surtido reportado" + (nota ? `: ${nota}` : "")}, ${yo.id})`;
  refrescarSurtido(null, id);
  refrescar("/interno/surtido/indicadores");
}

/** Dirección define los valores; vacío = apagado. */
export async function guardarParametrosSurtido(fd: FormData) {
  const yo = await requerirInterno("admin");
  for (const { clave } of CLAVES_SURTIDO) {
    if (!fd.has(clave)) continue;
    const t = String(fd.get(clave) ?? "").trim();
    const v = t === "" ? null : Number(t);
    if (v != null && !(v > 0)) continue;
    await sql`update parametros_operacion set valor = ${v}, supuesto = ${v == null}, actualizado_por = ${yo.id}, actualizado_en = now() where clave = ${clave}`;
  }
  refrescar("/interno/surtido");
  refrescar("/interno/surtido/reacomodo");
  refrescar("/interno/surtido/indicadores");
}
