"use server";

import { revalidatePath } from "next/cache";
import { sql } from "@/lib/db";
import { requerirInterno } from "@/lib/equipo";
import { leerCsv } from "@/lib/csv";
import { normalizarRenglon, type ProductoImportado } from "@/lib/importar";
import { guardarArchivo, TIPOS_IMAGEN } from "@/lib/archivos";
import { recalcularPrecios } from "@/lib/precios";

export type ResultadoImportacion = {
  error?: string;
  vista?: { total: number; conPrecio: number; conCosto: number; conFoto: number; fotosFaltantes: string[]; porCategoria: Record<string, number>; porMarca: Record<string, number>; ejemplos: ProductoImportado[] };
  importados?: number;
  fotos?: number;
  logos?: number;
  conPrecios?: number;
};

const ORIGEN = /^[a-z0-9-]{2,30}$/;

async function leer(fd: FormData) {
  const f = fd.get("archivo");
  if (!f || typeof f === "string" || f.size === 0) return { error: "Elige el archivo CSV." } as const;
  if (f.size > 15 * 1024 * 1024) return { error: "El archivo pesa más de 15 MB." } as const;
  const renglones = leerCsv(await f.text()).map(normalizarRenglon).filter((p): p is ProductoImportado => p !== null);
  if (renglones.length === 0) return { error: "No encontré productos. ¿El CSV tiene encabezados (nombre, precio…)?" } as const;
  // SKU único: mismo SKU y mismo nombre = mismo producto (gana el último); nombre distinto = sufijo -2, -3…
  const porSku = new Map<string, ProductoImportado>();
  for (const p of renglones) {
    let sku = p.sku, n = 1;
    while (porSku.has(sku) && porSku.get(sku)!.nombre.toLowerCase() !== p.nombre.toLowerCase()) sku = `${p.sku}-${++n}`;
    porSku.set(sku, { ...p, sku });
  }
  // Fotos y logos que vienen junto con el CSV (por nombre de archivo).
  const imagenes = new Map<string, File>();
  for (const x of fd.getAll("imagenes")) if (typeof x !== "string" && x.size > 0) imagenes.set(x.name, x);
  return { productos: [...porSku.values()], imagenes } as const;
}

/** Paso 1: vista previa sin guardar nada. */
export async function revisarCatalogo(_prev: ResultadoImportacion, fd: FormData): Promise<ResultadoImportacion> {
  await requerirInterno("admin");
  const r = await leer(fd);
  if ("error" in r) return { error: r.error };
  const porCategoria: Record<string, number> = {}, porMarca: Record<string, number> = {};
  for (const p of r.productos) {
    porCategoria[p.categoria] = (porCategoria[p.categoria] ?? 0) + 1;
    if (p.marca) porMarca[p.marca] = (porMarca[p.marca] ?? 0) + 1;
  }
  const pedidas = new Set(r.productos.flatMap((p) => [p.imagen, p.marcaLogo]).filter((x): x is string => !!x));
  return {
    vista: {
      total: r.productos.length,
      conPrecio: r.productos.filter((p) => p.precio != null).length,
      conCosto: r.productos.filter((p) => p.costo != null).length,
      conFoto: r.productos.filter((p) => p.imagen && r.imagenes.has(p.imagen)).length,
      fotosFaltantes: [...pedidas].filter((n) => !r.imagenes.has(n)).slice(0, 20),
      porCategoria, porMarca,
      ejemplos: r.productos.slice(0, 8),
    },
  };
}

