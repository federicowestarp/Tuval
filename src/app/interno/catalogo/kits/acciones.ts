"use server";

import { revalidatePath } from "next/cache";
import { sql } from "@/lib/db";
import { requerirInterno } from "@/lib/equipo";
import { GRUPOS_KIT, ICONOS_KIT } from "@/lib/kits-tipos";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG = /^[a-z0-9-]{2,40}$/;
const texto = (fd: FormData, k: string, max: number) => String(fd.get(k) ?? "").trim().slice(0, max);
const grupoValido = (g: string) => GRUPOS_KIT.some((x) => x.id === g);

function refrescar() {
  revalidatePath("/interno/catalogo/kits");
  revalidatePath("/instalar");
}

/** Crea un kit nuevo (queda en borrador). */
export async function crearKit(fd: FormData) {
  await requerirInterno("admin");
  const nombre = texto(fd, "nombre", 80);
  const id = texto(fd, "id", 40).toLowerCase() || nombre.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
  if (!nombre || !SLUG.test(id)) return;
  await sql`insert into kits_instalacion (id, nombre, orden) values (${id}, ${nombre}, (select coalesce(max(orden), 0) + 1 from kits_instalacion)) on conflict (id) do nothing`;
  refrescar();
}

/** Nombre, descripción, ícono, orden y si se publica. */
export async function guardarKit(fd: FormData) {
  await requerirInterno("admin");
  const id = texto(fd, "id", 40);
  const nombre = texto(fd, "nombre", 80);
  const icono = texto(fd, "icono", 20);
  if (!SLUG.test(id) || !nombre) return;
  await sql`
    update kits_instalacion set nombre = ${nombre}, descripcion = ${texto(fd, "descripcion", 300)},
      icono = ${(ICONOS_KIT as readonly string[]).includes(icono) ? icono : "linea"},
      orden = ${Math.max(0, Math.min(999, Math.round(Number(fd.get("orden")) || 0)))},
      publicado = ${fd.get("publicado") === "on"}, actualizado_en = now()
    where id = ${id}`;
  refrescar();
}

export async function borrarKit(fd: FormData) {
  await requerirInterno("admin");
  const id = texto(fd, "id", 40);
  if (!SLUG.test(id)) return;
  await sql`delete from kits_instalacion where id = ${id}`;
  refrescar();
}

/** Agrega un renglón: por SKU (producto de la tienda) o solo descripción (lo conseguimos). */
export async function agregarRenglon(fd: FormData) {
  await requerirInterno("admin");
  const kit = texto(fd, "kit", 40);
  const sku = texto(fd, "sku", 60).toUpperCase() || null;
  const descripcion = texto(fd, "descripcion", 120);
  const grupo = texto(fd, "grupo", 20);
  const cantidad = Math.max(1, Math.min(9999, Number(fd.get("cantidad")) || 1));
  if (!SLUG.test(kit) || !grupoValido(grupo) || (!sku && !descripcion)) return;
  await sql`
    insert into kit_renglones (kit_id, grupo, orden, sku, descripcion, cantidad)
    values (${kit}, ${grupo}, (select coalesce(max(orden), 0) + 1 from kit_renglones where kit_id = ${kit} and grupo = ${grupo}), ${sku}, ${descripcion}, ${cantidad})`;
  await sql`update kits_instalacion set actualizado_en = now() where id = ${kit}`;
  refrescar();
}

export async function guardarRenglon(fd: FormData) {
  await requerirInterno("admin");
  const id = texto(fd, "id", 40);
  const grupo = texto(fd, "grupo", 20);
  const sku = texto(fd, "sku", 60).toUpperCase() || null;
  const descripcion = texto(fd, "descripcion", 120);
  if (!UUID.test(id) || !grupoValido(grupo) || (!sku && !descripcion)) return;
  await sql`
    update kit_renglones set grupo = ${grupo}, sku = ${sku}, descripcion = ${descripcion},
      cantidad = ${Math.max(1, Math.min(9999, Number(fd.get("cantidad")) || 1))},
      orden = ${Math.max(0, Math.min(999, Math.round(Number(fd.get("orden")) || 0)))}
    where id = ${id}`;
  refrescar();
}

export async function borrarRenglon(fd: FormData) {
  await requerirInterno("admin");
  const id = texto(fd, "id", 40);
  if (!UUID.test(id)) return;
  await sql`delete from kit_renglones where id = ${id}`;
  refrescar();
}
