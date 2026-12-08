"use server";

import { refrescar } from "@/lib/refrescar";
import { sql } from "@/lib/db";
import { requerirInterno } from "@/lib/equipo";
import { guardarArchivo, TIPOS_IMAGEN } from "@/lib/archivos";
import { hoyMx, rutaDeHoy } from "@/lib/ruta";
import { conciliarFactura, type FacturaConceptos } from "@/lib/proceso";
import { leerFacturaFoto, type PartidaOc } from "@/lib/leer-factura";
import { leerCfdi } from "@/lib/cfdi";
import { momento } from "@/lib/momento";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function asegurarRuta(choferId: string, vehiculoId: string | null = null, t: Date = new Date()) {
  const [r] = await sql<{ id: string }[]>`
    insert into rutas (chofer_id, fecha, iniciada_en, vehiculo_id) values (${choferId}, ${hoyMx()}, ${t}, ${vehiculoId})
    on conflict (chofer_id, fecha) do update set iniciada_en = coalesce(rutas.iniciada_en, ${t}), terminada_en = null,
      vehiculo_id = coalesce(excluded.vehiculo_id, rutas.vehiculo_id)
    returning id`;
  return r.id;
}

export async function iniciarRuta(fd: FormData) {
  const yo = await requerirInterno();
  const v = String(fd.get("vehiculo_id") ?? "");
  const id = await asegurarRuta(yo.id, UUID.test(v) ? v : null, momento(fd));
  const odo = Math.round(Number(fd.get("odometro")));
  let foto: string | null = null;
  try { foto = await guardarArchivo(fd.get("foto_odometro"), TIPOS_IMAGEN); } catch { foto = null; }
  if (odo > 0) await sql`update rutas set odometro_inicio = coalesce(odometro_inicio, ${odo}), foto_odometro_inicio = coalesce(foto_odometro_inicio, ${foto}) where id = ${id}`;
  refrescar("/interno/chofer");
}

export async function terminarRuta(fd: FormData) {
  const yo = await requerirInterno();
  const odo = Math.round(Number(fd.get("odometro")));
  let foto: string | null = null;
  try { foto = await guardarArchivo(fd.get("foto_odometro"), TIPOS_IMAGEN); } catch { foto = null; }
  await sql`
    update rutas set terminada_en = ${momento(fd)},
      odometro_fin = case when ${odo > 0} and ${odo} >= coalesce(odometro_inicio, 0) then ${odo > 0 ? odo : null}::int else odometro_fin end,
      foto_odometro_fin = coalesce(${foto}, foto_odometro_fin)
    where chofer_id = ${yo.id} and fecha = ${hoyMx()}`;
  refrescar("/interno/chofer");
}

/** El chofer toma el pedido: queda "en ruta" y el cliente ve su ubicación. */
export async function salirAEntregar(fd: FormData) {
  const yo = await requerirInterno();
  const pedidoId = String(fd.get("pedido_id"));
  if (!UUID.test(pedidoId)) return;
  const t = momento(fd);
  const rutaId = await asegurarRuta(yo.id, null, t);
  await sql.begin(async (tx) => {
    const [p] = await tx<{ estado: string }[]>`select estado from pedidos where id = ${pedidoId} for update`;
    if (!p || (p.estado !== "surtido" && p.estado !== "en_ruta")) return;
    await tx`update pedidos set estado = 'en_ruta' where id = ${pedidoId}`;
    const [e] = await tx`select 1 from entregas where pedido_id = ${pedidoId} and estado in ('programada', 'en_ruta')`;
    if (e) await tx`update entregas set ruta_id = ${rutaId}, estado = 'en_ruta' where pedido_id = ${pedidoId} and estado in ('programada', 'en_ruta')`;
    else await tx`insert into entregas (pedido_id, ruta_id, estado) values (${pedidoId}, ${rutaId}, 'en_ruta')`;
    if (p.estado !== "en_ruta") await tx`insert into pedido_eventos (pedido_id, estado, nota, usuario_id, creado_en) values (${pedidoId}, 'en_ruta', 'Salió a entregar', ${yo.id}, ${t})`;
  });
  refrescar("/interno/chofer");
}

export async function registrarPosicion(lat: number, lng: number, precision: number | null) {
  const yo = await requerirInterno();
  if (!(lat > 14 && lat < 33 && lng > -118 && lng < -86)) return;
  const r = await rutaDeHoy(yo.id);
  if (!r || r.terminada_en) return;
  await sql`insert into posiciones_ruta (ruta_id, lat, lng, precision_m) values (${r.id}, ${lat}, ${lng}, ${precision})`;
}

