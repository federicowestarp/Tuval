import { Esqueleto } from "@/components/interno/Esqueleto";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { sql } from "@/lib/db";
import { requerirInterno } from "@/lib/equipo";
import { CATEGORIAS } from "@/lib/categorias";
import { NavegacionInterna } from "../../Navegacion";
import { cambiarSeccionWeb } from "./acciones";
import { TablaArticulos, type Articulo } from "./TablaArticulos";

const SIN = "(sin sección)";

export default function PaginaWeb(props: PageProps<"/interno/catalogo/web">) {
  return (
    <div className="flex flex-1 flex-col bg-niebla">
      <NavegacionInterna actual="catalogo" />
      <main className="mx-auto w-full max-w-5xl flex-1 space-y-4 px-4 py-6">
        <div>
          <Link href="/interno/catalogo" className="text-[14px] text-azul">‹ Catálogo</Link>
          <h1 className="font-display text-2xl font-semibold">Qué se publica en tuval.mx</h1>
          <p className="mt-1 text-[14px] text-secundario">
            Un artículo se ve en la página si su sección está encendida <strong>y</strong> el artículo está marcado. Cada medida es un artículo: puedes publicar el tubo de ½&quot; y no el de 6&quot;.
            Lo que no publiques sigue en el sistema (mostrador, cotizaciones, pedir con lista).
          </p>
        </div>
        <Suspense fallback={<Esqueleto />}>
          <Contenido searchParams={props.searchParams} />
        </Suspense>
      </main>
    </div>
  );
}

const ARTICULO = sql`p.id, p.sku, p.nombre, nullif(p.atributos->>'medida', '') medida, round(pr.precio * (1 + p.tasa_iva), 2)::float precio,
  (p.imagen_url is not null) foto, p.en_web, p.sistema seccion`;
const PUBLICO = sql`left join precios pr on pr.producto_id = p.id and pr.lista_id = (select id from listas_precio where nombre = 'Público')`;

