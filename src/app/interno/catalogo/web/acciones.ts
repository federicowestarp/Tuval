"use server";

import { revalidatePath } from "next/cache";
import { sql } from "@/lib/db";
import { requerirInterno } from "@/lib/equipo";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Enciende o apaga una sección completa en tuval.mx (sus artículos conservan su marca individual). */
export async function cambiarSeccionWeb(fd: FormData) {
  await requerirInterno("admin");
  const sistema = String(fd.get("sistema") ?? "").trim();
  if (!sistema || sistema.length > 80) return;
  const visible = fd.get("visible") === "1";
  await sql`
    insert into secciones_web (sistema, visible, actualizado_en) values (${sistema}, ${visible}, now())
    on conflict (sistema) do update set visible = excluded.visible, actualizado_en = now()`;
  revalidatePath("/interno/catalogo/web");
  revalidatePath("/interno/catalogo");
  revalidatePath("/tienda");
}

export type ResultadoArticulos = { ok?: string; error?: string };

/** Guarda qué artículos de la lista mostrada se publican: los marcados quedan publicados, los demás no. */
export async function guardarArticulosWeb(_prev: ResultadoArticulos, fd: FormData): Promise<ResultadoArticulos> {
  await requerirInterno("admin");
  const ids = fd.getAll("id").map(String).filter((x) => UUID.test(x)).slice(0, 5000);
  const publicados = fd.getAll("publicado").map(String).filter((x) => UUID.test(x));
  if (!ids.length) return { error: "No hay artículos que guardar." };
  const cambiados = await sql`
    update productos set en_web = (id = any(${publicados}::uuid[]))
    where id = any(${ids}::uuid[]) and en_web <> (id = any(${publicados}::uuid[]))`;
  revalidatePath("/interno/catalogo/web");
  revalidatePath("/interno/catalogo");
  revalidatePath("/tienda");
  return { ok: cambiados.count ? `Guardado: ${cambiados.count} artículo(s) cambiaron.` : "Sin cambios." };
}