export type EstadoEntrega = { error?: string; ok?: boolean };

/** Entrega con evidencia: al menos una foto; nombre de quien recibe salvo entrega sin recepción. */
export async function entregar(_prev: EstadoEntrega, fd: FormData): Promise<EstadoEntrega> {
  const yo = await requerirInterno();
  const pedidoId = String(fd.get("pedido_id"));
  if (!UUID.test(pedidoId)) return { error: "Pedido no válido." };
  const [p] = await sql<{ estado: string; sin_recepcion_solicitada: boolean }[]>`select estado, sin_recepcion_solicitada from pedidos where id = ${pedidoId}`;
  if (!p || (p.estado !== "en_ruta" && p.estado !== "surtido")) return { error: "Este pedido ya no está pendiente de entrega." };

  const sinRecepcion = fd.get("sin_recepcion") === "on";
  if (sinRecepcion && !p.sin_recepcion_solicitada) return { error: "El cliente no autorizó dejarlo sin recepción." };
  const recibio = String(fd.get("recibio") ?? "").trim();
  if (!sinRecepcion && recibio.length < 3) return { error: "Escribe quién recibió." };
  const fotos = fd.getAll("fotos").filter((f): f is File => typeof f !== "string" && f.size > 0).slice(0, 4);
  if (fotos.length === 0) return { error: "Toma al menos una foto del material entregado." };
  const lat = Number(fd.get("lat")) || null;
  const lng = Number(fd.get("lng")) || null;

  // Revisión casilla por casilla: lo que realmente se recibió de cada partida.
  let checklist: { id: string; recibida: number }[] = [];
  try { checklist = JSON.parse(String(fd.get("checklist") ?? "[]")); } catch { checklist = []; }
  const partidas = await sql<{ id: string; cantidad: number }[]>`select id, cantidad::float cantidad from pedido_partidas where pedido_id = ${pedidoId}`;
  const recibido = partidas.map((x) => {
    const c = checklist.find((k) => k.id === x.id);
    const r = c ? Number(c.recibida) : x.cantidad;
    return { id: x.id, cantidad: x.cantidad, recibida: Number.isFinite(r) && r >= 0 ? Math.min(r, x.cantidad) : x.cantidad };
  });
  const conFaltantes = recibido.some((x) => x.recibida < x.cantidad);

  let ids: string[];
  let firma: string | null = null;
  try {
    ids = (await Promise.all(fotos.map((f) => guardarArchivo(f, TIPOS_IMAGEN)))).filter((x): x is string => !!x);
    firma = await guardarArchivo(fd.get("firma"), ["image/png"]);
  } catch (e) {
    return { error: (e as Error).message };
  }
  if (!sinRecepcion && !firma) return { error: "Falta la firma de quien recibe." };

  const t = momento(fd);
  const rutaId = await asegurarRuta(yo.id, null, t);
  await sql.begin(async (tx) => {
    let [e] = await tx<{ id: string }[]>`select id from entregas where pedido_id = ${pedidoId} and estado in ('programada', 'en_ruta') limit 1`;
    if (!e) [e] = await tx<{ id: string }[]>`insert into entregas (pedido_id, ruta_id, estado) values (${pedidoId}, ${rutaId}, 'en_ruta') returning id`;
    await tx`
      update entregas set estado = 'entregada', entregada_en = ${t}, sin_recepcion = ${sinRecepcion},
        recibio_nombre = ${sinRecepcion ? null : recibio}, recibio_telefono = ${String(fd.get("recibio_telefono") ?? "").replace(/\D/g, "") || null},
        notas = ${String(fd.get("notas") ?? "").trim() || null}, lat = ${lat}, lng = ${lng},
        firma_archivo_id = ${firma}, checklist = ${tx.json(recibido as never)}
      where id = ${e.id}`;
    for (const x of recibido) await tx`update pedido_partidas set cantidad_recibida = ${x.recibida} where id = ${x.id}`;
    for (const a of ids) await tx`insert into entrega_fotos (entrega_id, url, lat, lng) values (${e.id}, ${"/archivos/" + a}, ${lat}, ${lng})`;
    await tx`update pedidos set estado = ${conFaltantes ? "entregado_con_faltantes" : "entregado"} where id = ${pedidoId} and estado in ('en_ruta', 'surtido')`;
    await tx`update paradas_ruta set salida_en = ${t} where pedido_id = ${pedidoId} and tipo = 'entrega' and salida_en is null`;
    await tx`
      insert into pedido_eventos (pedido_id, estado, nota, usuario_id, creado_en)
      values (${pedidoId}, ${conFaltantes ? "entregado_con_faltantes" : "entregado"},
              ${(sinRecepcion ? "Entregado sin recepción (con foto)" : `Recibió y firmó ${recibio}`) + (conFaltantes ? ` · faltó: ${recibido.filter((x) => x.recibida < x.cantidad).length} partida(s)` : "")}, ${yo.id}, ${t})`;
  });
  refrescar("/interno/chofer");
  return { ok: true };
}

