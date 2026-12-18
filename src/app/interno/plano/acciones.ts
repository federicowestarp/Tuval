"use server";

import { sql } from "@/lib/db";
import { requerirInterno } from "@/lib/equipo";
import { sucursal } from "@/lib/inventario";
import { refrescar } from "@/lib/refrescar";
import { ubicacionesDe } from "@/lib/plano";
import { secuenciaEnS } from "@/lib/surtido-ruta";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** "A-D" → A,B,C,D · "1-4" → 1..4 · "A,B,F" → A,B,F */
function rango(t: string): string[] {
  const s = t.trim().toUpperCase();
  const m = s.match(/^([A-Z]|\d+)\s*-\s*([A-Z]|\d+)$/);
  if (m) {
    const [a, b] = [m[1], m[2]];
    if (/^\d+$/.test(a) && /^\d+$/.test(b)) return Array.from({ length: Math.max(0, Math.min(Number(b) - Number(a) + 1, 50)) }, (_, i) => String(Number(a) + i));
    if (/^[A-Z]$/.test(a) && /^[A-Z]$/.test(b)) return Array.from({ length: Math.max(0, b.charCodeAt(0) - a.charCodeAt(0) + 1) }, (_, i) => String.fromCharCode(a.charCodeAt(0) + i));
  }
  return s.split(/[,\s]+/).filter(Boolean).slice(0, 50);
}

/** Alta en bloque: un pasillo con sus anaqueles y niveles (código P1-A-3 = pasillo 1, anaquel A, nivel 3 desde abajo). */
export async function crearUbicaciones(fd: FormData) {
  await requerirInterno("supervisor");
  const pasillo = String(fd.get("pasillo") ?? "").trim().toUpperCase().slice(0, 10);
  const anaqueles = rango(String(fd.get("anaqueles") ?? ""));
  const niveles = Math.min(Math.max(Number(fd.get("niveles")) || 1, 1), 12);
  const zona = ["bodega", "anden_tubo", "autoservicio"].includes(String(fd.get("zona"))) ? String(fd.get("zona")) : "bodega";
  if (!pasillo || anaqueles.length === 0) return;
  const s = await sucursal();
  for (const a of anaqueles) for (let n = 1; n <= niveles; n++) {
    await sql`insert into ubicaciones (almacen_id, codigo, pasillo, anaquel, nivel, zona) values (${s.id}, ${`P${pasillo}-${a}-${n}`}, ${pasillo}, ${a}, ${String(n)}, ${zona})
              on conflict (almacen_id, codigo) do nothing`;
  }
  refrescar("/interno/plano");
}

export async function borrarUbicacion(fd: FormData) {
  const yo = await requerirInterno("supervisor");
  const id = String(fd.get("id"));
  if (!UUID.test(id)) return;
  await sql.begin(async (tx) => {
    await tx`insert into cambios_ubicacion (producto_id, almacen_id, de_ubicacion, a_ubicacion, motivo, usuario_id)
             select producto_id, almacen_id, null, null, 'Se borró su ubicación', ${yo.id} from existencias where ubicacion_id = ${id}`;
    await tx`update existencias set ubicacion_id = null where ubicacion_id = ${id}`;
    await tx`delete from ubicaciones where id = ${id}`;
  });
  refrescar("/interno/plano");
}

/**
 * Dónde vive un producto en la sucursal (surtido, chequeos y quiosco), su ubicación de reserva y su clase de peso.
 * Ningún producto cambia de lugar sin registrarse: cada cambio queda en cambios_ubicacion.
 */
export async function asignarUbicacion(fd: FormData) {
  const yo = await requerirInterno("mostrador");
  const producto = String(fd.get("producto_id")), ubicacion = String(fd.get("ubicacion_id"));
  if (!UUID.test(producto)) return;
  const nueva = UUID.test(ubicacion) ? ubicacion : null;
  const s = await sucursal();
  await sql.begin(async (tx) => {
    const [antes] = await tx<{ ubicacion_id: string | null }[]>`select ubicacion_id from existencias where producto_id = ${producto} and almacen_id = ${s.id} for update`;
    await tx`
      insert into existencias (producto_id, almacen_id, cantidad, ubicacion_id) values (${producto}, ${s.id}, 0, ${nueva})
      on conflict (producto_id, almacen_id) do update set ubicacion_id = excluded.ubicacion_id`;
    if ((antes?.ubicacion_id ?? null) !== nueva) {
      await tx`insert into cambios_ubicacion (producto_id, almacen_id, de_ubicacion, a_ubicacion, motivo, usuario_id)
               values (${producto}, ${s.id}, ${antes?.ubicacion_id ?? null}, ${nueva}, 'Asignación en Plano y ubicaciones', ${yo.id})`;
    }
    if (fd.has("reserva_id")) {
      const reserva = String(fd.get("reserva_id"));
      await tx`delete from ubicaciones_reserva r using ubicaciones u where u.id = r.ubicacion_id and u.almacen_id = ${s.id} and r.producto_id = ${producto}`;
      if (UUID.test(reserva) && reserva !== nueva) await tx`insert into ubicaciones_reserva (producto_id, ubicacion_id) values (${producto}, ${reserva}) on conflict do nothing`;
    }
    if (fd.has("peso_clase")) {
      const peso = String(fd.get("peso_clase"));
      await tx`update productos set peso_clase = ${["pesado", "normal", "tubo"].includes(peso) ? peso : null} where id = ${producto}`;
    }
  });
  refrescar("/interno/plano");
  const [p] = await sql<{ sku: string }[]>`select sku from productos where id = ${producto}`;
  if (p) refrescar(`/interno/escanear/${p.sku}`);
}

/** Zona, secuencia de recorrido y activo de una ubicación. */
export async function guardarUbicacion(fd: FormData) {
  await requerirInterno("supervisor");
  const id = String(fd.get("id"));
  if (!UUID.test(id)) return;
  const zona = String(fd.get("zona"));
  const secuencia = String(fd.get("secuencia") ?? "").trim();
  const n = secuencia === "" ? null : Math.round(Number(secuencia));
  if (!["bodega", "anden_tubo", "autoservicio"].includes(zona) || (n != null && !(n > 0))) return;
  await sql`update ubicaciones set zona = ${zona}, orden = ${n}, activo = ${fd.get("activo") === "on"} where id = ${id}`;
  refrescar("/interno/plano");
}

/** Numera todas las ubicaciones activas siguiendo el recorrido en «S» (se puede corregir una por una después). */
export async function ordenarEnS() {
  await requerirInterno("supervisor");
  const s = await sucursal();
  const ubs = await ubicacionesDe(s.id);
  const sec = secuenciaEnS(ubs);
  await sql.begin(async (tx) => {
    for (const u of ubs) await tx`update ubicaciones set orden = ${sec.get(u.id) ?? null} where id = ${u.id}`;
  });
  refrescar("/interno/plano");
}
