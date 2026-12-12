import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { Esqueleto } from "@/components/interno/Esqueleto";
import { IconoKit } from "@/components/IconoKit";
import { sql } from "@/lib/db";
import { requerirInterno } from "@/lib/equipo";
import { EN_WEB } from "@/lib/catalogo";
import { formatoMoneda } from "@/lib/catalogo-formato";
import { GRUPOS_KIT, ICONOS_KIT, todosLosKits } from "@/lib/kits";
import { NavegacionInterna } from "../../Navegacion";
import { agregarRenglon, borrarKit, borrarRenglon, crearKit, guardarKit, guardarRenglon } from "./acciones";

const campo = "h-9 rounded-xl border border-linea bg-white px-3 text-[14px]";

export default function PaginaKits(props: PageProps<"/interno/catalogo/kits">) {
  return (
    <div className="flex flex-1 flex-col bg-niebla">
      <NavegacionInterna actual="catalogo" />
      <main className="mx-auto w-full max-w-5xl flex-1 space-y-4 px-4 py-6">
        <div>
          <Link href="/interno/catalogo" className="text-[14px] text-azul">‹ Catálogo</Link>
          <h1 className="font-display text-2xl font-semibold">Kits de instalación</h1>
          <p className="mt-1 text-[14px] text-secundario">
            Lo que ve el cliente en <Link href="/instalar" className="text-azul">tuval.mx/instalar</Link>: eliges qué vas a instalar y te dice qué comprar.
            Un renglón con SKU sale con precio y medidas de la tienda; uno solo con descripción sale como «Lo conseguimos» y entra al carrito como pedido especial.
          </p>
        </div>
        <Suspense fallback={<Esqueleto />}>
          <Contenido searchParams={props.searchParams} />
        </Suspense>
      </main>
    </div>
  );
}

type Fila = { id: string; grupo: string; orden: number; sku: string | null; descripcion: string; cantidad: number; nombre: string | null; precio: number | null; en_web: boolean | null };

