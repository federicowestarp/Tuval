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
  /** 0.16 normal; 0 para productos tasa 0 % (riego agrícola marcado «IVA 0%» por Emmsa). */
  tasa_iva?: number;
  imagen_url: string | null;
  /** Primer renglón de la descripción del proveedor ("Negro, secado rápido, viscosidad media"). */
  resumen?: string | null;
};

const escaparLike = (t: string) => t.replace(/[\\%_]/g, (c) => `\\${c}`);

export const POR_PAGINA = 48;

/** El producto se lista en la página web: el artículo está publicado y su sección no está apagada (Catálogo → Página web). */
export const EN_WEB = sql`p.en_web and not exists (select 1 from secciones_web sw where sw.sistema = p.sistema and not sw.visible)`;

/**
 * Texto en el que se busca: nombre, SKU, atributos, sistema y marca, sin acentos, y con la cédula escrita
 * de todas las formas que usa la gente ("cédula 40" = "c40" = "cd40" = "ced40" = "sch40").
 */
const PAJAR = sql`regexp_replace(unaccent(lower(p.nombre || ' ' || p.sku || ' ' || p.atributos::text || ' ' || coalesce(p.sistema, '') || ' ' || coalesce(p.marca, '') || ' ' || coalesce(p.descripcion, ''))),
  '\\m(cedula|ced|cd|c|sch)[ .-]?(40|80|120)', ' c\\2 ced\\2 cd\\2 cedula\\2 sch\\2 cedula cd \\2 ', 'g')`;

const NOMBRE = sql`regexp_replace(unaccent(lower(p.nombre || ' ' || coalesce(p.sistema, ''))),
  '\\m(cedula|ced|cd|c|sch)[ .-]?(40|80|120)', ' c\\2 ced\\2 cd\\2 cedula\\2 sch\\2 cedula cd \\2 ', 'g')`;

/** Una palabra de la búsqueda llevada a lo que hay en el pajar: sin plural y con sinónimos de obra. */
export function normalizarTermino(t: string): string {
  let x = t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (/^tub(o|os|eria|erias)$/.test(x)) return "tub";
  if (/^(sch|ced|cedula|cd|c)[.-]?(40|80|120)$/.test(x)) return "c" + x.match(/(40|80|120)$/)![1];
  if (x.length > 4 && /[^aeiou]es$/.test(x) && !/(ces)$/.test(x)) x = x.slice(0, -2);
  else if (x.length > 3 && x.endsWith("s")) x = x.slice(0, -1);
  return x;
}

/** Un artículo en la tienda: una o varias medidas de la misma familia. `productos` en el orden de la lista del proveedor. */
export type GrupoProductos = { clave: string; productos: Producto[] };

/**
 * Búsqueda por nombre, SKU o atributo, sin importar acentos ni mayúsculas, por páginas de artículos.
 * Las medidas de una misma familia salen juntas en un artículo (una tarjeta con selector de medida).
 * Primero lo que tiene precio y foto (lo que se puede comprar ya), luego por nombre. Devuelve también el total de artículos.
 */
