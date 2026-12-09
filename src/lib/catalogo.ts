import { sql } from "@/lib/db";
import type { Categoria } from "@/lib/categorias";

export type Producto = {
  id: string;
  sku: string;
  nombre: string;
  categoria_id: Categoria;
  atributos: Record<string, string>;
  unidad: string;
  precio: number | null; // sin IVA; null = por confirmar
  imagen_url: string | null;
};

const escaparLike = (t: string) => t.replace(/[\\%_]/g, (c) => `\\${c}`);

export const POR_PAGINA = 48;

/**
 * Búsqueda por nombre, SKU o atributo, sin importar acentos ni mayúsculas, por páginas.
 * Primero lo que tiene precio y foto (lo que se puede comprar ya), luego por nombre. Devuelve también el total.
 */
export async function buscarProductos(q: string, categoria?: Categoria, pagina = 1): Promise<{ productos: Producto[]; total: number }> {
  const terminos = q.trim().split(/\s+/).filter(Boolean).slice(0, 8);
  const filtroTexto = terminos.reduce(
    (acc, t) =>
      sql`${acc} and unaccent(lower(p.nombre || ' ' || p.sku || ' ' || p.atributos::text)) like unaccent(lower(${"%" + escaparLike(t) + "%"}))`,
    sql`true`,
  );
  const desde = (Math.max(1, Math.floor(pagina)) - 1) * POR_PAGINA;
  const filas = await sql<(Producto & { total: number })[]>`
    select p.id, p.sku, p.nombre, p.categoria_id, p.atributos, p.unidad, p.imagen_url, pr.precio, count(*) over ()::int total
    from productos p
    left join precios pr on pr.producto_id = p.id
      and pr.lista_id = (select id from listas_precio where nombre = 'Público')
    where p.activo
      and ${categoria ? sql`p.categoria_id = ${categoria}` : sql`true`}
      and ${filtroTexto}
    order by (pr.precio is null), (p.imagen_url is null), p.nombre, p.id
    limit ${POR_PAGINA} offset ${desde}`;
  return { productos: filas, total: filas[0]?.total ?? 0 };
}

export async function productosPorId(ids: string[]): Promise<Producto[]> {
  if (ids.length === 0) return [];
  return sql<Producto[]>`
    select p.id, p.sku, p.nombre, p.categoria_id, p.atributos, p.unidad, p.imagen_url, pr.precio
    from productos p
    left join precios pr on pr.producto_id = p.id
      and pr.lista_id = (select id from listas_precio where nombre = 'Público')
    where p.activo and p.id = any(${ids}::uuid[])`;
}

/**
 * Sugerencias para una línea escrita por el cliente ("10 codos 90 1/2").
 * Ordena por cuántas palabras coinciden; exige al menos la mitad.
 */
export async function sugerirProductos(texto: string, limite = 3): Promise<Producto[]> {
  const terminos = texto
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.replace(/^(de|del|la|el|los|las|para|con|y|pza|pzas|piezas?|tramos?)$/, ""))
    .filter((t) => t.length > 0)
    .slice(0, 8);
  if (terminos.length === 0) return [];
  const minimo = Math.max(1, Math.ceil(terminos.length / 2));
  // Además de la mitad de las palabras, debe coincidir al menos una palabra del nombre de la pieza (no solo la medida):
  // "codo 2\"" no debe sugerir una bomba "con uniones 2\"".
  const singular = (t: string) => (/[aeiou][rnldj]es$/.test(t) ? t.slice(0, -2) : t.length > 3 && t.endsWith("s") ? t.slice(0, -1) : t);
  const nombres = terminos.filter((t) => !/\d/.test(t)).map(singular);
  const deNombre = nombres.reduce(
    (acc, t) => sql`${acc} + (unaccent(lower(p.nombre || ' ' || p.atributos::text)) like unaccent(lower(${"%" + escaparLike(t) + "%"})))::int`,
    sql`0`,
  );
  const puntaje = terminos.reduce(
    (acc, t) =>
      sql`${acc} + (unaccent(lower(p.nombre || ' ' || p.sku || ' ' || p.atributos::text)) like unaccent(lower(${"%" + escaparLike(t) + "%"})))::int`,
    sql`0`,
  );
  return sql<Producto[]>`
    select * from (
      select p.id, p.sku, p.nombre, p.categoria_id, p.atributos, p.unidad, p.imagen_url, pr.precio, ${puntaje} as puntaje, ${deNombre} as de_nombre
      from productos p
      left join precios pr on pr.producto_id = p.id
        and pr.lista_id = (select id from listas_precio where nombre = 'Público')
      where p.activo
    ) x
    where puntaje >= ${minimo} and (${nombres.length} = 0 or de_nombre >= 1)
    order by de_nombre desc, puntaje desc, nombre
    limit ${limite}`;
}

