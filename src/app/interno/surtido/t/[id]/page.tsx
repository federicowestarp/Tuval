import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { sql } from "@/lib/db";
import { requerirInterno } from "@/lib/equipo";
import { describirUbicacion, ubicacionesDe } from "@/lib/plano";
import { paradasDeTarea, parametrosSurtido } from "@/lib/surtido";
import { partidaResuelta } from "@/lib/surtido-ruta";
import { Plano } from "@/components/Plano";
import { Esqueleto } from "@/components/interno/Esqueleto";
import { NavegacionInterna } from "../../../Navegacion";
import { Transcurrido } from "../../../pedidos/Transcurrido";
import { cerrarRecorrido, reportarErrorSurtido } from "../../acciones";
import { ParadaActual } from "./ParadaActual";

const ZONA: Record<string, string> = { bodega: "Bodega", anden_tubo: "Andén de tubo", autoservicio: "Autoservicio" };

/** Ruta del bodeguero: una parada por pantalla, en el orden en que se camina la bodega. */
export default function Recorrido(props: PageProps<"/interno/surtido/t/[id]">) {
  return (
    <div className="flex flex-1 flex-col bg-niebla">
      <NavegacionInterna actual="surtido" />
      <main className="mx-auto w-full max-w-md flex-1 space-y-4 px-4 py-6">
        <Suspense fallback={<Esqueleto />}><Contenido params={props.params} /></Suspense>
      </main>
    </div>
  );
}

