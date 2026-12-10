import { Suspense } from "react";
import { connection } from "next/server";
import { sql } from "@/lib/db";
import { requerirInterno } from "@/lib/equipo";
import { Esqueleto } from "@/components/interno/Esqueleto";
import { pesos } from "@/components/interno/Indicadores";
import { campo } from "@/components/ui";
import { NavegacionInterna } from "../Navegacion";
import { crearLista, guardarMargenes, precioFijo, recalcularTodo } from "./acciones";

export default function Precios(props: PageProps<"/interno/precios">) {
  return (
    <div className="flex flex-1 flex-col bg-niebla">
      <NavegacionInterna actual="precios" />
      <main className="mx-auto w-full max-w-6xl flex-1 space-y-4 px-4 py-6">
        <h1 className="font-display text-2xl font-semibold">Listas de precios</h1>
        <p className="text-[14px] text-secundario">Precio sin IVA = costo ÷ (1 − margen). El margen es sobre la venta (25% → de cada $100 vendidos, $25 son utilidad). Costo: costo promedio del inventario o, si no hay, el menor costo de proveedor. Se recalcula solo cuando cambia un costo; los precios fijos no se tocan.</p>
        <Suspense fallback={<Esqueleto />}><Contenido searchParams={props.searchParams} /></Suspense>
      </main>
    </div>
  );
}

