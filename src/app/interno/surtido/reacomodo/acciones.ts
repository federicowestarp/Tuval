"use server";

import { sql } from "@/lib/db";
import { requerirInterno } from "@/lib/equipo";
import { sucursal } from "@/lib/inventario";
import { refrescar } from "@/lib/refrescar";
import { parametrosSurtido } from "@/lib/surtido";
import { clasificarRotacion } from "@/lib/surtido-ruta";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Rotación A/B/C con las salidas por venta de la sucursal en los últimos [DIAS_ROTACION] días. */
export async function recalcularRotacion() {
  await requerirInterno("supervisor");
  const p = await parametrosSurtido();
  if (p.dias_rotacion == null) return;
  const s = await sucursal();
  const [salidas, todos] = await Promise.all([
    sql<{ producto: string; veces: number }[]>`
      select producto_id producto, count(*)::int veces from movimientos_inventario
      where tipo = 'salida_venta' and almacen_origen = ${s.id} and creado_en > now() - make_interval(days => ${Math.round(p.dias_rotacion)}::int)
      group by producto_id`,
    sql<{ id: string }[]>`select producto_id id from existencias where almacen_id = ${s.id} and (cantidad > 0 or ubicacion_id is not null)`,
  ]);
  const clases = clasificarRotacion(salidas, [...new Set([...todos.map((x) => x.id), ...salidas.map((x) => x.producto)])]);
  for (const c of ["A", "B", "C"] as const) {
    const ids = [...clases].filter(([, v]) => v === c).map(([k]) => k);
    if (ids.length) await sql`update productos set rotacion_clase = ${c}, rotacion_calculada_en = now() where id = any(${ids}::uuid[])`;
  }
  refrescar("/interno/surtido/reacomodo");
}

/** Intercambiar de lugar un SKU A lejano con un SKU C cercano. Queda registrado: ningún producto cambia de lugar sin registrarse. */
export async function intercambiarLugares(fd: FormData) {
  const yo = await requerirInterno("supervisor");
  const a = String(fd.get("a")), c = String(fd.get("c"));
  if (!UUID.test(a) || !UUID.test(c)) return;
  const s = await sucursal();
  await sql.begin(async (tx) => {
    const filas = await tx<{ producto_id: string; ubicacion_id: string | null }[]>`
      select producto_id, ubicacion_id from existencias where almacen_id = ${s.id} and producto_id in (${a}, ${c}) for update`;
    const ua = filas.find((x) => x.producto_id === a)?.ubicacion_id ?? null, uc = filas.find((x) => x.producto_id === c)?.ubicacion_id ?? null;
    if (!ua || !uc) return;
    await tx`update existencias set ubicacion_id = ${uc} where almacen_id = ${s.id} and producto_id = ${a}`;
    await tx`update existencias set ubicacion_id = ${ua} where almacen_id = ${s.id} and producto_id = ${c}`;
    await tx`insert into cambios_ubicacion (producto_id, almacen_id, de_ubicacion, a_ubicacion, motivo, usuario_id) values
      (${a}, ${s.id}, ${ua}, ${uc}, 'Reacomodo por rotación (A más cerca del despacho)', ${yo.id}),
      (${c}, ${s.id}, ${uc}, ${ua}, 'Reacomodo por rotación (C más lejos del despacho)', ${yo.id})`;
  });
  refrescar("/interno/surtido/reacomodo");
  refrescar("/interno/plano");
}