async function Contenido({ searchParams }: { searchParams: PageProps<"/interno/catalogo/web">["searchParams"] }) {
  await connection();
  await requerirInterno("admin");
  const sp = await searchParams;
  const abierta = typeof sp.s === "string" ? sp.s : null;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 80) : "";
  const secciones = await sql<{ sistema: string; categoria: string; n: number; publicados: number; visible: boolean }[]>`
    select coalesce(p.sistema, ${SIN}) sistema, mode() within group (order by p.categoria_id) categoria, count(*)::int n,
           count(*) filter (where p.en_web)::int publicados, coalesce(bool_and(sw.visible), true) visible
    from productos p left join secciones_web sw on sw.sistema = p.sistema
    where p.activo group by 1 order by 2, 1`;
  const enWeb = secciones.reduce((t, x) => t + (x.visible || x.sistema === SIN ? x.publicados : 0), 0);
  const total = secciones.reduce((t, x) => t + x.n, 0);
  const palabras = q.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 6);
  const [deSeccion, deBusqueda] = await Promise.all([
    abierta ? sql<Articulo[]>`
      select ${ARTICULO} from productos p ${PUBLICO}
      where p.activo and ${abierta === SIN ? sql`p.sistema is null` : sql`p.sistema = ${abierta}`}
      order by p.familia nulls last, p.familia_orden nulls last, p.nombre` : Promise.resolve([] as Articulo[]),
    palabras.length ? sql<Articulo[]>`
      select ${ARTICULO} from productos p ${PUBLICO}
      where p.activo ${palabras.map((w) => sql`and unaccent(lower(p.nombre || ' ' || p.sku || ' ' || coalesce(p.sistema, ''))) like unaccent(${"%" + w + "%"})`).reduce((a, b) => sql`${a} ${b}`, sql``)}
      order by p.sistema nulls last, p.familia nulls last, p.familia_orden nulls last limit 500` : Promise.resolve([] as Articulo[]),
  ]);
  const nombreCat = (id: string) => CATEGORIAS.find((c) => c.id === id)?.nombre ?? "Por clasificar";
  const liga = (s: string | null) => `/interno/catalogo/web${s ? `?s=${encodeURIComponent(s)}#sec-${encodeURIComponent(s)}` : ""}`;

  return (
    <>
      <section className="rounded-[20px] bg-white p-5">
        <p className="text-[15px]"><strong>{enWeb.toLocaleString("es-MX")}</strong> de {total.toLocaleString("es-MX")} artículos se ven hoy en la página.</p>
        <form className="mt-3 flex gap-2">
          <input name="q" defaultValue={q} placeholder="Buscar artículos en todo el catálogo (ej. tubo c40 1/2)…" className="h-10 min-w-0 flex-1 rounded-full border border-linea px-4" />
          <button className="h-10 rounded-full bg-azul px-4 font-semibold text-white">Buscar</button>
        </form>
        {q && (
          <div className="mt-4">
            <p className="mb-2 text-[13px] text-secundario">{deBusqueda.length === 500 ? "Primeros 500 resultados" : `${deBusqueda.length} resultados`} para «{q}» · <Link href="/interno/catalogo/web" className="text-azul">quitar búsqueda</Link></p>
            {deBusqueda.length > 0 && <TablaArticulos key={`q-${q}`} articulos={deBusqueda} mostrarSeccion />}
          </div>
        )}
      </section>

      {[...new Set(secciones.map((x) => x.categoria))].map((cat) => {
        const deCat = secciones.filter((x) => x.categoria === cat);
        const pub = deCat.reduce((t, x) => t + (x.visible || x.sistema === SIN ? x.publicados : 0), 0);
        const n = deCat.reduce((t, x) => t + x.n, 0);
        const apagadas = deCat.filter((x) => !x.visible && x.sistema !== SIN).length;
        return (
        <details key={cat} open={deCat.some((x) => x.sistema === abierta)} className="group rounded-[20px] bg-white p-3 sm:px-5">
          <summary className="flex cursor-pointer list-none items-center gap-2 px-2 py-1 [&::-webkit-details-marker]:hidden">
            <span className="inline-block w-4 text-azul transition group-open:rotate-90" aria-hidden="true">›</span>
            <span className="flex-1 text-[16px] font-semibold">{nombreCat(cat)}</span>
            <span className="text-[12px] tabular-nums text-secundario">{deCat.length} secciones · {pub.toLocaleString("es-MX")} de {n.toLocaleString("es-MX")} en la web{apagadas ? ` · ${apagadas} apagadas` : ""}</span>
          </summary>
          <ul className="mt-2 divide-y divide-linea border-t border-linea">
            {deCat.map((x) => {
              const abiertaAqui = abierta === x.sistema;
              const apagada = !x.visible && x.sistema !== SIN;
              return (
                <li key={x.sistema} id={`sec-${x.sistema}`} className="scroll-mt-20 py-2">
                  <div className="flex items-center gap-2 px-2">
                    <Link href={liga(abiertaAqui ? null : x.sistema)} scroll={false} className="flex min-w-0 flex-1 items-center gap-2" aria-expanded={abiertaAqui}>
                      <span className={`inline-block w-4 text-azul transition ${abiertaAqui ? "rotate-90" : ""}`} aria-hidden="true">›</span>
                      <span className={`truncate text-[15px] font-semibold ${apagada ? "text-secundario line-through" : ""}`}>{x.sistema}</span>
                      <span className="shrink-0 text-[12px] tabular-nums text-secundario">{apagada ? `apagada · ${x.n}` : `${x.publicados} de ${x.n}`}</span>
                    </Link>
                    {x.sistema !== SIN && (
                      <form action={cambiarSeccionWeb}>
                        <input type="hidden" name="sistema" value={x.sistema} />
                        <input type="hidden" name="visible" value={x.visible ? "0" : "1"} />
                        <button className={`h-8 rounded-full px-3 text-[12px] font-semibold ${x.visible ? "bg-green-100 text-green-800" : "bg-gray-200 text-gray-700"}`} title={x.visible ? "Apagar toda la sección" : "Encender la sección"}>
                          {x.visible ? "Encendida" : "Apagada"}
                        </button>
                      </form>
                    )}
                  </div>
                  {abiertaAqui && <div className="mt-3"><TablaArticulos key={x.sistema} articulos={deSeccion} seccionApagada={apagada} /></div>}
                </li>
              );
            })}
          </ul>
        </details>
        );
      })}
    </>
  );
}