/** Paso 2: guarda productos, precios (lista Público), costo del proveedor y existencias en el almacén indicado. */
export async function importarCatalogo(_prev: ResultadoImportacion, fd: FormData): Promise<ResultadoImportacion> {
  await requerirInterno("admin");
  const origen = String(fd.get("origen") ?? "").trim().toLowerCase();
  const almacen = String(fd.get("almacen") ?? "").trim();
  if (!ORIGEN.test(origen)) return { error: "El origen debe ser corto, sin espacios (ej. puraqua-prueba)." };
  const r = await leer(fd);
  if ("error" in r) return { error: r.error };
  const ps = r.productos;

  // Fotos: solo para productos que aún no tienen (no se pisa una foto puesta a mano). Cada archivo se guarda una vez.
  const conFotoYa = new Set((await sql<{ sku: string }[]>`
    select sku from productos where sku = any(${ps.map((p) => p.sku)}::text[]) and imagen_url is not null`).map((x) => x.sku));
  const logosYa = new Set((await sql<{ nombre: string }[]>`select nombre from marcas where logo_url is not null`).map((x) => x.nombre));
  const guardadas = new Map<string, string>();
  const subir = async (nombre: string | null) => {
    if (!nombre || !r.imagenes.has(nombre)) return null;
    if (!guardadas.has(nombre)) {
      const id = await guardarArchivo(r.imagenes.get(nombre)!, TIPOS_IMAGEN);
      if (id) guardadas.set(nombre, `/fotos/${id}`);
    }
    return guardadas.get(nombre) ?? null;
  };
  const fotoDe = new Map<string, string>();
  for (const p of ps) if (p.imagen && !conFotoYa.has(p.sku)) { const u = await subir(p.imagen); if (u) fotoDe.set(p.sku, u); }
  const logoDe = new Map<string, string>();
  for (const p of ps) if (p.marca && p.marcaLogo && !logosYa.has(p.marca) && !logoDe.has(p.marca)) { const u = await subir(p.marcaLogo); if (u) logoDe.set(p.marca, u); }

  const idsImportados: string[] = [];
  await sql.begin(async (tx) => {
    const ids = new Map<string, string>();
    for (let i = 0; i < ps.length; i += 500) {
      const l = ps.slice(i, i + 500);
      const res = await tx<{ id: string; sku: string }[]>`
        insert into productos (sku, nombre, categoria_id, unidad, atributos, sat_clave_prod_serv, sat_clave_unidad, origen, marca, sistema, familia, familia_orden, descripcion)
        select sku, nombre, cat, unidad, atr::jsonb, sat, satu, ${origen}, marca, sis, case when fam is null then null else ${origen} || '|' || fam end, ord::int, des
        from unnest(${l.map((p) => p.sku)}::text[], ${l.map((p) => p.nombre)}::text[], ${l.map((p) => p.categoria)}::text[],
                    ${l.map((p) => p.unidad)}::text[], ${l.map((p) => JSON.stringify(p.atributos))}::text[],
                    ${l.map((p) => p.satClave)}::text[], ${l.map((p) => p.satUnidad)}::text[], ${l.map((p) => p.marca)}::text[],
                    ${l.map((p) => p.sistema)}::text[], ${l.map((p) => p.familia)}::text[], ${l.map((_, j) => String(i + j))}::text[], ${l.map((p) => p.descripcion ?? null)}::text[])
             as t(sku, nombre, cat, unidad, atr, sat, satu, marca, sis, fam, ord, des)
        on conflict (sku) do update set
          nombre = excluded.nombre, categoria_id = excluded.categoria_id, unidad = excluded.unidad,
          atributos = excluded.atributos, marca = excluded.marca, origen = excluded.origen,
          sat_clave_prod_serv = coalesce(excluded.sat_clave_prod_serv, productos.sat_clave_prod_serv),
          sat_clave_unidad = coalesce(excluded.sat_clave_unidad, productos.sat_clave_unidad),
          sistema = coalesce(excluded.sistema, productos.sistema),
          familia = coalesce(excluded.familia, productos.familia), familia_orden = coalesce(excluded.familia_orden, productos.familia_orden),
          descripcion = coalesce(excluded.descripcion, productos.descripcion),
          activo = true
        returning id, sku`;
      res.forEach((x) => ids.set(x.sku, x.id));
    }
    const id = (sku: string) => ids.get(sku)!;
    idsImportados.push(...ids.values());

    if (fotoDe.size) {
      await tx`
        update productos p set imagen_url = t.url
        from unnest(${[...fotoDe.keys()].map(id)}::uuid[], ${[...fotoDe.values()]}::text[]) as t(pid, url)
        where p.id = t.pid and p.imagen_url is null`;
    }
    for (const [marca, url] of logoDe) {
      await tx`insert into marcas (nombre, logo_url) values (${marca}, ${url})
               on conflict (nombre) do update set logo_url = coalesce(marcas.logo_url, excluded.logo_url), actualizado_en = now()`;
    }

    const conPrecio = ps.filter((p) => p.precio != null);
    if (conPrecio.length) {
      await tx`
        insert into precios (lista_id, producto_id, precio)
        select (select id from listas_precio where nombre = 'Público'), pid, pr
        from unnest(${conPrecio.map((p) => id(p.sku))}::uuid[], ${conPrecio.map((p) => p.precio!)}::numeric[]) as t(pid, pr)
        on conflict (lista_id, producto_id) do update set precio = excluded.precio, vigente_desde = now()`;
    }

    // Costos por proveedor (se crea el proveedor si no existe).
    const provIds = new Map<string, string>();
    for (const n of new Set(ps.map((p) => p.proveedor).filter((x): x is string => !!x))) {
      let [pv] = await tx<{ id: string }[]>`select id from proveedores where lower(nombre) = lower(${n}) limit 1`;
      if (!pv) [pv] = await tx<{ id: string }[]>`insert into proveedores (nombre) values (${n}) returning id`;
      provIds.set(n, pv.id);
    }
    // Costo y clave del proveedor; un renglón sin costo no borra el último costo conocido.
    const conProv = ps.filter((p) => p.proveedor && (p.costo != null || p.skuProveedor));
    if (conProv.length) {
      await tx`
        insert into productos_proveedor (producto_id, proveedor_id, costo, sku_proveedor, cmp, vigente_desde, codigo_descuento)
        select pid, prov, c, cl, m, v, cd from unnest(${conProv.map((p) => id(p.sku))}::uuid[], ${conProv.map((p) => provIds.get(p.proveedor!)!)}::uuid[],
                                            ${conProv.map((p) => p.costo)}::numeric[], ${conProv.map((p) => p.skuProveedor)}::text[],
                                            ${conProv.map((p) => p.cmp)}::numeric[], ${conProv.map((p) => p.vigencia)}::date[],
                                            ${conProv.map((p) => p.codigoDescuento)}::text[]) as t(pid, prov, c, cl, m, v, cd)
        on conflict (producto_id, proveedor_id) do update set
          costo = coalesce(excluded.costo, productos_proveedor.costo),
          sku_proveedor = coalesce(excluded.sku_proveedor, productos_proveedor.sku_proveedor),
          cmp = coalesce(excluded.cmp, productos_proveedor.cmp),
          vigente_desde = coalesce(excluded.vigente_desde, productos_proveedor.vigente_desde),
          codigo_descuento = coalesce(excluded.codigo_descuento, productos_proveedor.codigo_descuento),
          actualizado_en = now()`;
      // Si el producto aún no tiene proveedor principal, este queda como principal (para pedirle y reconfirmar).
      await tx`
        update productos_proveedor x set preferencia = 1
        from unnest(${conProv.map((p) => id(p.sku))}::uuid[], ${conProv.map((p) => provIds.get(p.proveedor!)!)}::uuid[]) as t(pid, prov)
        where x.producto_id = t.pid and x.proveedor_id = t.prov and x.preferencia is null
          and not exists (select 1 from productos_proveedor y where y.producto_id = t.pid and y.preferencia = 1)`;
    }

    // Existencias en un almacén de tipo proveedor: así no se anuncia "Disponible hoy" en Tuval.
    const conExistencia = ps.filter((p) => p.existencia != null);
    if (almacen && conExistencia.length) {
      let [a] = await tx<{ id: string }[]>`select id from almacenes where nombre = ${almacen}`;
      if (!a) [a] = await tx<{ id: string }[]>`insert into almacenes (nombre, tipo) values (${almacen}, 'proveedor') returning id`;
      await tx`
        insert into existencias (producto_id, almacen_id, cantidad)
        select pid, ${a.id}, greatest(0, c) from unnest(${conExistencia.map((p) => id(p.sku))}::uuid[], ${conExistencia.map((p) => p.existencia!)}::numeric[]) as t(pid, c)
        on conflict (producto_id, almacen_id) do update set cantidad = excluded.cantidad`;
    }
  });
  // Precios de venta con los márgenes de cada lista (Precios). Sin márgenes no se calcula nada.
  const conPrecios = await recalcularPrecios(sql, idsImportados);
  revalidatePath("/tienda");
  revalidatePath("/interno/catalogo");
  return { importados: ps.length, fotos: fotoDe.size, logos: logoDe.size, conPrecios };
}

/** Quita de la tienda todo lo que vino de un origen (p. ej. el catálogo de prueba). No borra: desactiva. */
export async function desactivarOrigen(fd: FormData) {
  await requerirInterno("admin");
  const origen = String(fd.get("origen") ?? "");
  if (!ORIGEN.test(origen)) return;
  await sql`update productos set activo = false where origen = ${origen}`;
  revalidatePath("/interno/catalogo");
  revalidatePath("/tienda");
}

/** Secciones que se ven en la página web: las marcadas quedan visibles, las demás se apagan. */
export async function guardarSeccionesWeb(fd: FormData) {
  await requerirInterno("admin");
  const todas = fd.getAll("seccion").map(String).filter((x) => x.length > 0 && x.length <= 80);
  const visibles = new Set(fd.getAll("visible").map(String));
  if (!todas.length) return;
  await sql`
    insert into secciones_web (sistema, visible, actualizado_en)
    select s, s = any(${[...visibles]}::text[]), now() from unnest(${todas}::text[]) s
    on conflict (sistema) do update set visible = excluded.visible, actualizado_en = now()
    where secciones_web.visible <> excluded.visible`;
  revalidatePath("/interno/catalogo");
  revalidatePath("/tienda");
}
