"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { sql } from "@/lib/db";
import { requerirInterno } from "@/lib/equipo";
import { afinarConGoogle, replanear } from "@/lib/rutas-plan";
import { resolverUbicacion } from "@/lib/google-maps";
import { refrescar } from "@/lib/refrescar";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const t = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

/** Afina con Google al terminar la respuesta (no hace esperar); al terminar, refresca rutas y chofer. */
async function conGoogle(rutaId: string) {
  after(async () => {
    try {
      if (await afinarConGoogle(rutaId)) { revalidatePath("/interno/rutas"); revalidatePath("/interno/chofer"); }
    } catch (e) { console.error("afinarConGoogle", (e as Error).message); }
  });
}

/** Asigna los pedidos elegidos a la ruta del chofer en esa fecha y la arma (orden por hora límite y cercanía). */
export async function armarRuta(fd: FormData) {
  const yo = await requerirInterno("operador");
  const fecha = t(fd, "fecha"), chofer = t(fd, "chofer_id"), vehiculo = t(fd, "vehiculo_id"), origen = t(fd, "origen_id"), hora = t(fd, "hora_salida");
  const pedidos = fd.getAll("pedido_id").map(String).filter((x) => UUID.test(x));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || !UUID.test(chofer) || pedidos.length === 0) return;
  const salida = /^\d{1,2}:\d{2}$/.test(hora) ? new Date(`${fecha}T${hora.padStart(5, "0")}:00-06:00`) : null;
  let rutaId = "";
  await sql.begin(async (tx) => {
    const [r] = await tx<{ id: string }[]>`
      insert into rutas (chofer_id, fecha, vehiculo_id, origen_almacen_id, salida_planeada, planeada_por)
      values (${chofer}, ${fecha}, ${UUID.test(vehiculo) ? vehiculo : null}, ${UUID.test(origen) ? origen : null}, ${salida}, ${yo.id})
      on conflict (chofer_id, fecha) do update set
        vehiculo_id = coalesce(excluded.vehiculo_id, rutas.vehiculo_id), origen_almacen_id = coalesce(excluded.origen_almacen_id, rutas.origen_almacen_id),
        salida_planeada = coalesce(excluded.salida_planeada, rutas.salida_planeada), planeada_por = excluded.planeada_por
      returning id`;
    rutaId = r.id;
    for (const p of pedidos) {
      // Si ya estaba en otra ruta sin salir, se mueve a esta.
      const [e] = await tx<{ id: string }[]>`select id from entregas where pedido_id = ${p} and estado in ('programada', 'en_ruta') limit 1`;
      if (e) await tx`update entregas set ruta_id = ${r.id} where id = ${e.id} and estado = 'programada'`;
      else await tx`insert into entregas (pedido_id, ruta_id, estado) values (${p}, ${r.id}, 'programada')`;
    }
    await replanear(tx, r.id);
  });
  // Tiempos reales de manejo: se piden a Google sin hacer esperar a quien planea.
  await conGoogle(rutaId);
  refrescar("/interno/rutas");
  refrescar("/interno/chofer");
  redirect(`/interno/rutas?fecha=${fecha}#ruta-${rutaId}`);
}

export async function reoptimizar(fd: FormData) {
  await requerirInterno("operador");
  const id = t(fd, "ruta");
  if (!UUID.test(id)) return;
  await sql.begin((tx) => replanear(tx, id));
  await conGoogle(id);
  refrescar("/interno/rutas");
  refrescar("/interno/chofer");
}

export async function quitarDeRuta(fd: FormData) {
  await requerirInterno("operador");
  const id = t(fd, "entrega");
  if (!UUID.test(id)) return;
  let rutaAfinar = "";
  await sql.begin(async (tx) => {
    const [e] = await tx<{ ruta_id: string }[]>`delete from entregas where id = ${id} and estado = 'programada' returning ruta_id`;
    if (e?.ruta_id) { await replanear(tx, e.ruta_id); rutaAfinar = e.ruta_id; }
  });
  if (rutaAfinar) await conGoogle(rutaAfinar);
  refrescar("/interno/rutas");
  refrescar("/interno/chofer");
}

export type EstadoUbicacion = { ok?: string; error?: string };

/** Ubicación de una bodega o sucursal: "lat, lng", la liga de Google Maps (larga o corta) o el nombre/dirección. */
export async function guardarUbicacion(_prev: EstadoUbicacion, fd: FormData): Promise<EstadoUbicacion> {
  await requerirInterno("operador");
  const id = t(fd, "almacen"), entrada = t(fd, "ubicacion");
  if (!UUID.test(id)) return { error: "Bodega no válida." };
  if (!entrada) return { error: "Pega la liga de Google Maps, las coordenadas o la dirección." };
  const r = await resolverUbicacion(entrada);
  if ("error" in r) return { error: `No pude leer esa ubicación (${r.error}). Prueba escribir la dirección completa o el nombre del lugar, o pega "latitud, longitud".` };
  if (!(r.lat > 14 && r.lat < 33 && r.lng > -118 && r.lng < -86)) return { error: "Esa ubicación queda fuera de México. Revisa la liga." };
  await sql`update almacenes set lat = ${r.lat}, lng = ${r.lng} where id = ${id}`;
  refrescar("/interno/rutas");
  return { ok: `Guardada (${r.como}).` };
}

export async function guardarParametroRuta(fd: FormData) {
  const yo = await requerirInterno("admin");
  const clave = t(fd, "clave"), valor = Number(t(fd, "valor"));
  if (!/^[a-z_]{3,40}$/.test(clave) || !(valor > 0)) return;
  await sql`update parametros_operacion set valor = ${valor}, supuesto = false, actualizado_por = ${yo.id}, actualizado_en = now() where clave = ${clave}`;
  refrescar("/interno/rutas");
}