export async function buscarProductos(q: string, categoria?: Categoria, pagina = 1, material?: string): Promise<{ grupos: GrupoProductos[]; total: number }> {
  const terminos = q.trim().split(/\s+/).filter(Boolean).slice(0, 8).map(normalizarTermino).filter(Boolean);
  const filtroTexto = terminos.reduce((acc, t) => sql`${acc} and ${PAJAR} like ${"%" + escaparLike(t) + "%"}`, sql`true`);
  // Relevancia: cuántas palabras aparecen en el nombre o la sección (no solo en atributos). "tubo c40" pone la tubería antes que el cemento.
  const relevancia = terminos.reduce((acc, t) => sql`${acc} + (${NOMBRE} like ${"%" + escaparLike(t) + "%"})::int`, sql`0`);
  const desde = (Math.max(1, Math.floor(pagina)) - 1) * POR_PAGINA;
  const filas = await sql<(Producto & { clave: string; total: number })[]>`
    with m as (
      select p.id, p.sku, p.nombre, p.categoria_id, p.atributos, p.unidad, p.imagen_url, p.tasa_iva::float tasa_iva, pr.precio,
             nullif(split_part(p.descripcion, E'\n', 1), '') resumen,
             coalesce(p.familia, p.id::text) clave, p.familia_orden, ${relevancia} rel
      from productos p
      left join precios pr on pr.producto_id = p.id
        and pr.lista_id = (select id from listas_precio where nombre = 'Público')
      where p.activo and ${EN_WEB}
        and ${categoria ? sql`p.categoria_id = ${categoria}` : sql`true`}
        and ${material ? sql`${material} = any(p.materiales)` : sql`true`}
        and ${filtroTexto}
    ), g as (
      select clave, bool_and(precio is null) sin_precio, max(rel) rel, bool_and(imagen_url is null) sin_foto, min(nombre) nombre, count(*) over ()::int total
      from m group by clave
      order by 2, 3 desc, 4, 5, 1
      limit ${POR_PAGINA} offset ${desde}
    )
    select m.id, m.sku, m.nombre, m.categoria_id, m.atributos, m.unidad, m.imagen_url, m.tasa_iva, m.precio, m.resumen, m.clave, g.total
    from m join g using (clave)
    order by g.sin_precio, g.rel desc, g.sin_foto, g.nombre, g.clave, m.familia_orden nulls last, m.sku`;
  const grupos: GrupoProductos[] = [];
  for (const f of filas) {
    const { clave, total: _t, ...prod } = f;
    void _t;
    const ultimo = grupos.at(-1);
    if (ultimo?.clave === clave) ultimo.productos.push(prod);
    else grupos.push({ clave, productos: [prod] });
  }
  return { grupos, total: filas[0]?.total ?? 0 };
}

/** Orden en que se muestran los materiales (los de uso general al final). */
export const ORDEN_MATERIALES = ["PVC", "CPVC", "PPR", "Cobre", "Acero y galvanizado", "Polietileno y multicapa", "ABS", "Seguridad", "Jardinería", "Uso general"];

/** Materiales de una categoría con cuántos artículos tiene cada uno (para los filtros de la tienda). */
export async function materialesDe(categoria: Categoria): Promise<{ material: string; articulos: number }[]> {
  const r = await sql<{ material: string; articulos: number }[]>`
    select m material, count(distinct coalesce(p.familia, p.id::text))::int articulos
    from productos p, unnest(p.materiales) m
    where p.activo and p.categoria_id = ${categoria} and ${EN_WEB}
    group by 1`;
  const i = (m: string) => { const k = ORDEN_MATERIALES.indexOf(m); return k < 0 ? 99 : k; };
  return r.sort((a, b) => i(a.material) - i(b.material));
}