/** Llegó a la bodega del proveedor (o a la sucursal) a recoger. */
export async function llegarARecoger(fd: FormData) {
  const yo = await requerirInterno();
  const almacen = String(fd.get("almacen_id"));
  if (!UUID.test(almacen)) return;
  const t = momento(fd);
  const rutaId = await asegurarRuta(yo.id, null, t);
  const [abierta] = await sql`select 1 from paradas_ruta where ruta_id = ${rutaId} and tipo = 'recoleccion' and salida_en is null`;
  if (!abierta) await sql`insert into paradas_ruta (ruta_id, tipo, almacen_id, lat, lng, llegada_en) values (${rutaId}, 'recoleccion', ${almacen}, ${Number(fd.get("lat")) || null}, ${Number(fd.get("lng")) || null}, ${t})`;
  refrescar("/interno/chofer");
}

/** Recogió: los pedidos marcados pasan a "surtido" y la parada se cierra (tiempo de espera en bodega). */
export async function salirDeRecoger(fd: FormData) {
  const yo = await requerirInterno();
  const pedidos = fd.getAll("pedido_id").map(String).filter((x) => UUID.test(x));
  const t = momento(fd);
  // Sin señal el teléfono no conoce el id de la parada: se usa la recolección abierta de este chofer.
  let parada = String(fd.get("parada_id") ?? "");
  if (!UUID.test(parada)) {
    const [a] = await sql<{ id: string }[]>`
      select pr.id from paradas_ruta pr join rutas r on r.id = pr.ruta_id
      where r.chofer_id = ${yo.id} and pr.tipo = 'recoleccion' and pr.salida_en is null order by pr.llegada_en desc limit 1`;
    if (!a) return;
    parada = a.id;
  }
  await sql.begin(async (tx) => {
    const [p] = await tx<{ almacen: string }[]>`
      update paradas_ruta pr set salida_en = ${t} from rutas r, almacenes a
      where pr.id = ${parada} and r.id = pr.ruta_id and r.chofer_id = ${yo.id} and a.id = pr.almacen_id and pr.salida_en is null
      returning a.nombre almacen`;
    if (!p) return;
    for (const id of pedidos) {
      const [u] = await tx`update pedidos set estado = 'surtido' where id = ${id} and estado = 'comprado_proveedor' returning id`;
      if (!u) continue;
      await tx`insert into parada_pedidos (parada_id, pedido_id) values (${parada}, ${id}) on conflict do nothing`;
      await tx`insert into pedido_eventos (pedido_id, estado, nota, usuario_id, creado_en) values (${id}, 'surtido', ${"Recolectado en " + p.almacen}, ${yo.id}, ${t})`;
    }
  });
  refrescar("/interno/chofer");
}

/** Llegó con el cliente: desde aquí corre el tiempo de espera en obra. */
export async function llegueConCliente(fd: FormData) {
  const yo = await requerirInterno();
  const pedidoId = String(fd.get("pedido_id"));
  if (!UUID.test(pedidoId)) return;
  const t = momento(fd);
  const rutaId = await asegurarRuta(yo.id, null, t);
  const [ya] = await sql`select 1 from paradas_ruta where pedido_id = ${pedidoId} and tipo = 'entrega' and salida_en is null`;
  if (!ya) await sql`insert into paradas_ruta (ruta_id, tipo, pedido_id, lat, lng, llegada_en) values (${rutaId}, 'entrega', ${pedidoId}, ${Number(fd.get("lat")) || null}, ${Number(fd.get("lng")) || null}, ${t})`;
  refrescar("/interno/chofer");
}

export type EstadoCarga = { error?: string; ok?: number };