async function Contenido({ params }: { params: PageProps<"/interno/surtido/t/[id]">["params"] }) {
  await connection();
  await requerirInterno("mostrador");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [t] = await sql<{ estado: string; aceptada_en: Date; cerrada_en: Date | null; bodeguero: string | null; almacen: string }[]>`
    select t.estado, t.aceptada_en, t.cerrada_en, u.nombre bodeguero, t.almacen_id almacen
    from tareas_surtido t left join usuarios_internos u on u.id = t.bodeguero_id where t.id = ${id}`;
  if (!t) notFound();
  const [paradas, params_, pedidos] = await Promise.all([
    paradasDeTarea(id),
    parametrosSurtido(),
    sql<{ id: string; folio: string; caja: number | null; estado: string; tipo_entrega: string; error: boolean }[]>`
      select id, folio, caja_surtido caja, estado, tipo_entrega::text tipo_entrega, error_surtido_en is not null error from pedidos where tarea_surtido_id = ${id} order by caja_surtido nulls first, folio`,
  ]);
  const batch = pedidos.length > 1;
  const resueltas = paradas.filter(partidaResuelta).length;
  const actual = paradas.find((x) => !partidaResuelta(x));
  const n = paradas.indexOf(actual!) + 1;
  const titulo = pedidos.map((p) => p.folio).join(" + ");

  // Recorrido cerrado: resumen y «Listo para entregar».
  if (t.estado !== "en_curso") {
    const minutos = t.cerrada_en ? Math.round((t.cerrada_en.getTime() - t.aceptada_en.getTime()) / 60000) : null;
    const faltantes = paradas.filter((x) => x.faltante > 0);
    return (
      <>
        <Link href="/interno/surtido" className="inline-flex min-h-11 items-center text-[15px] text-azul">← Por surtir</Link>
        <h1 className="text-[26px] font-semibold tracking-tight">{titulo}</h1>
        <p className="rounded-[20px] bg-white p-4 text-[18px] font-semibold">✓ Surtido · Listo para entregar{minutos != null && <span className="block text-[15px] font-normal text-secundario">Tiempo de surtido: {minutos} min{params_.meta_min != null ? ` (meta ${params_.meta_min} min)` : ""}</span>}</p>
        <ul className="space-y-2">
          {pedidos.map((p) => (
            <li key={p.id} className="space-y-2 rounded-[20px] bg-white p-4">
              <div className="flex items-center justify-between gap-2">
                <span><span className="font-semibold">{p.folio}</span>{p.caja != null && <span className="text-secundario"> · caja {p.caja}</span>}</span>
                <span className="text-[14px]">{p.tipo_entrega === "recoger" ? "Entrega en mostrador" : "Al andén / ruta"}</span>
              </div>
              {p.error ? <p className="text-[14px] font-semibold text-amber-800">Error de surtido reportado</p> : (
                <details className="text-[14px]">
                  <summary className="min-h-11 cursor-pointer content-center text-secundario">Reportar error de pieza o cantidad</summary>
                  <form action={reportarErrorSurtido} className="flex gap-2">
                    <input type="hidden" name="pedido" value={p.id} />
                    <input name="nota" placeholder="Qué pasó (opcional)" className="h-11 flex-1 rounded-full border border-linea px-4" />
                    <button className="min-h-11 rounded-full border border-tinta px-4 font-semibold">Reportar</button>
                  </form>
                </details>
              )}
            </li>
          ))}
        </ul>
        {faltantes.length > 0 && (
          <section className="rounded-[20px] bg-[#FFF6E5] p-4 text-[15px] ring-1 ring-amber-200">
            <p className="font-semibold">No estaban (el mostrador ya tiene el aviso)</p>
            <ul className="mt-1 list-disc pl-5">{faltantes.map((x) => <li key={x.partida}>{x.nombre}: faltan {x.faltante} {x.unidad}{batch ? ` · ${x.folio}` : ""}</li>)}</ul>
          </section>
        )}
      </>
    );
  }

  const ubicaciones = actual?.ubicacion ? await ubicacionesDe(t.almacen) : [];
  const ubPlano = actual?.ubicacion ? ubicaciones.find((u) => u.id === actual.ubicacion!.id) ?? null : null;

  return (
    <>
      <div className="flex items-start justify-between gap-2">
        <div>
          <Link href="/interno/surtido" className="inline-flex min-h-11 items-center text-[15px] text-azul">← Por surtir</Link>
          <h1 className="text-[22px] font-semibold leading-tight tracking-tight">{titulo}</h1>
        </div>
        <p className="text-right text-[14px] text-secundario">
          <span className="block text-[20px] font-semibold text-tinta"><Transcurrido desde={t.aceptada_en.toISOString()} inicial="0 min" /></span>
          {params_.meta_min != null ? `meta ${params_.meta_min} min` : "en surtido"}
        </p>
      </div>

      {actual ? (
        <>
          <p className="text-[15px] font-semibold text-secundario">Parada {n} de {paradas.length} · {resueltas} resueltas</p>
          <section className="space-y-3 rounded-[20px] bg-white p-5">
            {actual.ubicacion ? (
              <div>
                <p className="font-mono text-[44px] font-bold leading-none tracking-tight">{actual.ubicacion.codigo}</p>
                <p className="mt-1 text-[15px] text-secundario">{ZONA[actual.peso === "tubo" ? "anden_tubo" : actual.ubicacion.zona]} · {describirUbicacion(ubPlano, ubicaciones)}</p>
              </div>
            ) : (
              <p className="rounded-2xl bg-amber-50 p-3 text-[20px] font-semibold text-amber-900">Sin ubicación<span className="block text-[14px] font-normal">Búscalo y avísale al encargado para que le asigne lugar.</span></p>
            )}
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {actual.imagen_url && <img src={actual.imagen_url} alt="" className="h-24 w-24 shrink-0 rounded-xl object-contain mix-blend-multiply" />}
              <div className="min-w-0">
                <p className="text-[18px] font-semibold leading-tight">{actual.nombre}</p>
                <p className="text-[14px] text-secundario">SKU {actual.sku}</p>
              </div>
            </div>
            <p className="text-[28px] font-semibold">Toma {actual.cantidad - actual.surtida - actual.faltante} <span className="text-[18px] font-normal">{actual.unidad}</span></p>
            {actual.surtida > 0 && <p className="text-[14px] text-secundario">Ya tomaste {actual.surtida} de {actual.cantidad}.</p>}
            {batch && <p className="rounded-2xl bg-[#E8F1FB] p-3 text-[20px] font-semibold text-azul">Va a la caja {actual.caja} <span className="text-[15px] font-normal">· {actual.folio}</span></p>}
            {actual.existencia < actual.cantidad - actual.surtida - actual.faltante && <p className="text-[14px] text-amber-800">Aviso: el sistema dice que hay {actual.existencia}.</p>}
          </section>
          <ParadaActual tarea={id} partida={actual.partida} sku={actual.sku} nombre={actual.nombre} codigoUbicacion={actual.ubicacion?.codigo ?? null}
            falta={actual.cantidad - actual.surtida - actual.faltante} unidad={actual.unidad} reservas={actual.reservas.map((r) => r.codigo)} />
          {ubPlano && <Plano ubicaciones={ubicaciones} resaltar={ubPlano} compacto />}
        </>
      ) : (
        <section className="space-y-3 rounded-[20px] bg-white p-5">
          <p className="text-[20px] font-semibold">Todas las paradas resueltas</p>
          <p className="text-[15px] text-secundario">Cierra el recorrido para avisar «Listo para entregar» al mostrador{pedidos.some((p) => p.tipo_entrega !== "recoger") ? " y al andén" : ""}.</p>
          <form action={cerrarRecorrido}><input type="hidden" name="tarea" value={id} /><button className="min-h-14 w-full rounded-full bg-azul text-[18px] font-semibold text-white">Cerrar recorrido</button></form>
        </section>
      )}

      <details className="rounded-[20px] bg-white p-4 text-[15px]">
        <summary className="min-h-11 cursor-pointer content-center font-semibold">Ver toda la ruta ({paradas.length} paradas)</summary>
        <ol className="mt-2 divide-y divide-linea">
          {paradas.map((x, i) => (
            <li key={x.partida} className={`flex items-center justify-between gap-2 py-2 ${partidaResuelta(x) ? "text-secundario" : ""}`}>
              <span className="min-w-0"><span className="font-mono font-semibold">{i + 1}. {x.ubicacion?.codigo ?? "Sin ubicación"}</span> · {x.nombre}{batch ? ` · caja ${x.caja}` : ""}</span>
              <span className="shrink-0 text-[14px]">{x.faltante > 0 ? `No está (${x.faltante})` : partidaResuelta(x) ? "Tomada" : `${x.cantidad - x.surtida} ${x.unidad}`}</span>
            </li>
          ))}
        </ol>
      </details>
    </>
  );
}
