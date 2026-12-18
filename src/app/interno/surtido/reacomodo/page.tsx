import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { sql } from "@/lib/db";
import { requerirInterno } from "@/lib/equipo";
import { sucursal } from "@/lib/inventario";
import { parametrosSurtido } from "@/lib/surtido";
import { pesoEfectivo, sugerenciasReacomodo, type ProductoAcomodo } from "@/lib/surtido-ruta";
import { Esqueleto } from "@/components/interno/Esqueleto";
import { NavegacionInterna } from "../../Navegacion";
import { intercambiarLugares, recalcularRotacion } from "./acciones";

/** Acomodo por rotación (sección 7): A cerca del despacho y a la altura de la cintura; lo pesado abajo. El encargado decide. */
export default function Reacomodo() {
  return (
    <div className="flex flex-1 flex-col bg-niebla">
      <NavegacionInterna actual="surtido" />
      <main className="mx-auto w-full max-w-3xl flex-1 space-y-4 px-4 py-6">
        <Suspense fallback={<Esqueleto />}><Contenido /></Suspense>
      </main>
    </div>
  );
}

const fecha = (d: Date | null) => (d ? d.toLocaleDateString("es-MX", { timeZone: "America/Mexico_City", day: "numeric", month: "short", year: "numeric" }) : "—");

async function Contenido() {
  await connection();
  await requerirInterno("supervisor");
  const s = await sucursal();
  const p = await parametrosSurtido();
  const [filas, [ult], [calc]] = await Promise.all([
    sql<{ producto: string; nombre: string; sku: string; rotacion: "A" | "B" | "C" | null; peso_clase: string | null; unidad: string; categoria_id: string;
          u_id: string; codigo: string; pasillo: string | null; anaquel: string | null; nivel: string | null; zona: string; secuencia: number | null }[]>`
      select pr.id producto, pr.nombre, pr.sku, pr.rotacion_clase rotacion, pr.peso_clase, coalesce(pr.unidad, 'pieza') unidad, pr.categoria_id,
             u.id u_id, u.codigo, u.pasillo, u.anaquel, u.nivel, u.zona, u.orden secuencia
      from existencias e join productos pr on pr.id = e.producto_id join ubicaciones u on u.id = e.ubicacion_id
      where e.almacen_id = ${s.id} and u.activo`,
    sql<{ en: Date | null }[]>`select max(creado_en) en from cambios_ubicacion where almacen_id = ${s.id}`,
    sql<{ en: Date | null }[]>`select max(rotacion_calculada_en) en from productos`,
  ]);
  // Sin rotación calculada cuenta como B: no entra a los intercambios, pero sí a la revisión de pesados.
  const productos: ProductoAcomodo[] = filas.map((f) => ({
    producto: f.producto, nombre: `${f.nombre} · ${f.sku}`, rotacion: f.rotacion ?? "B", peso: pesoEfectivo(f.peso_clase, f.unidad, f.categoria_id),
    ubicacion: { id: f.u_id, codigo: f.codigo, pasillo: f.pasillo, anaquel: f.anaquel, nivel: f.nivel, zona: f.zona as "bodega", secuencia: f.secuencia },
  }));
  const { cambios, pesadosArriba } = sugerenciasReacomodo(productos);
  const sinSecuencia = filas.filter((f) => f.secuencia == null).length;
  const proximo = p.periodo_reacomodo_dias != null && ult.en ? new Date(ult.en.getTime() + p.periodo_reacomodo_dias * 86400000) : null;

  return (
    <>
      <div>
        <Link href="/interno/surtido" className="inline-flex min-h-11 items-center text-[15px] text-azul">← Por surtir</Link>
        <h1 className="text-[28px] font-semibold tracking-tight">Acomodo por rotación</h1>
        <p className="text-[15px] text-secundario">Sugerencias: lo que más se vende, cerca del despacho; lo pesado, en el nivel de abajo. Tú decides qué se mueve, y todo cambio queda registrado.</p>
      </div>
      <section className="space-y-2 rounded-[20px] bg-white p-4 text-[14px]">
        <p>Rotación calculada: <strong>{fecha(calc.en)}</strong>{p.dias_rotacion != null ? ` · con ventas de los últimos ${p.dias_rotacion} días` : ""} · Último cambio de lugar: <strong>{fecha(ult.en)}</strong>
          {p.periodo_reacomodo_dias != null ? <> · Revisión cada {p.periodo_reacomodo_dias} días{proximo && <>, próxima: <strong>{fecha(proximo)}</strong></>}</> : " · Periodo de revisión sin definir"}</p>
        {p.dias_rotacion == null
          ? <p className="font-semibold text-amber-800">Define los días de ventas para la rotación en «Parámetros del surtido» para poder calcularla.</p>
          : <form action={recalcularRotacion}><button className="min-h-11 rounded-full bg-azul px-5 font-semibold text-white">Calcular rotación ahora</button></form>}
        <p className="text-secundario">A = los SKUs que juntos suman el 80 % de las salidas; B = hasta el 95 %; C = el resto y lo que no se vendió.</p>
        {sinSecuencia > 0 && <p className="text-amber-800">{sinSecuencia} productos están en ubicaciones sin secuencia; asígnala en <Link href="/interno/plano" className="font-semibold text-azul">Plano y ubicaciones</Link> para que entren al análisis.</p>}
      </section>

      <section className="rounded-[20px] bg-white p-4">
        <h2 className="font-semibold">A lejos del despacho ↔ C cerca {cambios.length > 0 && <span className="text-secundario">· {cambios.length}</span>}</h2>
        {cambios.length === 0 ? <p className="text-[14px] text-secundario">Sin cambios sugeridos.</p> : (
          <ul className="mt-2 divide-y divide-linea text-[14px]">
            {cambios.map(({ a, c }) => (
              <li key={a.producto + c.producto} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="min-w-0"><strong>A</strong> {a.nombre} <span className="font-mono">({a.ubicacion.codigo}, parada {a.ubicacion.secuencia})</span><br /><strong>C</strong> {c.nombre} <span className="font-mono">({c.ubicacion.codigo}, parada {c.ubicacion.secuencia})</span></span>
                <form action={intercambiarLugares}><input type="hidden" name="a" value={a.producto} /><input type="hidden" name="c" value={c.producto} /><button className="min-h-11 rounded-full border border-azul px-4 font-semibold text-azul">Los moví: intercambiar</button></form>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-[20px] bg-white p-4">
        <h2 className="font-semibold">Pesados fuera del nivel de abajo {pesadosArriba.length > 0 && <span className="text-secundario">· {pesadosArriba.length}</span>}</h2>
        {pesadosArriba.length === 0 ? <p className="text-[14px] text-secundario">Ninguno (o falta marcar qué productos son pesados en Plano y ubicaciones).</p> : (
          <ul className="mt-2 divide-y divide-linea text-[14px]">
            {pesadosArriba.map((x) => <li key={x.producto} className="py-2">{x.nombre} · <span className="font-mono">{x.ubicacion.codigo}</span> (nivel {x.ubicacion.nivel})</li>)}
          </ul>
        )}
      </section>
    </>
  );
}