/** Carga de gasolina: queda como gasto del vehículo de la ruta, con litros y odómetro (rendimiento km/l). */
export async function cargarCombustible(prev: EstadoCarga, fd: FormData): Promise<EstadoCarga> {
  const yo = await requerirInterno();
  const litros = Number(String(fd.get("litros") ?? "").replace(",", "."));
  const monto = Number(String(fd.get("monto") ?? "").replace(/[$,\s]/g, ""));
  const odo = Math.round(Number(fd.get("odometro")));
  if (!(litros > 0) || !(monto > 0)) return { error: "Escribe litros y monto." };
  const r = await rutaDeHoy(yo.id);
  const [ruta] = r ? await sql<{ vehiculo_id: string | null }[]>`select vehiculo_id from rutas where id = ${r.id}` : [];
  if (!ruta?.vehiculo_id) return { error: "Inicia la ruta con un vehículo antes de registrar gasolina." };
  let foto: string | null;
  try { foto = await guardarArchivo(fd.get("ticket"), TIPOS_IMAGEN); } catch (e) { return { error: (e as Error).message }; }
  if (!foto) return { error: "Toma foto del ticket." };
  await sql`
    insert into gastos (fecha, categoria, concepto, monto, vehiculo_id, forma_pago, comprobante_id, creado_por, litros, odometro)
    values (${hoyMx()}, 'combustible', ${`Gasolina ${litros} L`}, ${monto}, ${ruta.vehiculo_id}, ${String(fd.get("forma_pago") || "Efectivo")}, ${foto}, ${yo.id}, ${litros}, ${odo > 0 ? odo : null})`;
  refrescar("/interno/chofer");
  return { ok: (prev.ok ?? 0) + 1 };
}

/** Renglón para que el chofer revise antes de cuadrar: una partida de la orden o un renglón de la factura que no está en ella. */
export type RenglonRevisar = { productoId: string | null; producto: string; pedido: number | null; leido: number; precio: number | null };
export type EstadoFactura = { error?: string; mensaje?: string; revisar?: { folio: string | null; total: number; renglones: RenglonRevisar[] } };

/**
 * En la bodega del proveedor: el chofer sube la factura y el sistema la concilia contra la orden de compra.
 * XML del CFDI: se lee y se concilia directo. Foto o PDF de la factura impresa, en dos pasos:
 *   1. "leer": la IA la lee (`leerFacturaFoto`) y se le muestra al chofer el pedido con la cantidad leída de cada
 *      partida, editable, por si la foto se leyó mal;
 *   2. "confirmar": con las cantidades que el chofer revisó se concilia contra la orden de compra.
 * Sin IA, la foto queda guardada para revisión manual.
 */
