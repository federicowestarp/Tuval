import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { sql } from "@/lib/db";
import { requerirInterno } from "@/lib/equipo";
import { sucursal } from "@/lib/inventario";
import { parametrosSurtido } from "@/lib/surtido";
import { Esqueleto } from "@/components/interno/Esqueleto";
import { NavegacionInterna } from "../../Navegacion";

/** Indicadores del surtido (sección 8), últimos 30 días. */
export default function IndicadoresSurtido() {
  return (
    <div className="flex flex-1 flex-col bg-niebla">
      <NavegacionInterna actual="surtido" />
      <main className="mx-auto w-full max-w-3xl flex-1 space-y-4 px-4 py-6">
        <Suspense fallback={<Esqueleto />}><Contenido /></Suspense>
      </main>
    </div>
  );
}

const min = (v: number | null) => (v == null ? "—" : `${Math.round(v * 10) / 10} min`);
const pct = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 1000) / 10} %` : "—");

async function Contenido() {
  await connection();
  await requerirInterno("supervisor");
  const s = await sucursal();
  const p = await parametrosSurtido();
  const [[t], [m], [e], [f], porSku, [sinUb]] = await Promise.all([
    sql<{ n: number; prom: number | null; mediana: number | null; en_meta: number; lecturas: number }[]>`
      select count(*)::int n, avg(extract(epoch from cerrada_en - aceptada_en) / 60)::float prom,
             percentile_cont(0.5) within group (order by extract(epoch from cerrada_en - aceptada_en) / 60)::float mediana,
             count(*) filter (where ${p.meta_min}::numeric is not null and extract(epoch from cerrada_en - aceptada_en) / 60 <= ${p.meta_min}::numeric)::int en_meta,
             coalesce(sum(lecturas_erroneas), 0)::int lecturas
      from tareas_surtido where estado = 'cerrada' and almacen_id = ${s.id} and cerrada_en > now() - interval '30 days'`,
    sql<{ n: number; prom: number | null }[]>`
      select count(*)::int n, avg(extract(epoch from ent.creado_en - pag.pagado_en) / 60)::float prom
      from pedidos p
      join lateral (select min(pagado_en) pagado_en from pagos where pedido_id = p.id) pag on pag.pagado_en is not null
      join lateral (select min(creado_en) creado_en from pedido_eventos where pedido_id = p.id and estado in ('entregado', 'entregado_con_faltantes')) ent on ent.creado_en is not null
      where p.tarea_surtido_id is not null and p.tipo_entrega = 'recoger' and p.almacen_surtido = ${s.id} and ent.creado_en > now() - interval '30 days'`,
    sql<{ n: number; con_error: number }[]>`
      select count(*)::int n, count(*) filter (where p.error_surtido_en is not null)::int con_error
      from pedidos p join tareas_surtido t on t.id = p.tarea_surtido_id
      where t.estado = 'cerrada' and t.almacen_id = ${s.id} and t.cerrada_en > now() - interval '30 days'`,
    sql<{ partidas: number; faltantes: number }[]>`
      select count(*)::int partidas, count(*) filter (where pp.cantidad_faltante > 0)::int faltantes
      from pedido_partidas pp join pedidos p on p.id = pp.pedido_id join tareas_surtido t on t.id = p.tarea_surtido_id
      where t.estado = 'cerrada' and t.almacen_id = ${s.id} and t.cerrada_en > now() - interval '30 days'`,
    sql<{ sku: string; nombre: string; veces: number }[]>`
      select pr.sku, pr.nombre, count(*)::int veces
      from pedido_partidas pp join productos pr on pr.id = pp.producto_id join pedidos p on p.id = pp.pedido_id
      where pp.cantidad_faltante > 0 and pp.faltante_en > now() - interval '30 days' and p.almacen_surtido = ${s.id}
      group by pr.sku, pr.nombre order by veces desc, pr.nombre limit 10`,
    sql<{ n: number }[]>`select count(*)::int n from existencias e join productos pr on pr.id = e.producto_id where e.almacen_id = ${s.id} and e.cantidad > 0 and pr.activo and e.ubicacion_id is null`,
  ]);

  const tarjetas = [
    { t: "Tiempo de surtido", v: min(t.prom), d: `${t.n} recorridos · mediana ${min(t.mediana)}${p.meta_min != null ? ` · ${pct(t.en_meta, t.n)} dentro de la meta de ${p.meta_min} min` : " · meta sin definir"}` },
    { t: "Tiempo total en mostrador", v: min(m.prom), d: `Del pago a la entrega · ${m.n} pedidos para recoger` },
    { t: "Exactitud", v: pct(e.n - e.con_error, e.n), d: `${e.con_error} de ${e.n} pedidos con error de pieza o cantidad reportado` },
    { t: "Faltantes", v: pct(f.faltantes, f.partidas), d: `${f.faltantes} partidas marcadas «No está» de ${f.partidas} surtidas` },
    { t: "SKUs sin ubicación", v: String(sinUb.n), d: "Con existencia en la sucursal y sin lugar asignado" },
    { t: "Lecturas que no coincidían", v: String(t.lecturas), d: "Escaneos de otra pieza; sirve para revisar etiquetas y acomodo" },
  ];
  return (
    <>
      <div>
        <Link href="/interno/surtido" className="inline-flex min-h-11 items-center text-[15px] text-azul">← Por surtir</Link>
        <h1 className="text-[28px] font-semibold tracking-tight">Indicadores de surtido</h1>
        <p className="text-[15px] text-secundario">Últimos 30 días, sucursal {s.nombre}.</p>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2">
        {tarjetas.map((x) => (
          <li key={x.t} className="rounded-[20px] bg-white p-4">
            <p className="text-[14px] text-secundario">{x.t}</p>
            <p className="text-[28px] font-semibold">{x.v}</p>
            <p className="text-[13px] text-secundario">{x.d}</p>
          </li>
        ))}
      </ul>
      {sinUb.n > 0 && <p className="text-[14px]"><Link href="/interno/plano" className="font-semibold text-azul">Asignar ubicación a los {sinUb.n} SKUs ›</Link></p>}
      <section className="rounded-[20px] bg-white p-4">
        <h2 className="font-semibold">SKUs con más faltantes</h2>
        {porSku.length === 0 ? <p className="text-[14px] text-secundario">Sin faltantes en el periodo.</p> : (
          <ol className="mt-2 divide-y divide-linea text-[14px]">
            {porSku.map((x) => <li key={x.sku} className="flex justify-between gap-2 py-2"><span>{x.nombre} <span className="text-secundario">· {x.sku}</span></span><span className="font-semibold">{x.veces}</span></li>)}
          </ol>
        )}
      </section>
    </>
  );
}