async function Contenido({ searchParams }: { searchParams: PageProps<"/interno/catalogo/kits">["searchParams"] }) {
  await connection();
  await requerirInterno("admin");
  const sp = await searchParams;
  const kits = await todosLosKits();
  const kit = kits.find((k) => k.id === sp.k) ?? kits[0];
  const filas = kit ? await sql<Fila[]>`
    select r.id, r.grupo, r.orden, r.sku, r.descripcion, r.cantidad::float cantidad, p.nombre,
           round(pr.precio * (1 + p.tasa_iva), 2)::float precio, (p.id is not null and ${EN_WEB}) en_web
    from kit_renglones r
    left join productos p on p.sku = r.sku and p.activo
    left join precios pr on pr.producto_id = p.id and pr.lista_id = (select id from listas_precio where nombre = 'Público')
    where r.kit_id = ${kit.id}
    order by array_position(array['principal','conexiones','olvida','herramienta'], r.grupo), r.orden, r.id` : [];

  return (
    <>
      <nav className="flex flex-wrap gap-2">
        {kits.map((k) => (
          <Link key={k.id} href={`/interno/catalogo/kits?k=${k.id}`} scroll={false}
            className={`flex items-center gap-2 rounded-full px-3 py-1.5 text-[14px] font-semibold ${k.id === kit?.id ? "bg-azul text-white" : "bg-white text-tinta"}`}>
            <IconoKit nombre={k.icono} className="h-5 w-5" />{k.nombre}
            <span className={`rounded-full px-1.5 text-[11px] ${k.publicado ? "bg-green-100 text-green-800" : "bg-gray-200 text-gray-700"}`}>{k.publicado ? "publicado" : "borrador"}</span>
          </Link>
        ))}
        <form action={crearKit} className="flex gap-2">
          <input name="nombre" required placeholder="Nuevo kit (ej. Regadera)" className={campo} />
          <button className="h-9 rounded-full bg-white px-3 text-[14px] font-semibold text-azul">Crear</button>
        </form>
      </nav>

      {kit && (
        <>
          <section className="rounded-[20px] bg-white p-5">
            <form action={guardarKit} className="grid gap-3 sm:grid-cols-[1fr_140px_80px]">
              <input type="hidden" name="id" value={kit.id} />
              <label className="text-[13px] text-secundario">Nombre<input name="nombre" defaultValue={kit.nombre} required className={`${campo} mt-1 w-full text-tinta`} /></label>
              <label className="text-[13px] text-secundario">Ícono
                <select name="icono" defaultValue={kit.icono} className={`${campo} mt-1 w-full text-tinta`}>{ICONOS_KIT.map((i) => <option key={i}>{i}</option>)}</select>
              </label>
              <label className="text-[13px] text-secundario">Orden<input name="orden" type="number" defaultValue={kit.orden} className={`${campo} mt-1 w-full text-tinta`} /></label>
              <label className="text-[13px] text-secundario sm:col-span-3">Descripción (la ve el cliente)
                <input name="descripcion" defaultValue={kit.descripcion} className={`${campo} mt-1 w-full text-tinta`} />
              </label>
              <div className="flex flex-wrap items-center gap-4 sm:col-span-3">
                <label className="flex items-center gap-2 text-[14px] font-semibold"><input type="checkbox" name="publicado" defaultChecked={kit.publicado} className="h-5 w-5 accent-azul" /> Publicado en tuval.mx</label>
                <button className="h-9 rounded-full bg-azul px-5 text-[14px] font-semibold text-white">Guardar kit</button>
                {kit.publicado && <Link href={`/instalar?k=${kit.id}`} className="text-[14px] text-azul">Ver en la página ›</Link>}
              </div>
            </form>
          </section>

          {GRUPOS_KIT.map((g) => (
            <section key={g.id} className="rounded-[20px] bg-white p-5">
              <h2 className="font-semibold">{g.nombre}</h2>
              <ul className="mt-2 divide-y divide-linea">
                {filas.filter((f) => f.grupo === g.id).map((f) => (
                  <li key={f.id} className="py-3">
                    <form action={guardarRenglon} className="flex flex-wrap items-center gap-2">
                      <input type="hidden" name="id" value={f.id} />
                      <input name="orden" type="number" defaultValue={f.orden} aria-label="Orden" className={`${campo} w-16`} />
                      <input name="cantidad" type="number" min={1} step="any" defaultValue={f.cantidad} aria-label="Cantidad" className={`${campo} w-20`} />
                      <input name="sku" defaultValue={f.sku ?? ""} placeholder="SKU (opcional)" aria-label="SKU" className={`${campo} w-40 font-mono`} />
                      <input name="descripcion" defaultValue={f.descripcion} placeholder={f.nombre ?? "Descripción"} aria-label="Descripción" className={`${campo} min-w-40 flex-1`} />
                      <select name="grupo" defaultValue={f.grupo} aria-label="Grupo" className={campo}>{GRUPOS_KIT.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</select>
                      <button className="h-9 rounded-full bg-niebla px-3 text-[13px] font-semibold text-azul">Guardar</button>
                      <button formAction={borrarRenglon} className="h-9 rounded-full px-3 text-[13px] font-semibold text-red-700">Quitar</button>
                    </form>
                    <p className="mt-1 text-[12px] text-secundario">
                      {!f.sku ? "Lo conseguimos (pedido especial)"
                        : !f.nombre ? <span className="text-red-700">SKU no encontrado: sale como «Lo conseguimos»</span>
                        : <>{f.nombre} · {f.precio != null ? formatoMoneda(f.precio) + " con IVA" : "sin precio"}{!f.en_web && <span className="text-red-700"> · no publicado en la web: sale como «Lo conseguimos»</span>}</>}
                    </p>
                  </li>
                ))}
              </ul>
              <form action={agregarRenglon} className="mt-2 flex flex-wrap items-center gap-2 border-t border-linea pt-3">
                <input type="hidden" name="kit" value={kit.id} />
                <input type="hidden" name="grupo" value={g.id} />
                <input name="cantidad" type="number" min={1} step="any" defaultValue={1} aria-label="Cantidad" className={`${campo} w-20`} />
                <input name="sku" placeholder="SKU (ej. EM-406-007)" aria-label="SKU" className={`${campo} w-44 font-mono`} />
                <input name="descripcion" placeholder="…o descripción si no lo manejamos" aria-label="Descripción" className={`${campo} min-w-40 flex-1`} />
                <button className="h-9 rounded-full bg-azul px-4 text-[13px] font-semibold text-white">Agregar</button>
              </form>
            </section>
          ))}

          <form action={borrarKit} className="text-right">
            <input type="hidden" name="id" value={kit.id} />
            <button className="text-[13px] text-red-700">Borrar el kit «{kit.nombre}»</button>
          </form>
        </>
      )}
    </>
  );
}