export const IVA = 0.16;

export { formatoMoneda } from "@/lib/catalogo-formato";

export async function productoPorSku(sku: string): Promise<(Producto & { marca: string | null; marca_logo: string | null; sistema: string | null; existencia_prov: number }) | null> {
  if (!/^[A-Za-z0-9-]{1,60}$/.test(sku)) return null;
  const [p] = await sql<(Producto & { marca: string | null; marca_logo: string | null; sistema: string | null; existencia_prov: number })[]>`
    select p.id, p.sku, p.nombre, p.categoria_id, p.atributos, p.unidad, p.marca, p.sistema, p.imagen_url, pr.precio,
           (select m.logo_url from marcas m where lower(m.nombre) = lower(p.marca)) marca_logo,
           coalesce((select sum(cantidad) from existencias e where e.producto_id = p.id), 0) existencia_prov
    from productos p
    left join precios pr on pr.producto_id = p.id and pr.lista_id = (select id from listas_precio where nombre = 'Público')
    where p.activo and upper(p.sku) = upper(${sku})`;
  return p ?? null;
}

/** Misma categoría, primero los del mismo sistema de instalación (p. ej. conexiones PPR para un tubo PPR). */
export async function relacionados(categoria: string, excluir: string, n = 4, sistema: string | null = null): Promise<Producto[]> {
  return sql<Producto[]>`
    select p.id, p.sku, p.nombre, p.categoria_id, p.atributos, p.unidad, p.imagen_url, pr.precio
    from productos p
    left join precios pr on pr.producto_id = p.id and pr.lista_id = (select id from listas_precio where nombre = 'Público')
    where p.activo and p.categoria_id = ${categoria} and p.id <> ${excluir}
    order by (p.sistema is not distinct from ${sistema} and ${sistema}::text is not null) desc, (pr.precio is null), random() limit ${n}`;
}

export async function skusPublicos(limite = 5000): Promise<{ sku: string }[]> {
  return sql<{ sku: string }[]>`select sku from productos where activo order by sku limit ${limite}`;
}

/** Herramienta del mismo sistema de instalación (PPR, gas…) que los productos dados y que no se lleva ya. */
export async function herramientaPara(ids: string[], n = 4): Promise<(Producto & { sistema: string })[]> {
  if (ids.length === 0) return [];
  return sql<(Producto & { sistema: string })[]>`
    select p.id, p.sku, p.nombre, p.categoria_id, p.atributos, p.unidad, p.imagen_url, pr.precio, p.sistema
    from productos p
    left join precios pr on pr.producto_id = p.id and pr.lista_id = (select id from listas_precio where nombre = 'Público')
    where p.activo and p.categoria_id = 'herramienta' and p.id <> all(${ids}::uuid[])
      and p.sistema in (select sistema from productos where id = any(${ids}::uuid[]) and categoria_id <> 'herramienta' and sistema is not null)
    order by p.sistema, (pr.precio is null), p.nombre limit ${n}`;
}