export async function subirFactura(_prev: EstadoFactura, fd: FormData): Promise<EstadoFactura> {
  const yo = await requerirInterno();
  const pedidoId = String(fd.get("pedido_id"));
  if (!UUID.test(pedidoId)) return { error: "Pedido no válido." };
  // Con varios proveedores, cada factura va contra su orden de compra.
  const ocId = String(fd.get("oc_id") ?? "");
  const [oc] = UUID.test(ocId)
    ? await sql<{ id: string; folio: string }[]>`select id, folio from ordenes_compra where id = ${ocId} and pedido_id = ${pedidoId} and estado <> 'cancelada'`
    : await sql<{ id: string; folio: string }[]>`select id, folio from ordenes_compra where pedido_id = ${pedidoId} and estado <> 'cancelada' order by creado_en desc limit 1`;
  if (!oc) return { error: "Este pedido no tiene orden de compra." };

  const conciliar = async (factura: FacturaConceptos, origen: string) => {
    const dif = await sql.begin(async (tx) => {
      const d = await conciliarFactura(tx, oc.id, factura);
      await tx`insert into pedido_eventos (pedido_id, estado, nota, usuario_id)
               select id, estado, ${d.length ? `Factura${origen} con ${d.length} diferencia(s) contra ${oc.folio}` : `Factura${origen} conciliada contra ${oc.folio}`}, ${yo.id} from pedidos where id = ${pedidoId}`;
      return d;
    });
    refrescar(`/interno/pedidos/${pedidoId}`);
    const precio = (x: (typeof dif)[number]) =>
      x.costoOc != null && x.costoFactura != null && Math.abs(x.costoFactura - x.costoOc) / x.costoOc > 0.01 ? `, precio $${x.costoFactura} vs $${x.costoOc}` : "";
    return dif.length
      ? { error: `La factura no cuadra con la orden: ${dif.map((x) => `${x.producto} (pedido ${x.esperado}, factura ${x.facturado}${precio(x)})`).join("; ")}. Revísalo en bodega antes de salir.` }
      : { mensaje: "Factura conciliada ✓ Todo cuadra con la orden de compra." };
  };

  // Paso 2 de la foto: el chofer ya revisó las cantidades.
  if (fd.get("paso") === "confirmar") {
    let revision: NonNullable<EstadoFactura["revisar"]>;
    try { revision = JSON.parse(String(fd.get("revision"))); } catch { return { error: "Vuelve a tomar la foto de la factura." }; }
    if (!Array.isArray(revision?.renglones)) return { error: "Vuelve a tomar la foto de la factura." };
    const correcciones: { producto: string; leido: number; chofer: number }[] = [];
    const conceptos: FacturaConceptos["conceptos"] = [];
    const revisadas: RenglonRevisar[] = [];
    revision.renglones.forEach((r, i) => {
      const cantidad = Number(String(fd.get(`cant_${i}`) ?? "").replace(",", "."));
      const c = Number.isFinite(cantidad) && cantidad >= 0 ? cantidad : r.leido;
      if (c !== r.leido) correcciones.push({ producto: String(r.producto), leido: r.leido, chofer: c });
      revisadas.push({ ...r, leido: c });
      if (c === 0) return; // no viene en la factura
      const precio = r.precio ?? 0;
      conceptos.push({ productoId: r.productoId, codigo: null, descripcion: String(r.producto), cantidad: c, valorUnitario: precio, importe: precio * c });
    });
    const n = correcciones.length;
    const origen = ` (leída de foto${n ? `, ${n} cantidad${n === 1 ? "" : "es"} corregida${n === 1 ? "" : "s"} por el chofer` : ""})`;
    // Aviso a la oficina solo si el chofer cambió algo de lo que leyó la cámara (sale en el tablero hasta que se revisa).
    await sql`update ordenes_compra set correcciones_chofer = ${n ? sql.json(correcciones) : null},
              correcciones_revisadas_en = null, correcciones_revisadas_por = null where id = ${oc.id}`;
    const res = await conciliar({ folio: revision.folio ?? null, total: Number(revision.total) || 0, conceptos }, origen);
    // Si no cuadra, el chofer sigue viendo la tabla (con lo que escribió) para revisar otra vez o tomar otra foto.
    return res.error ? { ...res, revisar: { ...revision, renglones: revisadas } } : res;
  }

  const f = fd.get("factura");
  if (!f || typeof f === "string" || f.size === 0) return { error: "Toma la foto de la factura o elige el archivo." };
  let archivo: string | null;
  try { archivo = await guardarArchivo(f, ["text/xml", "application/xml", "application/pdf", ...TIPOS_IMAGEN]); } catch (e) { return { error: (e as Error).message }; }
  await sql`update ordenes_compra set factura_archivo_id = ${archivo} where id = ${oc.id}`;
  if (/xml/.test(f.type) || f.name.toLowerCase().endsWith(".xml")) {
    await sql`update ordenes_compra set correcciones_chofer = null where id = ${oc.id}`;
    return conciliar(leerCfdi(await f.text()), "");
  }

  // Paso 1 de la foto: leerla y armar el pedido con lo leído para que el chofer lo revise.
  const partidas = await sql<(PartidaOc & { costo: number | null })[]>`
    select pr.id "productoId", pr.nombre producto, ocp.cantidad::float cantidad, ocp.costo_unitario::float costo,
           (select sku_proveedor from productos_proveedor x where x.producto_id = pr.id and x.proveedor_id = oc.proveedor_id) codigo
    from orden_compra_partidas ocp join productos pr on pr.id = ocp.producto_id join ordenes_compra oc on oc.id = ocp.orden_id
    where ocp.orden_id = ${oc.id} order by pr.nombre`;
  const r = await leerFacturaFoto(Buffer.from(await f.arrayBuffer()), f.type, partidas);
  if (!r) {
    refrescar(`/interno/pedidos/${pedidoId}`);
    return { mensaje: "Factura guardada. La revisa el operador contra la orden de compra." };
  }
  if (!r.factura) return { error: `${r.problema ?? "No se pudo leer la factura."} Toma otra foto: la hoja completa, derecha y con buena luz.` };
  const conceptos = r.factura.conceptos;
  const renglones: RenglonRevisar[] = partidas.map((p) => {
    const suyos = conceptos.filter((c) => c.productoId === p.productoId);
    return { productoId: p.productoId, producto: p.producto, pedido: p.cantidad, leido: suyos.reduce((t, c) => t + c.cantidad, 0), precio: suyos[0]?.valorUnitario ?? p.costo };
  });
  for (const c of conceptos.filter((c) => !c.productoId)) renglones.push({ productoId: null, producto: c.descripcion, pedido: null, leido: c.cantidad, precio: c.valorUnitario });
  return { revisar: { folio: r.factura.folio, total: r.factura.total, renglones } };
}