export async function productosPorId(ids: string[]): Promise<Producto[]> {
  if (ids.length === 0) return [];
  return sql<Producto[]>`
    select p.id, p.sku, p.nombre, p.categoria_id, p.atributos, p.unidad, p.imagen_url, p.tasa_iva::float tasa_iva, pr.precio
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
      select p.id, p.sku, p.nombre, p.categoria_id, p.atributos, p.unidad, p.imagen_url, p.tasa_iva::float tasa_iva, pr.precio, ${puntaje} as puntaje, ${deNombre} as de_nombre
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
/** Tasa de IVA del producto (16 % si no la trae). */
export const tasaDe = (p: { tasa_iva?: number | null }) => p.tasa_iva ?? IVA;

export { formatoMoneda } from "@/lib/catalogo-formato";

type Ficha = Producto & { marca: string | null; marca_logo: string | null; sistema: string | null; existencia_prov: number; familia: string | null; materiales: string[]; descripcion: string | null };

export async function productoPorSku(sku: string): Promise<Ficha | null> {
  if (!/^[A-Za-z0-9-]{1,60}$/.test(sku)) return null;
  const [p] = await sql<Ficha[]>`
    select p.id, p.sku, p.nombre, p.categoria_id, p.atributos, p.unidad, p.marca, p.sistema, p.imagen_url, p.tasa_iva::float tasa_iva, pr.precio, p.familia, p.materiales, p.descripcion,
           (select m.logo_url from marcas m where lower(m.nombre) = lower(p.marca)) marca_logo,
           coalesce((select sum(cantidad) from existencias e where e.producto_id = p.id), 0) existencia_prov
    from productos p
    left join precios pr on pr.producto_id = p.id and pr.lista_id = (select id from listas_precio where nombre = 'Público')
    where p.activo and upper(p.sku) = upper(${sku})`;
  return p ?? null;
}

/**
 * Artículos completos (todas sus medidas) para unas claves de familia, en el orden dado.
 * La clave es `productos.familia`, o el id del producto si no tiene familia.
 */
export async function gruposDe(claves: string[]): Promise<GrupoProductos[]> {
  if (claves.length === 0) return [];
  const filas = await sql<(Producto & { clave: string })[]>`
    select p.id, p.sku, p.nombre, p.categoria_id, p.atributos, p.unidad, p.imagen_url, p.tasa_iva::float tasa_iva, pr.precio,
           nullif(split_part(p.descripcion, E'\n', 1), '') resumen, coalesce(p.familia, p.id::text) clave
    from productos p
    left join precios pr on pr.producto_id = p.id and pr.lista_id = (select id from listas_precio where nombre = 'Público')
    where p.activo and coalesce(p.familia, p.id::text) = any(${claves}::text[])
    order by p.familia_orden nulls last, p.sku`;
  return claves.flatMap((clave) => {
    const productos = filas.filter((f) => f.clave === clave).map(({ clave: _c, ...p }) => { void _c; return p; });
    return productos.length ? [{ clave, productos }] : [];
  });
}

/** Las medidas del mismo artículo que este producto (él incluido), en el orden de la lista del proveedor. */
export async function medidasDe(p: { id: string; familia: string | null }): Promise<Producto[]> {
  return (await gruposDe([p.familia ?? p.id]))[0]?.productos ?? [];
}

/** Otros artículos de la misma categoría, primero los del mismo sistema de instalación (p. ej. conexiones PPR para un tubo PPR). */
export async function relacionados(categoria: string, excluir: { id: string; familia: string | null }, n = 4, sistema: string | null = null): Promise<GrupoProductos[]> {
  const claves = await sql<{ clave: string }[]>`
    select clave from (
      select coalesce(p.familia, p.id::text) clave,
             bool_or(p.sistema is not distinct from ${sistema} and ${sistema}::text is not null) mismo, bool_and(pr.precio is null) sin_precio
      from productos p
      left join precios pr on pr.producto_id = p.id and pr.lista_id = (select id from listas_precio where nombre = 'Público')
      where p.activo and ${EN_WEB} and p.categoria_id = ${categoria} and coalesce(p.familia, p.id::text) <> ${excluir.familia ?? excluir.id}
      group by 1
    ) x order by mismo desc, sin_precio, random() limit ${n}`;
  return gruposDe(claves.map((c) => c.clave));
}

export async function skusPublicos(limite = 5000): Promise<{ sku: string }[]> {
  return sql<{ sku: string }[]>`select p.sku from productos p where p.activo and ${EN_WEB} order by p.sku limit ${limite}`;
}

/**
 * Herramienta y consumibles del mismo material (PVC, CPVC, cobre…) o del mismo sistema de instalación que los productos dados,
 * que no se llevan ya, por artículo. `sistema` es el material (o sistema) que los une, para decir "Herramienta para PVC".
 */
export async function herramientaPara(ids: string[], n = 4): Promise<(GrupoProductos & { sistema: string })[]> {
  if (ids.length === 0) return [];
  const claves = await sql<{ clave: string; sistema: string }[]>`
    with base as (
      select materiales, sistema from productos where id = any(${ids}::uuid[]) and categoria_id <> 'herramienta'
    ), mats as (select distinct unnest(materiales) m from base)
    select coalesce(p.familia, p.id::text) clave,
           coalesce(min(m.m), min(p.sistema)) sistema
    from productos p
    left join mats m on m.m = any(p.materiales)
    left join precios pr on pr.producto_id = p.id and pr.lista_id = (select id from listas_precio where nombre = 'Público')
    where p.activo and p.categoria_id = 'herramienta' and ${EN_WEB}
      and (p.materiales && (select coalesce(array_agg(m), '{}') from mats)
           or p.sistema in (select sistema from base where sistema is not null))
    group by 1
    having not bool_or(p.id = any(${ids}::uuid[]))
    order by bool_and(pr.precio is null), bool_and(p.imagen_url is null), random() limit ${n}`;
  const grupos = await gruposDe(claves.map((c) => c.clave));
  return grupos.map((g) => ({ ...g, sistema: claves.find((c) => c.clave === g.clave)!.sistema }));
}
