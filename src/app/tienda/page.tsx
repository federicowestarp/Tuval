import { Suspense } from "react";
import { JalarParaActualizar } from "@/components/JalarParaActualizar";
import Link from "next/link";
import { Marco } from "@/components/marco/Marco";
import { Buscador } from "@/components/tienda/Buscador";
import { TarjetaArticulo } from "@/components/tienda/TarjetaProducto";
import { BotonBuscarlo } from "@/components/carrito/BotonBuscarlo";
import { IconoCategoria } from "@/components/IconoCategoria";
import { CATEGORIAS, esCategoria } from "@/lib/categorias";
import { buscarProductos, materialesDe, POR_PAGINA } from "@/lib/catalogo";

type SP = PageProps<"/tienda">["searchParams"];

export const metadata = { title: "Tienda", description: "Tubería, conexiones, válvulas, equipos y material eléctrico. Busca por producto o medida." };

export default function Tienda(props: PageProps<"/tienda">) {
  return (
    <Marco
      buscador={
        <Suspense fallback={<div className="h-12 rounded-full bg-white/80 ring-1 ring-black/5 backdrop-blur-xl" />}>
          <BuscadorConParametros searchParams={props.searchParams} />
        </Suspense>
      }
    >
      <main className="mx-auto max-w-6xl px-4 pt-4 sm:px-6 sm:pt-6">
        <JalarParaActualizar>
        <h1 className="mb-4 font-display text-[34px] font-semibold sm:text-5xl">Tienda</h1>
        <Suspense fallback={<Esqueleto />}>
          <Resultados searchParams={props.searchParams} />
        </Suspense>
        </JalarParaActualizar>
      </main>
    </Marco>
  );
}

async function leer(searchParams: SP) {
  const sp = await searchParams;
  const pagina = Math.min(500, Math.max(1, Number(typeof sp.pagina === "string" ? sp.pagina : 1) || 1));
  const cat = esCategoria(sp.cat) ? sp.cat : undefined;
  const mat = cat && typeof sp.mat === "string" && sp.mat.length <= 40 ? sp.mat : undefined;
  return { q: typeof sp.q === "string" ? sp.q : "", cat, mat, pagina };
}

async function BuscadorConParametros({ searchParams }: { searchParams: SP }) {
  const { q } = await leer(searchParams);
  return <Buscador inicial={q} translucido />;
}

function Esqueleto() {
  return (
    <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {Array.from({ length: 8 }).map((_, i) => <div key={i} className="h-64 animate-pulse rounded-[20px] bg-niebla" />)}
    </div>
  );
}

async function Resultados({ searchParams }: { searchParams: SP }) {
  const { q, cat, mat, pagina } = await leer(searchParams);
  const [{ grupos, total }, materiales] = await Promise.all([buscarProductos(q, cat, pagina, mat), cat ? materialesDe(cat) : []]);
  const piezas = grupos.reduce((n, g) => n + g.productos.length, 0);
  const liga = (c?: string, pag?: number, m?: string) => {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (c) p.set("cat", c);
    if (c && m) p.set("mat", m);
    if (pag && pag > 1) p.set("pagina", String(pag));
    return p.size ? `/tienda?${p}` : "/tienda";
  };
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  const desde = (pagina - 1) * POR_PAGINA + 1, hasta = desde + grupos.length - 1;
  const fmt = (n: number) => n.toLocaleString("es-MX");

  return (
    <>
      <nav className="sin-barra -mx-4 flex gap-2 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6" aria-label="Categorías">
        <Link href={liga()} className={`flex h-10 shrink-0 items-center rounded-full px-4 text-[14px] font-medium transition ${!cat ? "bg-azul text-white" : "bg-niebla text-azul"}`}>
          Todo
        </Link>
        {CATEGORIAS.map((c) => (
          <Link
            key={c.id}
            href={liga(cat === c.id ? undefined : c.id)}
            className={`flex h-10 shrink-0 items-center gap-2 rounded-full pl-3 pr-4 text-[14px] font-medium transition ${cat === c.id ? "bg-azul text-white" : "bg-niebla text-azul"}`}
          >
            <IconoCategoria categoria={c.id} className="h-5 w-5" />
            {c.nombre}
          </Link>
        ))}
      </nav>

      {materiales.length > 1 && (
        <nav className="sin-barra -mx-4 mt-1 flex gap-2 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6" aria-label="Material">
          <span className="flex h-9 shrink-0 items-center text-[13px] text-secundario">Material:</span>
          {materiales.map((m) => (
            <Link
              key={m.material}
              href={liga(cat, 1, mat === m.material ? undefined : m.material)}
              className={`flex h-9 shrink-0 items-center rounded-full px-3.5 text-[13px] font-medium transition ${mat === m.material ? "bg-azul text-white" : "bg-white text-azul ring-1 ring-linea"}`}
            >
              {m.material} <span className={`ml-1.5 tabular-nums ${mat === m.material ? "text-white/70" : "text-secundario"}`}>{m.articulos}</span>
            </Link>
          ))}
        </nav>
      )}

      {grupos.length > 0 ? (
        <>
          <p className="mt-4 text-[13px] text-secundario">
            {total > grupos.length ? `${fmt(desde)}–${fmt(hasta)} de ${fmt(total)} artículos` : `${fmt(total)} artículo${total === 1 ? "" : "s"}`}{piezas > grupos.length && ` · ${fmt(piezas)} medidas en esta página`}
          </p>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {grupos.map((g) => <TarjetaArticulo key={g.clave} productos={g.productos} />)}
          </div>
          {paginas > 1 && (
            <nav className="mt-8 flex items-center justify-center gap-3" aria-label="Páginas">
              {pagina > 1 && <Link href={liga(cat, pagina - 1, mat)} className="inline-flex h-11 items-center rounded-full px-5 text-[15px] font-semibold text-azul ring-1 ring-linea">‹ Anterior</Link>}
              <span className="text-[14px] text-secundario tabular-nums">Página {pagina} de {paginas}</span>
              {pagina < paginas && <Link href={liga(cat, pagina + 1, mat)} className="inline-flex h-11 items-center rounded-full bg-azul px-5 text-[15px] font-semibold text-white">Ver más ›</Link>}
            </nav>
          )}
          <div className="my-12 rounded-[20px] bg-niebla p-6 text-center">
            <p className="font-semibold">¿No encuentras algo?</p>
            <p className="mt-1 text-[15px] text-secundario">Pídelo igual. Lo conseguimos con nuestros proveedores.</p>
            <Link href="/lista" className="mt-4 inline-flex h-11 items-center rounded-full bg-white px-5 text-[15px] font-semibold text-azul ring-1 ring-linea">Pedir con lista o foto</Link>
          </div>
        </>
      ) : (
        <div className="my-12 rounded-[20px] bg-niebla p-8 text-center">
          <p className="font-display text-2xl font-semibold">No lo tenemos en catálogo… todavía.</p>
          <p className="mx-auto mt-2 max-w-sm text-[15px] text-secundario">Pídelo y lo buscamos con nuestros proveedores. Te confirmamos precio y entrega.</p>
          {q && <BotonBuscarlo texto={q} />}
        </div>
      )}
    </>
  );
}