async function Contenido({ searchParams }: { searchParams: PageProps<"/interno/precios">["searchParams"] }) {
  await connection();
  await requerirInterno("admin");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const dias = [30, 90, 365].includes(Number(sp.d)) ? Number(sp.d) : 90;
  const [listas, categorias, margenes, sinCosto, productos, cambiosCosto] = await Promise.all([
    sql<{ id: string; nombre: string; descripcion: string | null; margen_base: number | null; con_precio: number; clientes: number; acumula_puntos: boolean;
           vol1_desde: number | null; vol1_puntos: number | null; vol2_desde: number | null; vol2_puntos: number | null; manual_desde: number | null; margen_piso: number | null }[]>`
      select l.id, l.nombre, l.descripcion, l.margen_base::float margen_base, l.acumula_puntos,
             l.vol1_desde::float vol1_desde, l.vol1_puntos::float vol1_puntos, l.vol2_desde::float vol2_desde, l.vol2_puntos::float vol2_puntos,
             l.manual_desde::float manual_desde, l.margen_piso::float margen_piso,
             (select count(*)::int from precios p where p.lista_id = l.id) con_precio,
             (select count(*)::int from clientes c where c.lista_precio_id = l.id) clientes
      from listas_precio l where l.activa order by (l.nombre = 'Público') desc, l.nombre`,
    sql<{ id: string; nombre: string }[]>`select id, nombre from categorias order by orden, nombre`,
    sql<{ lista_id: string; categoria_id: string; margen: number }[]>`select lista_id, categoria_id, margen::float margen from margenes_lista`,
    sql<{ n: number }[]>`select count(*)::int n from productos p where p.activo and p.costo_promedio is null and not exists (select 1 from productos_proveedor pp where pp.producto_id = p.id and pp.costo > 0)`,
    q.length >= 2 ? sql<{ id: string; nombre: string; sku: string; costo: number | null; precios: { lista: string; precio: number; fijo: boolean }[]; historial: { proveedor: string; costo: number; fecha: string }[] }[]>`
      select p.id, p.nombre, p.sku, coalesce(p.costo_promedio, (select min(costo) from productos_proveedor pp where pp.producto_id = p.id and pp.costo > 0))::float costo,
             coalesce((select json_agg(json_build_object('lista', pr.lista_id, 'precio', pr.precio, 'fijo', pr.fijo)) from precios pr where pr.producto_id = p.id), '[]') precios,
             coalesce((select json_agg(x order by x.fecha desc) from (
               select pv.nombre proveedor, h.costo::float costo, h.registrado_en fecha from costos_historial h join proveedores pv on pv.id = h.proveedor_id
               where h.producto_id = p.id order by h.registrado_en desc limit 8) x), '[]') historial
      from productos p where p.activo and unaccent(lower(p.nombre || ' ' || p.sku)) like unaccent(lower(${"%" + q + "%"})) order by p.nombre limit 20` : Promise.resolve([]),
    // Costo al inicio del periodo (o el anterior al primer cambio dentro del periodo) contra el costo de hoy.
    sql<{ producto: string; sku: string; proveedor: string; inicial: number; actual: number; cambios: number }[]>`
      select p.nombre producto, p.sku, pv.nombre proveedor, c.cambios,
             coalesce((select a.costo from costos_historial a where a.producto_id = c.producto_id and a.proveedor_id = c.proveedor_id
                         and a.registrado_en < now() - make_interval(days => ${dias}) order by a.registrado_en desc limit 1),
                      (select a.costo_anterior from costos_historial a where a.producto_id = c.producto_id and a.proveedor_id = c.proveedor_id
                         and a.registrado_en >= now() - make_interval(days => ${dias}) and a.costo_anterior is not null order by a.registrado_en limit 1))::float inicial,
             (select a.costo from costos_historial a where a.producto_id = c.producto_id and a.proveedor_id = c.proveedor_id order by a.registrado_en desc limit 1)::float actual
      from (select producto_id, proveedor_id, count(*)::int cambios from costos_historial
            where registrado_en >= now() - make_interval(days => ${dias}) and costo_anterior is not null group by 1, 2) c
      join productos p on p.id = c.producto_id join proveedores pv on pv.id = c.proveedor_id`,
  ]);
  const variaciones = cambiosCosto.filter((c) => c.inicial > 0 && c.actual !== c.inicial)
    .map((c) => ({ ...c, pct: (c.actual / c.inicial - 1) * 100 })).sort((a, b) => b.pct - a.pct);
  const subieron = variaciones.filter((v) => v.pct > 0);
  const promedio = variaciones.length ? variaciones.reduce((s, v) => s + v.pct, 0) / variaciones.length : 0;
  const fmtPct = (n: number) => `${n > 0 ? "+" : ""}${n.toFixed(1)}%`;
  const m = (l: string, c: string) => margenes.find((x) => x.lista_id === l && x.categoria_id === c)?.margen;
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <form action={recalcularTodo}><button className="rounded-full bg-azul px-4 py-2 font-semibold text-white">Recalcular todos los precios</button></form>
        {sinCosto[0].n > 0 && <p className="text-[14px] text-amber-800">{sinCosto[0].n} productos sin costo: no se les puede calcular precio hasta tener cotización o entrada de mercancía.</p>}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        {listas.map((l) => (
          <form key={l.id} action={guardarMargenes} className="space-y-2 rounded-[20px] bg-white p-5">
            <input type="hidden" name="lista" value={l.id} />
            <h2 className="font-semibold">{l.nombre}</h2>
            <p className="text-[12px] text-secundario">{l.descripcion ?? ""} {l.con_precio} productos con precio · {l.clientes} clientes</p>
            <label className="flex items-center gap-2 text-[14px]"><input type="checkbox" name="acumula_puntos" defaultChecked={l.acumula_puntos} className="h-4 w-4" /> Acumula puntos y recomendados</label>
            <label className="flex items-center justify-between gap-2 text-[14px] font-semibold">Margen base <input name="margen_base" defaultValue={l.margen_base != null ? Math.round(l.margen_base * 1000) / 10 : ""} placeholder="%" className="h-9 w-20 rounded-lg border border-linea px-2 text-right" /></label>
            <ul className="divide-y divide-linea text-[14px]">
              {categorias.map((c) => {
                const v = m(l.id, c.id);
                return <li key={c.id} className="flex items-center justify-between gap-2 py-1">{c.nombre}<input name={`cat_${c.id}`} defaultValue={v != null ? Math.round(v * 1000) / 10 : ""} placeholder={l.margen_base != null ? `${Math.round(l.margen_base * 1000) / 10}` : "%"} className="h-8 w-20 rounded-lg border border-linea px-2 text-right" /></li>;
              })}
            </ul>
            {l.nombre !== "Público" && (
              <fieldset className="space-y-1 rounded-xl bg-niebla p-3 text-[13px]">
                <legend className="px-1 text-[13px] font-semibold">Descuento por volumen (pedido sin IVA)</legend>
                {([["vol1", l.vol1_desde, l.vol1_puntos], ["vol2", l.vol2_desde, l.vol2_puntos]] as const).map(([k, d, p], i) => (
                  <div key={k} className="flex items-center justify-between gap-2">Nivel {i + 1}: desde $
                    <input name={`${k}_desde`} defaultValue={d ?? ""} inputMode="numeric" className="h-8 w-24 rounded-lg border border-linea px-2 text-right" />
                    − <input name={`${k}_puntos`} defaultValue={p != null ? Math.round(p * 1000) / 10 : ""} placeholder="pts" className="h-8 w-14 rounded-lg border border-linea px-2 text-right" /> pts
                  </div>
                ))}
                <label className="flex items-center justify-between gap-2">Cotización manual desde $<input name="manual_desde" defaultValue={l.manual_desde ?? ""} inputMode="numeric" className="h-8 w-24 rounded-lg border border-linea px-2 text-right" /></label>
                <label className="flex items-center justify-between gap-2">Margen mínimo (piso) %<input name="margen_piso" defaultValue={l.margen_piso != null ? Math.round(l.margen_piso * 1000) / 10 : ""} className="h-8 w-14 rounded-lg border border-linea px-2 text-right" /></label>
                <p className="text-secundario">Se aplica solo en mostrador a clientes con esta lista. Los puntos se restan al margen de cada producto, sin bajar del piso.</p>
              </fieldset>
            )}
            <button className="w-full rounded-full border border-azul px-4 py-2 font-semibold text-azul">Guardar y recalcular</button>
          </form>
        ))}
      </div>
      <details className="rounded-[20px] bg-white p-5">
        <summary className="cursor-pointer font-semibold">+ Nueva lista</summary>
        <form action={crearLista} className="mt-2 flex flex-wrap gap-2"><input name="nombre" placeholder="Nombre" className={campo} /><input name="descripcion" placeholder="Para quién es" className={campo} /><button className="rounded-full bg-azul px-4 font-semibold text-white">Crear</button></form>
      </details>
      <section className="space-y-3 rounded-[20px] bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Costo de adquisición: cómo ha cambiado</h2>
          <nav className="flex gap-1 text-[13px]">
            {[30, 90, 365].map((d) => (
              <a key={d} href={`?d=${d}${q ? `&q=${encodeURIComponent(q)}` : ""}`} className={`rounded-full px-3 py-1 ${d === dias ? "bg-azul text-white" : "bg-niebla"}`}>{d === 365 ? "1 año" : `${d} días`}</a>
            ))}
          </nav>
        </div>
        {variaciones.length === 0 ? (
          <p className="text-[14px] text-secundario">Sin cambios de costo en este periodo. El historial empieza a contar desde que se activó; cada lista de precios o factura del proveedor que cambie un costo queda registrada.</p>
        ) : (
          <>
            <p className="text-[14px]">{variaciones.length} productos cambiaron de costo · {subieron.length} subieron · cambio promedio <span className="font-semibold">{fmtPct(promedio)}</span></p>
            <div className="overflow-x-auto">
              <table className="w-full text-[14px]">
                <thead className="text-left text-[12px] text-secundario"><tr><th className="py-1 pr-2 font-normal">Producto</th><th className="pr-2 font-normal">Proveedor</th><th className="pr-2 text-right font-normal">Antes</th><th className="pr-2 text-right font-normal">Hoy</th><th className="text-right font-normal">Cambio</th></tr></thead>
                <tbody className="divide-y divide-linea">
                  {variaciones.slice(0, 40).map((v) => (
                    <tr key={`${v.sku}-${v.proveedor}`}>
                      <td className="py-1.5 pr-2"><a href={`?d=${dias}&q=${encodeURIComponent(v.sku)}`} className="hover:text-azul">{v.producto}</a></td>
                      <td className="pr-2 text-secundario">{v.proveedor}</td>
                      <td className="pr-2 text-right">{pesos(v.inicial)}</td>
                      <td className="pr-2 text-right">{pesos(v.actual)}</td>
                      <td className={`text-right font-semibold ${v.pct > 0 ? "text-red-700" : "text-green-700"}`}>{fmtPct(v.pct)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {variaciones.length > 40 && <p className="text-[12px] text-secundario">Se muestran los 40 con mayor cambio de {variaciones.length}.</p>}
          </>
        )}
      </section>
      <section className="space-y-3 rounded-[20px] bg-white p-5">
        <h2 className="font-semibold">Precio fijo por producto</h2>
        <form className="flex gap-2"><input type="hidden" name="d" value={dias} /><input name="q" defaultValue={q} placeholder="Buscar producto" className="h-10 flex-1 rounded-full border border-linea px-4" /><button className="h-10 rounded-full bg-azul px-4 font-semibold text-white">Buscar</button></form>
        {productos.map((p) => (
          <div key={p.id} className="rounded-xl bg-niebla p-3 text-[14px]">
            <p className="font-semibold">{p.nombre} <span className="font-normal text-secundario">· {p.sku} · costo {p.costo != null ? pesos(p.costo) : "sin costo"}</span></p>
            {p.historial.length > 0 && (
              <p className="mt-1 text-[12px] text-secundario">Costo de compra: {p.historial.map((h) => `${pesos(h.costo)} ${h.proveedor} ${new Date(h.fecha).toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "2-digit", timeZone: "America/Mexico_City" })}`).join(" ← ")}</p>
            )}
            <div className="mt-1 flex flex-wrap gap-2">
              {listas.map((l) => {
                const pr = p.precios.find((x) => x.lista === l.id);
                const margen = pr && p.costo ? Math.round((1 - p.costo / pr.precio) * 1000) / 10 : null;
                return (
                  <form key={l.id} action={precioFijo} className="flex items-center gap-1 rounded-lg bg-white px-2 py-1">
                    <input type="hidden" name="lista" value={l.id} /><input type="hidden" name="producto" value={p.id} />
                    <span className="text-[12px]">{l.nombre}: {pr ? `${pesos(pr.precio * 1.16)} c/IVA${margen != null ? ` · ${margen}%` : ""}${pr.fijo ? " · fijo" : ""}` : "—"}</span>
                    <input name="precio_con_iva" placeholder="fijo c/IVA" className="h-7 w-24 rounded border border-linea px-1 text-right" />
                    <button className="text-[12px] text-azul">OK</button>
                  </form>
                );
              })}
            </div>
          </div>
        ))}
      </section>
    </>
  );
}
