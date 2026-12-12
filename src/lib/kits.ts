import { sql } from "@/lib/db";
import { EN_WEB } from "@/lib/catalogo";
import { describir } from "@/lib/variantes";
import type { GrupoKit, Kit, MedidaKit, RenglonKit } from "@/lib/kits-tipos";
export * from "@/lib/kits-tipos";

export async function kitsPublicados(): Promise<Kit[]> {
  return sql<Kit[]>`select id, nombre, descripcion, icono, orden, publicado from kits_instalacion where publicado order by orden, nombre`;
}

export async function todosLosKits(): Promise<Kit[]> {
  return sql<Kit[]>`select id, nombre, descripcion, icono, orden, publicado from kits_instalacion order by orden, nombre`;
}

/** Los renglones del kit, cada uno con las medidas publicadas de su artículo y precio de lista Público. */
export async function renglonesDeKit(kitId: string, soloPublicos = true): Promise<RenglonKit[]> {
  const filas = await sql<{ id: string; grupo: GrupoKit; sku: string | null; descripcion: string; cantidad: number }[]>`
    select id, grupo, sku, descripcion, cantidad::float cantidad from kit_renglones where kit_id = ${kitId}
    order by array_position(array['principal','conexiones','olvida','herramienta'], grupo), orden, id`;
  const skus = [...new Set(filas.map((f) => f.sku).filter((s): s is string => !!s))];
  const productos = skus.length ? await sql<(MedidaKit & { base: string; categoria_id: string; atributos: Record<string, string>; imagen_url: string | null })[]>`
    with base as (select sku, coalesce(familia, id::text) clave from productos where sku = any(${skus}::text[]) and activo)
    select base.sku base, p.id, p.sku, p.nombre, p.unidad, p.categoria_id, p.atributos, p.imagen_url, p.tasa_iva::float tasa_iva, pr.precio::float precio
    from base join productos p on coalesce(p.familia, p.id::text) = base.clave
    left join precios pr on pr.producto_id = p.id and pr.lista_id = (select id from listas_precio where nombre = 'Público')
    where p.activo and ${soloPublicos ? EN_WEB : sql`true`}
    order by p.familia_orden nulls last, p.sku` : [];

  return filas.map((f) => {
    const medidas = f.sku ? productos.filter((p) => p.base === f.sku) : [];
    const elegida = medidas.findIndex((m) => m.sku === f.sku);
    if (!f.sku || elegida < 0) {
      // No está en la tienda (o lo despublicaron): se pide como especial con la descripción, o el SKU si no hay.
      return { id: f.id, grupo: f.grupo, titulo: f.descripcion || f.sku || "", cantidad: f.cantidad, medidas: [], elegida: 0 };
    }
    const { etiquetas, titulo } = describir(medidas);
    return {
      id: f.id, grupo: f.grupo, cantidad: f.cantidad, elegida,
      titulo: f.descripcion || (medidas.length > 1 ? titulo : medidas[0].nombre),
      medidas: medidas.map((m, i) => ({ id: m.id, sku: m.sku, nombre: m.nombre, unidad: m.unidad, precio: m.precio, tasa_iva: m.tasa_iva, etiqueta: etiquetas[i] })),
    };
  });
}
