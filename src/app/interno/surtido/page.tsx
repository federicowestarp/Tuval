import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { sql } from "@/lib/db";
import { puede, requerirInterno } from "@/lib/equipo";
import { CLAVES_SURTIDO, parametrosSurtido } from "@/lib/surtido";
import { Esqueleto } from "@/components/interno/Esqueleto";
import { NavegacionInterna } from "../Navegacion";
import { Transcurrido } from "../pedidos/Transcurrido";
import { aceptarPedido, guardarParametrosSurtido } from "./acciones";
import { AvisoNuevos } from "./AvisoNuevos";

/** Pedidos por surtir en la sucursal: el bodeguero acepta y sigue la ruta ya ordenada por la bodega. */
export default function PorSurtir() {
  return (
    <div className="flex flex-1 flex-col bg-niebla">
      <NavegacionInterna actual="surtido" />
      <main className="mx-auto w-full max-w-3xl flex-1 space-y-4 px-4 py-6">
        <Suspense fallback={<Esqueleto />}><Contenido /></Suspense>
      </main>
    </div>
  );
}

async function Contenido() {
  await connection();
  const yo = await requerirInterno("mostrador");
  const [pendientes, recorridos, params, valores] = await Promise.all([
    sql<{ id: string; folio: string; cliente: string | null; partidas: number; desde: Date; tipo_entrega: string; sin_ubicacion: number }[]>`
      select p.id, p.folio, p.contacto_nombre cliente, p.surtir_en_sucursal_desde desde, p.tipo_entrega::text tipo_entrega,
             (select count(*)::int from pedido_partidas where pedido_id = p.id) partidas,
             (select count(*)::int from pedido_partidas pp left join existencias e on e.producto_id = pp.producto_id and e.almacen_id = p.almacen_surtido
              where pp.pedido_id = p.id and e.ubicacion_id is null) sin_ubicacion
      from pedidos p where p.surtir_en_sucursal_desde is not null and p.estado = 'recibido' and p.tarea_surtido_id is null
      order by p.surtir_en_sucursal_desde`,
    sql<{ id: string; bodeguero: string | null; mio: boolean; aceptada_en: Date; folios: string; paradas: number; resueltas: number }[]>`
      select t.id, u.nombre bodeguero, t.bodeguero_id = ${yo.id} mio, t.aceptada_en,
             string_agg(distinct p.folio, ', ') folios, count(pp.id)::int paradas,
             count(pp.id) filter (where pp.cantidad_surtida + pp.cantidad_faltante >= pp.cantidad)::int resueltas
      from tareas_surtido t left join usuarios_internos u on u.id = t.bodeguero_id
      join pedidos p on p.tarea_surtido_id = t.id join pedido_partidas pp on pp.pedido_id = p.id
      where t.estado = 'en_curso' group by t.id, u.nombre order by t.aceptada_en`,
    parametrosSurtido(),
    sql<{ clave: string; valor: number | null; descripcion: string }[]>`select clave, valor::float valor, descripcion from parametros_operacion where clave like 'surtido\\_%'`,
  ]);
  const totalPartidas = pendientes.reduce((s, p) => s + p.partidas, 0);
  const batch = params.ventana_batch_seg != null && params.max_partidas_batch != null;

  return (
    <>
      <div>
        <h1 className="text-[28px] font-semibold tracking-tight">Por surtir</h1>
        <p className="text-[15px] text-secundario">Acepta un pedido y la app te da la ruta ya ordenada como caminas la bodega. Escanea cada pieza: se descuenta del inventario en ese momento.</p>
      </div>
      <AvisoNuevos pendientes={pendientes.length} partidas={totalPartidas} />

      {recorridos.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-semibold">En curso</h2>
          <ul className="space-y-2">
            {recorridos.map((t) => (
              <li key={t.id}>
                <Link href={`/interno/surtido/t/${t.id}`} className={`flex min-h-11 items-center justify-between gap-3 rounded-[20px] bg-white p-4 ${t.mio ? "ring-2 ring-azul" : ""}`}>
                  <span><span className="block font-semibold">{t.folios}</span><span className="text-[14px] text-secundario">{t.mio ? "Tu recorrido" : t.bodeguero ?? "—"} · hace <Transcurrido desde={t.aceptada_en.toISOString()} inicial="…" /></span></span>
                  <span className="rounded-full bg-niebla px-3 py-1 text-[13px] font-semibold">{t.resueltas}/{t.paradas} paradas</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-2">
        <h2 className="font-semibold">Por aceptar {pendientes.length > 0 && <span className="text-secundario">· {pendientes.length}</span>}</h2>
        {pendientes.length === 0 ? <p className="rounded-[20px] bg-white p-4 text-secundario">No hay pedidos por surtir.</p> : (
          <ul className="space-y-2">
            {pendientes.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] bg-white p-4">
                <span className="min-w-0">
                  <span className="block text-[18px] font-semibold">{p.folio} <span className="text-[15px] font-normal text-secundario">· {p.partidas} partidas</span></span>
                  <span className="text-[14px] text-secundario">{p.cliente ?? "—"} · {p.tipo_entrega === "recoger" ? "Recoge en sucursal" : "Envío"} · llegó hace <Transcurrido desde={p.desde.toISOString()} inicial="…" /></span>
                  {p.sin_ubicacion > 0 && <span className="block text-[14px] font-semibold text-amber-800">{p.sin_ubicacion} sin ubicación: van al final de la ruta</span>}
                </span>
                <form action={aceptarPedido}>
                  <input type="hidden" name="pedido" value={p.id} />
                  <button className="min-h-12 rounded-full bg-azul px-6 text-[16px] font-semibold text-white">Aceptar</button>
                </form>
              </li>
            ))}
          </ul>
        )}
        {batch && <p className="text-[13px] text-secundario">Los pedidos que llegaron con menos de {params.ventana_batch_seg} s de diferencia se suman a la misma vuelta (hasta {params.max_partidas_batch} partidas), cada uno en su caja.</p>}
      </section>

      <nav className="flex flex-wrap gap-2 text-[14px]">
        <Link href="/interno/surtido/pantalla" className="min-h-11 rounded-full bg-white px-4 py-3 font-semibold text-azul">Pantalla de sucursal ›</Link>
        {puede(yo.rol, "supervisor") && <Link href="/interno/surtido/indicadores" className="min-h-11 rounded-full bg-white px-4 py-3 font-semibold text-azul">Indicadores ›</Link>}
        {puede(yo.rol, "supervisor") && <Link href="/interno/surtido/reacomodo" className="min-h-11 rounded-full bg-white px-4 py-3 font-semibold text-azul">Acomodo por rotación ›</Link>}
      </nav>

      {puede(yo.rol, "admin") && (
        <details className="rounded-[20px] bg-white p-5 text-[14px]">
          <summary className="cursor-pointer font-semibold">Parámetros del surtido {valores.some((v) => v.valor == null) && <span className="text-amber-800">(hay valores sin definir)</span>}</summary>
          <p className="mt-2 text-secundario">Vacío = esa función queda apagada (sin meta, sin vueltas con varios pedidos, sin rotación).</p>
          <form action={guardarParametrosSurtido} className="mt-2 divide-y divide-linea">
            {CLAVES_SURTIDO.map(({ clave }) => {
              const v = valores.find((x) => x.clave === clave);
              if (!v) return null;
              return (
                <label key={clave} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>{v.descripcion}{v.valor == null && <span className="ml-2 rounded-full bg-amber-100 px-2 text-[12px] text-amber-900">sin definir</span>}</span>
                  <input name={clave} defaultValue={v.valor ?? ""} inputMode="decimal" className="h-10 w-24 rounded-lg border border-linea px-2 text-right" />
                </label>
              );
            })}
            <div className="pt-3"><button className="min-h-11 rounded-full bg-azul px-5 font-semibold text-white">Guardar</button></div>
          </form>
        </details>
      )}
    </>
  );
}
